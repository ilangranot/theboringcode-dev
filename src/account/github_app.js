// The site's GitHub App (read-only): created once from a manifest, then each connected user's own user access token (encrypted, refreshed) to read the private pull requests they and the app can both reach, in their account or an organization.
import { getDecryptedKeyString, getEncryptedKeyString } from "./account_crypto.js";

const APP_USER_ID_INTEGER = 0; // additional authenticated data for the app's own secrets
const EXPIRY_MARGIN_MILLISECOND_INTEGER = 5 * 60 * 1000;
const GITHUB_HEADER_DICT = { Accept: "application/vnd.github+json", "User-Agent": "theboringcode.dev", "X-GitHub-Api-Version": "2022-11-28" };
const TOKEN_URL_STRING = "https://github.com/login/oauth/access_token";

/**
 * Builds the app manifest GitHub's app-manifest flow creates the app from.
 *
 * @param {string} siteOriginString e.g. https://theboringcode.dev
 * @param {boolean} isStaging true on staging, so the app gets its own name
 * @returns {object} the manifest: read-only contents and pull requests, no webhooks
 */
export function getManifestDict(siteOriginString, isStaging) {
  return {
    name: `theboringcode.dev${isStaging ? " staging" : ""}`, url: siteOriginString, redirect_url: `${siteOriginString}/api/github/app-created`,
    callback_urls: [`${siteOriginString}/api/github/callback`], setup_url: `${siteOriginString}/api/github/connect`,
    request_oauth_on_install: false, setup_on_update: true, public: true, hook_attributes: { url: `${siteOriginString}/api/github/webhook`, active: false },
    default_permissions: { contents: "read", pull_requests: "read", metadata: "read" }, default_events: [],
  };
}

/**
 * Trades the code GitHub sent back after the manifest flow for the new app and stores it, secrets encrypted. The first app stays.
 *
 * @param {object} env Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {string} codeString the one-time code from /api/github/app-created
 * @returns {Promise<string>} the app's slug
 * @throws {Error} when GitHub refuses the code
 */
export async function createAppFromManifestCode(env, codeString) {
  const response = await fetch(`https://api.github.com/app-manifests/${encodeURIComponent(codeString)}/conversions`, { method: "POST", headers: GITHUB_HEADER_DICT });
  if (!response.ok) throw new Error(`GitHub refused the manifest code (${response.status}).`);
  const appDict = await response.json();
  await env.DB.prepare("INSERT INTO github_app (id, app_id, slug, client_id, client_secret_ciphertext, pem_ciphertext, created_at) VALUES (1, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING")
    .bind(appDict.id, appDict.slug, appDict.client_id, await getEncryptedKeyString(appDict.client_secret, APP_USER_ID_INTEGER, env.KEY_ENCRYPTION_SECRET),
      await getEncryptedKeyString(appDict.pem, APP_USER_ID_INTEGER, env.KEY_ENCRYPTION_SECRET), new Date().toISOString()).run();
  return appDict.slug;
}

/**
 * Looks up the app's public details.
 *
 * @param {object} env Worker env with DB
 * @returns {Promise<{slugString: string, clientIdString: string}|null>} null while no app is created
 */
export async function getAppDict(env) {
  const appRow = await env.DB.prepare("SELECT slug, client_id FROM github_app WHERE id = 1").first();
  return appRow ? { slugString: appRow.slug, clientIdString: appRow.client_id } : null;
}

/**
 * Trades the OAuth code for the user's GitHub identity and user access token, and finds the app's installations the user can reach, organizations included.
 *
 * @param {object} env Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {string} codeString the OAuth code from /api/github/callback
 * @returns {Promise<{githubLoginString: string, installationIdInteger: number|null, tokenDict: object}|null>} null when GitHub gives no token; the installation id is the first of the app's installations the user can access, null when there is none; tokenDict is GitHub's token response
 */
