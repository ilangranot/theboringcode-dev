// Jira through Atlassian OAuth 2.0 (3LO), read-only: connect a user's sites and keep their tokens encrypted and fresh.
import { getDecryptedKeyString, getEncryptedKeyString } from "./account_crypto.js";

const SCOPE_STRING = "read:jira-work offline_access";
const TOKEN_URL_STRING = "https://auth.atlassian.com/oauth/token";
const EXPIRY_MARGIN_MILLISECOND_INTEGER = 60 * 1000;

/**
 * Builds the Atlassian consent URL.
 *
 * @param {string} clientIdString the Atlassian OAuth app's client id
 * @param {string} redirectUriString the callback URL registered with the app
 * @param {string} stateString the unguessable state, also kept in the user's cookie
 * @returns {string} where to send the browser
 */
export function getAuthorizeUrlString(clientIdString, redirectUriString, stateString) {
  return `https://auth.atlassian.com/authorize?${new URLSearchParams({ audience: "api.atlassian.com", client_id: clientIdString, scope: SCOPE_STRING, redirect_uri: redirectUriString, state: stateString, response_type: "code", prompt: "consent" })}`;
}

/**
 * Trades the OAuth code for tokens, lists the user's Jira sites and stores both, tokens encrypted.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET, ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET
 * @param {number} userIdInteger the signed-in user
 * @param {string} codeString the code from /api/jira/callback
 * @param {string} redirectUriString the same callback URL the consent used
 * @returns {Promise<boolean>} true when connected; false when Atlassian refuses the code or the user has no readable Jira site
 */
export async function isJiraConnectedByCode(workerEnvironment, userIdInteger, codeString, redirectUriString) {
  const { isOk, tokenDict } = await postTokenDict(workerEnvironment, { grant_type: "authorization_code", code: codeString, redirect_uri: redirectUriString });
  if (!isOk) return false;
  const siteDictList = (await (await fetch("https://api.atlassian.com/oauth/token/accessible-resources", { headers: getHeaderDict(tokenDict.access_token) })).json())
    .filter((siteDict) => siteDict.scopes?.includes("read:jira-work")).map((siteDict) => ({ id: siteDict.id, name: siteDict.name }));
  if (!siteDictList.length) return false;
  await workerEnvironment.DB.prepare("INSERT INTO jira_connection (user_id, access_token_ciphertext, refresh_token_ciphertext, expires_at, site_list_json, created_at) VALUES (?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT(user_id) DO UPDATE SET access_token_ciphertext = excluded.access_token_ciphertext, refresh_token_ciphertext = excluded.refresh_token_ciphertext, expires_at = excluded.expires_at, site_list_json = excluded.site_list_json, created_at = excluded.created_at")
    .bind(userIdInteger, ...(await getTokenColumnList(workerEnvironment, userIdInteger, tokenDict)), JSON.stringify(siteDictList), new Date().toISOString()).run();
  return true;
}

/**
 * Gives a usable access token for a connected user: the stored one, or a fresh one when it is about to expire.
 * Atlassian rotates the refresh token on every use, so the new one is stored. A dead connection (refresh token revoked or expired, `invalid_grant`) is deleted.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET, ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET
 * @param {number} userIdInteger the signed-in user
 * @param {object} connectionRow the user's jira_connection row
 * @returns {Promise<string|null>} the access token, or null when it could not be refreshed
 */
export async function getAccessTokenString(workerEnvironment, userIdInteger, connectionRow) {
  if (Date.parse(connectionRow.expires_at) - Date.now() > EXPIRY_MARGIN_MILLISECOND_INTEGER) return getDecryptedKeyString(connectionRow.access_token_ciphertext, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET);
  const { isOk, tokenDict } = await postTokenDict(workerEnvironment, { grant_type: "refresh_token", refresh_token: await getDecryptedKeyString(connectionRow.refresh_token_ciphertext, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET) });
  if (tokenDict.error === "invalid_grant") await workerEnvironment.DB.prepare("DELETE FROM jira_connection WHERE user_id = ?").bind(userIdInteger).run();
  if (!isOk) return null;
  const [accessCiphertextString, refreshCiphertextString, expiresAtString] = await getTokenColumnList(workerEnvironment, userIdInteger, tokenDict);
  await workerEnvironment.DB.prepare("UPDATE jira_connection SET access_token_ciphertext = ?, refresh_token_ciphertext = ?, expires_at = ? WHERE user_id = ?").bind(accessCiphertextString, refreshCiphertextString, expiresAtString, userIdInteger).run();
  return tokenDict.access_token;
}

async function postTokenDict(workerEnvironment, bodyDict) {
  const tokenResponse = await fetch(TOKEN_URL_STRING, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: workerEnvironment.ATLASSIAN_CLIENT_ID, client_secret: workerEnvironment.ATLASSIAN_CLIENT_SECRET, ...bodyDict }) });
  return { isOk: tokenResponse.ok, tokenDict: await tokenResponse.json().catch(() => ({})) };
}

async function getTokenColumnList(workerEnvironment, userIdInteger, tokenDict) {
  return [await getEncryptedKeyString(tokenDict.access_token, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET), await getEncryptedKeyString(tokenDict.refresh_token, userIdInteger, workerEnvironment.KEY_ENCRYPTION_SECRET),
    new Date(Date.now() + tokenDict.expires_in * 1000).toISOString()];
}

function getHeaderDict(accessTokenString) {
  return { Authorization: `Bearer ${accessTokenString}`, Accept: "application/json" };
}

