// The site's GitHub App (read-only): created once from a manifest, then an installation token per connected user to read their private pull requests.
import { getDecryptedKeyString, getEncryptedKeyString } from "./account_crypto.js";

const APP_USER_ID_INTEGER = 0; // additional authenticated data for the app's own secrets
const TOKEN_REFRESH_MILLISECOND_INTEGER = 5 * 60 * 1000;
const GITHUB_HEADER_DICT = { Accept: "application/vnd.github+json", "User-Agent": "theboringcode.dev", "X-GitHub-Api-Version": "2022-11-28" };
const installationTokenDictByIdDict = new Map();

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
 * Trades the OAuth code for the user's GitHub identity and finds the app's installation on their personal account; the user token is thrown away.
 * Organization installations are not matched.
 *
 * @param {object} env Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {string} codeString the OAuth code from /api/github/callback
 * @returns {Promise<{githubLoginString: string, installationIdInteger: number|null}|null>} null when GitHub gives no token; the installation id is null when the app isn't installed on the user's account
 */
export async function getGithubDictByCode(env, codeString) {
  const appRow = await env.DB.prepare("SELECT app_id, client_id, client_secret_ciphertext FROM github_app WHERE id = 1").first();
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { Accept: "application/json", "User-Agent": "theboringcode.dev" },
    body: new URLSearchParams({ client_id: appRow.client_id, client_secret: await getDecryptedKeyString(appRow.client_secret_ciphertext, APP_USER_ID_INTEGER, env.KEY_ENCRYPTION_SECRET), code: codeString }) });
  const userTokenString = tokenResponse.ok && (await tokenResponse.json()).access_token;
  if (!userTokenString) return null;
  const userDict = await getJsonByUrl("https://api.github.com/user", userTokenString);
  const installationList = (await getJsonByUrl("https://api.github.com/user/installations?per_page=100", userTokenString)).installations;
  const installationDict = installationList.find((candidateDict) => candidateDict.app_id === appRow.app_id && candidateDict.account.id === userDict.id);
  return { githubLoginString: userDict.login, installationIdInteger: installationDict?.id ?? null };
}

/**
 * Gets a token for an installation, cached in the isolate until 5 minutes before it expires.
 *
 * @param {object} env Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {number} installationIdInteger the installation to act for
 * @returns {Promise<string>} the installation token (read-only, lives an hour)
 * @throws {Error} when no app exists or GitHub refuses (e.g. the installation was removed)
 */
export async function getInstallationTokenString(env, installationIdInteger) {
  const cachedDict = installationTokenDictByIdDict.get(installationIdInteger);
  if (cachedDict && cachedDict.expiresMillisecondInteger - TOKEN_REFRESH_MILLISECOND_INTEGER > Date.now()) return cachedDict.tokenString;
  const appRow = await env.DB.prepare("SELECT client_id, pem_ciphertext FROM github_app WHERE id = 1").first();
  if (!appRow) throw new Error("No GitHub App is set up.");
  const jwtString = await getSignedJwtString(await getDecryptedKeyString(appRow.pem_ciphertext, APP_USER_ID_INTEGER, env.KEY_ENCRYPTION_SECRET), appRow.client_id, Math.floor(Date.now() / 1000));
  const response = await fetch(`https://api.github.com/app/installations/${installationIdInteger}/access_tokens`, { method: "POST", headers: { ...GITHUB_HEADER_DICT, Authorization: `Bearer ${jwtString}` } });
  if (!response.ok) throw new Error(`GitHub gave no installation token (${response.status}).`);
  const { token: tokenString, expires_at: expiresAtString } = await response.json();
  installationTokenDictByIdDict.set(installationIdInteger, { tokenString, expiresMillisecondInteger: Date.parse(expiresAtString) });
  return tokenString;
}

/**
 * Lists the repositories an installation can read.
 *
 * @param {string} installationTokenString from getInstallationTokenString
 * @returns {Promise<string[]>} full names, e.g. owner/repo (the first 100)
 */
export async function getRepositoryNameList(installationTokenString) {
  return (await getJsonByUrl("https://api.github.com/installation/repositories?per_page=100", installationTokenString)).repositories.map((repositoryDict) => repositoryDict.full_name);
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
