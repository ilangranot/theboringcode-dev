// Jira through Atlassian OAuth 2.0 (3LO), read-only: connect a user's sites, keep their tokens encrypted and fresh, and read one story as plain text.
import { getDecryptedKeyString, getEncryptedKeyString } from "./account_crypto.js";

export const ISSUE_KEY_REGEX = /^[A-Z][A-Z0-9_]+-\d+$/;
const SCOPE_STRING = "read:jira-work read:jira-user offline_access";
const TOKEN_URL_STRING = "https://auth.atlassian.com/oauth/token";
const EXPIRY_MARGIN_MILLISECOND_INTEGER = 60 * 1000;
const DESCRIPTION_LENGTH_INTEGER = 6000;
const COMMENT_LENGTH_INTEGER = 1000;
const COMMENT_COUNT_INTEGER = 5;
const BLOCK_NODE_TYPE_LIST = ["paragraph", "heading", "listItem", "codeBlock", "blockquote", "tableRow", "rule"];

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
 * @param {object} env Worker env with DB, KEY_ENCRYPTION_SECRET, ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET
 * @param {number} userIdInteger the signed-in user
 * @param {string} codeString the code from /api/jira/callback
 * @param {string} redirectUriString the same callback URL the consent used
 * @returns {Promise<boolean>} true when connected; false when Atlassian refuses the code or the user has no readable Jira site
 */
export async function isJiraConnectedByCode(env, userIdInteger, codeString, redirectUriString) {
  const { isOk, tokenDict } = await postTokenDict(env, { grant_type: "authorization_code", code: codeString, redirect_uri: redirectUriString });
  if (!isOk) return false;
  const siteList = (await (await fetch("https://api.atlassian.com/oauth/token/accessible-resources", { headers: getHeaderDict(tokenDict.access_token) })).json())
    .filter((siteDict) => siteDict.scopes?.includes("read:jira-work")).map((siteDict) => ({ id: siteDict.id, name: siteDict.name }));
  if (!siteList.length) return false;
  await env.DB.prepare("INSERT INTO jira_connection (user_id, access_token_ciphertext, refresh_token_ciphertext, expires_at, site_list_json, created_at) VALUES (?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT(user_id) DO UPDATE SET access_token_ciphertext = excluded.access_token_ciphertext, refresh_token_ciphertext = excluded.refresh_token_ciphertext, expires_at = excluded.expires_at, site_list_json = excluded.site_list_json, created_at = excluded.created_at")
    .bind(userIdInteger, ...(await getTokenColumnList(env, userIdInteger, tokenDict)), JSON.stringify(siteList), new Date().toISOString()).run();
  return true;
}

/**
 * Reads one Jira story for a connected user, refreshing their tokens when needed (Atlassian rotates the refresh token on every use).
 * A dead connection (the refresh token was revoked or expired) is deleted.
 *
 * @param {object} env Worker env with DB, KEY_ENCRYPTION_SECRET, ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET
 * @param {number} userIdInteger the signed-in user
 * @param {string} issueKeyString e.g. IC-26; with several sites, each is tried until one has it
 * @returns {Promise<string>} the key, summary, status, description (6,000 characters at most) and last 5 comments (1,000 each) as plain text; empty when the key is invalid, the user is not connected or the story is unreadable
 */
export async function getJiraIssueString(env, userIdInteger, issueKeyString) {
  if (!ISSUE_KEY_REGEX.test(issueKeyString)) return "";
  try {
    const connectionRow = await env.DB.prepare("SELECT * FROM jira_connection WHERE user_id = ?").bind(userIdInteger).first();
    const accessTokenString = connectionRow && await getAccessTokenString(env, userIdInteger, connectionRow);
    if (!accessTokenString) return "";
    for (const siteDict of JSON.parse(connectionRow.site_list_json)) {
      const response = await fetch(`https://api.atlassian.com/ex/jira/${siteDict.id}/rest/api/3/issue/${issueKeyString}?fields=summary,description,status,comment`, { headers: getHeaderDict(accessTokenString) });
      if (response.ok) return getIssueString(issueKeyString, (await response.json()).fields);
    }
  } catch {
    // unreadable: the review goes on without the story
  }
  return "";
}

async function getAccessTokenString(env, userIdInteger, connectionRow) {
  if (Date.parse(connectionRow.expires_at) - Date.now() > EXPIRY_MARGIN_MILLISECOND_INTEGER) return getDecryptedKeyString(connectionRow.access_token_ciphertext, userIdInteger, env.KEY_ENCRYPTION_SECRET);
  const { isOk, tokenDict } = await postTokenDict(env, { grant_type: "refresh_token", refresh_token: await getDecryptedKeyString(connectionRow.refresh_token_ciphertext, userIdInteger, env.KEY_ENCRYPTION_SECRET) });
  if (tokenDict.error === "invalid_grant") await env.DB.prepare("DELETE FROM jira_connection WHERE user_id = ?").bind(userIdInteger).run();
  if (!isOk) return null;
  const [accessCiphertextString, refreshCiphertextString, expiresAtString] = await getTokenColumnList(env, userIdInteger, tokenDict);
  await env.DB.prepare("UPDATE jira_connection SET access_token_ciphertext = ?, refresh_token_ciphertext = ?, expires_at = ? WHERE user_id = ?").bind(accessCiphertextString, refreshCiphertextString, expiresAtString, userIdInteger).run();
  return tokenDict.access_token;
}

async function postTokenDict(env, bodyDict) {
  const response = await fetch(TOKEN_URL_STRING, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: env.ATLASSIAN_CLIENT_ID, client_secret: env.ATLASSIAN_CLIENT_SECRET, ...bodyDict }) });
  return { isOk: response.ok, tokenDict: await response.json().catch(() => ({})) };
}

async function getTokenColumnList(env, userIdInteger, tokenDict) {
  return [await getEncryptedKeyString(tokenDict.access_token, userIdInteger, env.KEY_ENCRYPTION_SECRET), await getEncryptedKeyString(tokenDict.refresh_token, userIdInteger, env.KEY_ENCRYPTION_SECRET),
    new Date(Date.now() + tokenDict.expires_in * 1000).toISOString()];
}

function getHeaderDict(accessTokenString) {
  return { Authorization: `Bearer ${accessTokenString}`, Accept: "application/json" };
}

function getIssueString(issueKeyString, fieldDict) {
  const commentStringList = (fieldDict.comment?.comments ?? []).slice(-COMMENT_COUNT_INTEGER)
    .map((commentDict) => `- ${commentDict.author?.displayName ?? "unknown"}: ${getAdfString(commentDict.body, COMMENT_LENGTH_INTEGER)}`);
  return [`${issueKeyString}: ${fieldDict.summary}`, `Status: ${fieldDict.status?.name ?? "unknown"}`, `Description:\n${getAdfString(fieldDict.description, DESCRIPTION_LENGTH_INTEGER)}`,
    ...(commentStringList.length ? [`Last comments:\n${commentStringList.join("\n")}`] : [])].join("\n");
}

function getAdfString(nodeDict, lengthInteger) {
  return getAdfNodeString(nodeDict).trim().slice(0, lengthInteger);
}

function getAdfNodeString(nodeDict) {
  if (!nodeDict) return "";
  if (nodeDict.type === "text") return nodeDict.text;
  if (nodeDict.type === "hardBreak") return "\n";
  const childString = (nodeDict.content ?? []).map(getAdfNodeString).join("");
  return BLOCK_NODE_TYPE_LIST.includes(nodeDict.type) ? `${childString}\n` : childString;
}