export async function getGithubDictByCode(env, codeString) {
  const { isOk, tokenDict } = await postTokenDict(env, { code: codeString });
  if (!isOk || !tokenDict.access_token) return null;
  const appRow = await env.DB.prepare("SELECT app_id FROM github_app WHERE id = 1").first();
  const userDict = await getJsonByUrl("https://api.github.com/user", tokenDict.access_token);
  const installationDictList = await getInstallationDictList(tokenDict.access_token, appRow.app_id);
  return { githubLoginString: userDict.login, installationIdInteger: installationDictList[0]?.id ?? null, tokenDict };
}

/**
 * Gives a usable user access token for a connected user: the stored one, or a fresh one when it is about to expire.
 * GitHub rotates the refresh token on every use, so the new pair is stored. A connection whose refresh fails is deleted; a token that never expires is never refreshed.
 *
 * @param {object} env Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {number} userIdInteger the signed-in user
 * @returns {Promise<string|null>} the token; null when the user is not connected, connected before tokens were kept (they must reconnect), or the refresh failed
 */
export async function getUserAccessTokenString(env, userIdInteger) {
  const connectionRow = await env.DB.prepare("SELECT access_token_ciphertext, refresh_token_ciphertext, expires_at FROM github_connection WHERE user_id = ?").bind(userIdInteger).first();
  if (!connectionRow?.access_token_ciphertext) return null;
  if (!connectionRow.expires_at || Date.parse(connectionRow.expires_at) - Date.now() > EXPIRY_MARGIN_MILLISECOND_INTEGER) return getDecryptedKeyString(connectionRow.access_token_ciphertext, userIdInteger, env.KEY_ENCRYPTION_SECRET);
  const { isOk, tokenDict } = await postTokenDict(env, { grant_type: "refresh_token", refresh_token: await getDecryptedKeyString(connectionRow.refresh_token_ciphertext, userIdInteger, env.KEY_ENCRYPTION_SECRET) });
  if (!isOk || !tokenDict.access_token) {
    await env.DB.prepare("DELETE FROM github_connection WHERE user_id = ?").bind(userIdInteger).run();
    return null;
  }
  const [accessCiphertextString, refreshCiphertextString, expiresAtString] = await getTokenColumnList(env, userIdInteger, tokenDict);
  await env.DB.prepare("UPDATE github_connection SET access_token_ciphertext = ?, refresh_token_ciphertext = ?, expires_at = ? WHERE user_id = ?").bind(accessCiphertextString, refreshCiphertextString, expiresAtString, userIdInteger).run();
  return tokenDict.access_token;
}

/**
 * Lists the repositories the user can read through the app's installations, organizations included.
 *
 * @param {object} env Worker env with DB
 * @param {string} userAccessTokenString from getUserAccessTokenString
 * @returns {Promise<string[]>} full names, e.g. owner/repo (the first 100 of each installation)
 */
export async function getRepositoryNameList(env, userAccessTokenString) {
  const appRow = await env.DB.prepare("SELECT app_id FROM github_app WHERE id = 1").first();
  const repositoryListList = await Promise.all((await getInstallationDictList(userAccessTokenString, appRow.app_id))
    .map(async (installationDict) => (await getJsonByUrl(`https://api.github.com/user/installations/${installationDict.id}/repositories?per_page=100`, userAccessTokenString)).repositories));
  return repositoryListList.flat().map((repositoryDict) => repositoryDict.full_name);
}

/**
 * Encrypts a token response for the github_connection columns.
 *
 * @param {object} env Worker env with KEY_ENCRYPTION_SECRET
 * @param {number} userIdInteger the user the tokens belong to
 * @param {object} tokenDict GitHub's token response; `refresh_token` and `expires_in` are absent when the app's tokens never expire
 * @returns {Promise<[string, string, string|null]>} the access token ciphertext, the refresh token ciphertext ("" without one), and the expiry as an ISO time (null when the token never expires)
 */
export async function getTokenColumnList(env, userIdInteger, tokenDict) {
  return [await getEncryptedKeyString(tokenDict.access_token, userIdInteger, env.KEY_ENCRYPTION_SECRET),
    tokenDict.refresh_token ? await getEncryptedKeyString(tokenDict.refresh_token, userIdInteger, env.KEY_ENCRYPTION_SECRET) : "",
    tokenDict.expires_in ? new Date(Date.now() + tokenDict.expires_in * 1000).toISOString() : null];
}

