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
 * @param {object} workerEnvironment Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {string} codeString the one-time code from /api/github/app-created
 * @returns {Promise<string>} the app's slug
 * @throws {Error} when GitHub refuses the code
 */
export async function createAppFromManifestCode(workerEnvironment, codeString) {
  const manifestResponse = await fetch(`https://api.github.com/app-manifests/${encodeURIComponent(codeString)}/conversions`, { method: "POST", headers: GITHUB_HEADER_DICT });
  if (!manifestResponse.ok) throw new Error(`GitHub refused the manifest code (${manifestResponse.status}).`);
  const appDict = await manifestResponse.json();
  await workerEnvironment.DB.prepare("INSERT INTO github_app (id, app_id, slug, client_id, client_secret_ciphertext, pem_ciphertext, created_at) VALUES (1, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING")
    .bind(appDict.id, appDict.slug, appDict.client_id, await getEncryptedKeyString(appDict.client_secret, APP_USER_ID_INTEGER, workerEnvironment.KEY_ENCRYPTION_SECRET),
      await getEncryptedKeyString(appDict.pem, APP_USER_ID_INTEGER, workerEnvironment.KEY_ENCRYPTION_SECRET), new Date().toISOString()).run();
  return appDict.slug;
}

/**
 * Looks up the app's public details.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @returns {Promise<{slugString: string, clientIdString: string}|null>} null while no app is created
 */
export async function getAppDict(workerEnvironment) {
  const appRow = await workerEnvironment.DB.prepare("SELECT slug, client_id FROM github_app WHERE id = 1").first();
  return appRow ? { slugString: appRow.slug, clientIdString: appRow.client_id } : null;
}

/**
 * Trades the OAuth code for the user's GitHub identity and user access token, and finds the app's installations the user can reach, organizations included.
 *
 * @param {object} workerEnvironment Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {string} codeString the OAuth code from /api/github/callback
 * @returns {Promise<{githubLoginString: string, installationIdInteger: number|null, tokenDict: object}|null>} null when GitHub gives no token; the installation id is the first of the app's installations the user can access, null when there is none; tokenDict is GitHub's token response
 */
export async function getGithubDictByCode(workerEnvironment, codeString) {
  const { isOk, tokenDict } = await postTokenDict(workerEnvironment, { code: codeString });
  if (!isOk || !tokenDict.access_token) return null;
  const appRow = await workerEnvironment.DB.prepare("SELECT app_id FROM github_app WHERE id = 1").first();
  const userDict = await getJsonByUrl("https://api.github.com/user", tokenDict.access_token);
  const installationDictList = await getInstallationDictList(tokenDict.access_token, appRow.app_id);
  return { githubLoginString: userDict.login, installationIdInteger: installationDictList[0]?.id ?? null, tokenDict };
}

/**
 * Gives a usable user access token for a connected user: the stored one, or a fresh one when it is about to expire.
 * GitHub rotates the refresh token on every use, so the new pair is stored. When GitHub refuses the refresh token the connection is deleted, unless a concurrent request already rotated the pair (then its token is returned); a token that never expires is never refreshed.
 *
 * @param {object} workerEnvironment Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {number} userIdInteger the signed-in user
 * @returns {Promise<string|null>} the token; null when the user is not connected, connected before tokens were kept (they must reconnect), or GitHub refused the refresh token
 * @throws {Error} when GitHub's token endpoint fails (not OK); the connection is kept
 */