/**
 * Signs an app JWT (RS256) that is valid for 10 minutes, starting a minute in the past for clock drift.
 *
 * @param {string} pemString the app's private key, PKCS#1 ("BEGIN RSA PRIVATE KEY", as GitHub gives it) or PKCS#8
 * @param {string} clientIdString the app's client id, the issuer
 * @param {number} nowSecondInteger now, in seconds
 * @returns {Promise<string>} the JWT
 */
export async function getSignedJwtString(pemString, clientIdString, nowSecondInteger) {
  const textEncoder = new TextEncoder();
  const privateKey = await crypto.subtle.importKey("pkcs8", getPkcs8Bytes(pemString), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const unsignedString = [{ alg: "RS256", typ: "JWT" }, { iat: nowSecondInteger - 60, exp: nowSecondInteger + 540, iss: clientIdString }]
    .map((partDict) => getBase64UrlString(textEncoder.encode(JSON.stringify(partDict)))).join(".");
  const signatureBuffer = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, textEncoder.encode(unsignedString));
  return `${unsignedString}.${getBase64UrlString(new Uint8Array(signatureBuffer))}`;
}

/**
 * Wraps a PKCS#1 RSA private key in the PKCS#8 structure (version 0, rsaEncryption, OCTET STRING), which is all Web Crypto imports.
 *
 * @param {Uint8Array} pkcs1Bytes the DER of an RSAPrivateKey
 * @returns {Uint8Array} the DER of a PrivateKeyInfo
 */
export function getPkcs8BytesFromPkcs1(pkcs1Bytes) {
  const versionBytes = new Uint8Array([0x02, 0x01, 0x00]);
  const rsaAlgorithmBytes = new Uint8Array([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  return getDerBytes(0x30, [versionBytes, rsaAlgorithmBytes, getDerBytes(0x04, [pkcs1Bytes])]);
}

async function postTokenDict(env, bodyDict) {
  const appRow = await env.DB.prepare("SELECT client_id, client_secret_ciphertext FROM github_app WHERE id = 1").first();
  const response = await fetch(TOKEN_URL_STRING, { method: "POST", headers: { Accept: "application/json", "User-Agent": "theboringcode.dev" },
    body: new URLSearchParams({ client_id: appRow.client_id, client_secret: await getDecryptedKeyString(appRow.client_secret_ciphertext, APP_USER_ID_INTEGER, env.KEY_ENCRYPTION_SECRET), ...bodyDict }) });
  return { isOk: response.ok, tokenDict: await response.json().catch(() => ({})) };
}

async function getInstallationDictList(userAccessTokenString, appIdInteger) {
  return (await getJsonByUrl("https://api.github.com/user/installations?per_page=100", userAccessTokenString)).installations.filter((installationDict) => installationDict.app_id === appIdInteger);
}

async function getJsonByUrl(urlString, tokenString) {
  const response = await fetch(urlString, { headers: { ...GITHUB_HEADER_DICT, Authorization: `Bearer ${tokenString}` } });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${urlString}.`);
  return response.json();
}

function getPkcs8Bytes(pemString) {
  const derBytes = Uint8Array.from(atob(pemString.replace(/-----[^-]+-----|\s/g, "")), (character) => character.charCodeAt(0));
  return pemString.includes("BEGIN RSA PRIVATE KEY") ? getPkcs8BytesFromPkcs1(derBytes) : derBytes;
}

function getDerBytes(tagInteger, contentBytesList) {
  const lengthInteger = contentBytesList.reduce((sumInteger, bytes) => sumInteger + bytes.length, 0);
  const lengthHexString = lengthInteger.toString(16).padStart(Math.ceil(lengthInteger.toString(16).length / 2) * 2, "0");
  const lengthByteList = lengthInteger < 128 ? [lengthInteger] : [0x80 | lengthHexString.length / 2, ...lengthHexString.match(/../g).map((hexString) => parseInt(hexString, 16))];
  return new Uint8Array([tagInteger, ...lengthByteList, ...contentBytesList.flatMap((bytes) => [...bytes])]);
}

function getBase64UrlString(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