export async function getUserAccessTokenString(workerEnvironment, userIdInteger) {
  const connectionRow = await workerEnvironment.DB.prepare("SELECT access_token_ciphertext, refresh_token_ciphertext, expires_at FROM github_connection WHERE user_id = ?").bind(userIdInteger).first();
  if (!connectionRow?.access_token_ciphertext) return null;
  if (!connectionRow.expires_at || Date.parse(connectionRow.expires_at) - Date.now() > EXPIRY_MARGIN_MILLISECOND_INTEGER) return getDecryptedKeyString(connectionRow.access_token_ciphertext, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET);
  const { isOk, tokenDict } = await postTokenDict(workerEnvironment, { grant_type: "refresh_token", refresh_token: await getDecryptedKeyString(connectionRow.refresh_token_ciphertext, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET) });
  if (!isOk) throw new Error("GitHub could not refresh your token right now; try again.");
  if (!tokenDict.access_token) {
    // GitHub answers a spent refresh token with 200 and an `error`. A request that refreshed first has already rotated the pair, so the connection is still good.
    const latestRow = await workerEnvironment.DB.prepare("SELECT access_token_ciphertext, refresh_token_ciphertext FROM github_connection WHERE user_id = ?").bind(userIdInteger).first();
    if (latestRow && latestRow.refresh_token_ciphertext !== connectionRow.refresh_token_ciphertext) return getDecryptedKeyString(latestRow.access_token_ciphertext, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET);
    await workerEnvironment.DB.prepare("DELETE FROM github_connection WHERE user_id = ?").bind(userIdInteger).run();
    return null;
  }
  const [accessCiphertextString, refreshCiphertextString, expiresAtString] = await getTokenColumnList(workerEnvironment, userIdInteger, tokenDict);
  await workerEnvironment.DB.prepare("UPDATE github_connection SET access_token_ciphertext = ?, refresh_token_ciphertext = ?, expires_at = ? WHERE user_id = ?").bind(accessCiphertextString, refreshCiphertextString, expiresAtString, userIdInteger).run();
  return tokenDict.access_token;
}

/**
 * Lists the repositories the user can read through the app's installations, organizations included.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {string} userAccessTokenString from getUserAccessTokenString
 * @returns {Promise<string[]>} full names, e.g. owner/repo (the first 100 of each installation)
 */
export async function getRepositoryNameList(workerEnvironment, userAccessTokenString) {
  const appRow = await workerEnvironment.DB.prepare("SELECT app_id FROM github_app WHERE id = 1").first();
  const repositoryListList = await Promise.all((await getInstallationDictList(userAccessTokenString, appRow.app_id))
    .map(async (installationDict) => (await getJsonByUrl(`https://api.github.com/user/installations/${installationDict.id}/repositories?per_page=100`, userAccessTokenString)).repositories));
  return repositoryListList.flat().map((repositoryDict) => repositoryDict.full_name);
}

/**
 * Encrypts a token response for the github_connection columns.
 *
 * @param {object} workerEnvironment Worker env with KEY_ENCRYPTION_SECRET
 * @param {number} userIdInteger the user the tokens belong to
 * @param {object} tokenDict GitHub's token response; `refresh_token` and `expires_in` are absent when the app's tokens never expire
 * @returns {Promise<[string, string, string|null]>} the access token ciphertext, the refresh token ciphertext ("" without one), and the expiry as an ISO time (null when the token never expires)
 */
export async function getTokenColumnList(workerEnvironment, userIdInteger, tokenDict) {
  return [await getEncryptedKeyString(tokenDict.access_token, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET),
    tokenDict.refresh_token ? await getEncryptedKeyString(tokenDict.refresh_token, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET) : "",
    tokenDict.expires_in ? new Date(Date.now() + tokenDict.expires_in * 1000).toISOString() : null];
}

async function postTokenDict(workerEnvironment, bodyDict) {
  const appRow = await workerEnvironment.DB.prepare("SELECT client_id, client_secret_ciphertext FROM github_app WHERE id = 1").first();
  const tokenResponse = await fetch(TOKEN_URL_STRING, { method: "POST", headers: { Accept: "application/json", "User-Agent": "theboringcode.dev" },
    body: new URLSearchParams({ client_id: appRow.client_id, client_secret: await getDecryptedKeyString(appRow.client_secret_ciphertext, APP_USER_ID_INTEGER, workerEnvironment.KEY_ENCRYPTION_SECRET), ...bodyDict }) });
  return { isOk: tokenResponse.ok, tokenDict: await tokenResponse.json().catch(() => ({})) };
}

async function getInstallationDictList(userAccessTokenString, appIdInteger) {
  return (await getJsonByUrl("https://api.github.com/user/installations?per_page=100", userAccessTokenString)).installations.filter((installationDict) => installationDict.app_id === appIdInteger);
}

async function getJsonByUrl(urlString, tokenString) {
  const githubApiResponse = await fetch(urlString, { headers: { ...GITHUB_HEADER_DICT, Authorization: `Bearer ${tokenString}` } });
  if (!githubApiResponse.ok) throw new Error(`GitHub answered ${githubApiResponse.status} for ${urlString}.`);
  return githubApiResponse.json();
}
