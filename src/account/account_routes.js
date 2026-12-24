// Customer accounts at /api/*: sign up and in with username + password or with Google, keep an Anthropic key (encrypted), and chat with
// theboringcode.dev's agent on that key, and see their usage. Sessions are an HttpOnly cookie; state-changing calls must come from our own origin.
import Anthropic from "@anthropic-ai/sdk";
import { getDecryptedKeyString, getEncryptedKeyString, getNewSessionTokenString, getPasswordHashDict, getTokenHashString, isPasswordMatching } from "./account_crypto.js";
import { addInteractionDataPoint } from "theboringcode-mcp/src/agent/agent_analytics.js";
import { getTrialApiKeyString, getTrialLeftMicrodollarInteger, isTrialOverAfterUsage } from "theboringcode-mcp/src/trial/free_trial.js";
import { getGoogleIdentityDict, getGoogleStartDict } from "./google_identity.js";
import { deleteMemoryByUserId, getSignedInMemoryString } from "theboringcode-mcp/src/agent/tbc_memory.js";
import { getUsageDict } from "./usage.js";
import { deleteDecisionGapsByUserId } from "theboringcode-mcp/src/decisions/decision_gap.js";
import { getDecisionResultDict } from "theboringcode-mcp/src/decisions/decision_results.js";
import { getDecidedReplyDict } from "theboringcode-mcp/src/decisions/graph_agent.js";
import { deleteReceivedPromptsByUserId, getReceivedPromptString } from "theboringcode-mcp/src/session_log/received_prompt.js";
import { GITHUB_ROUTE_HANDLER_DICT } from "./github_routes.js";
import { JIRA_ROUTE_HANDLER_DICT } from "./jira_routes.js";
import { STATS_ROUTE_HANDLER_DICT } from "../stats/review_session_stats.js";
import { getCookieString, getJsonResponse, getRedirectResponse } from "./http_response.js";

const SESSION_COOKIE_STRING = "tbc_session";
const GOOGLE_FLOW_COOKIE_STRING = "tbc_google_flow";
// Where to go after signing in, when an MCP client sent the user to /authorize first; set by /account.
const NEXT_COOKIE_STRING = "tbc_next";
const GOOGLE_CALLBACK_PATH_STRING = "/api/auth/google/callback";
const SESSION_DAY_INTEGER = 30;
const USERNAME_REGEX = /^[a-z0-9_-]{3,32}$/;
const DECISION_DAY_LIST = [7, 30, 90];
const MIN_PASSWORD_LENGTH_INTEGER = 15; // NIST SP 800-63B rev 4, password-only accounts
const SCHEMA_STATEMENT_LIST = [
  "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, anthropic_key_ciphertext TEXT, anthropic_key_hint TEXT, created_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS github_app (id INTEGER PRIMARY KEY CHECK (id = 1), app_id INTEGER NOT NULL, slug TEXT NOT NULL, client_id TEXT NOT NULL, client_secret_ciphertext TEXT NOT NULL, pem_ciphertext TEXT NOT NULL, created_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS github_connection (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, installation_id INTEGER NOT NULL, github_login TEXT NOT NULL, created_at TEXT NOT NULL, access_token_ciphertext TEXT, refresh_token_ciphertext TEXT, expires_at TEXT)",
  "CREATE TABLE IF NOT EXISTS jira_connection (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, access_token_ciphertext TEXT NOT NULL, refresh_token_ciphertext TEXT NOT NULL, expires_at TEXT NOT NULL, site_list_json TEXT NOT NULL, created_at TEXT NOT NULL)",
];
// Added later; each may already exist. Google-only users have an empty password hash and salt.
const SCHEMA_CHANGE_STATEMENT_LIST = [
  "ALTER TABLE users ADD COLUMN google_sub TEXT",
  "ALTER TABLE users ADD COLUMN email TEXT",
  "CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(google_sub)",
  "ALTER TABLE users ADD COLUMN trial_spent_microdollar INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE github_connection ADD COLUMN access_token_ciphertext TEXT",
  "ALTER TABLE github_connection ADD COLUMN refresh_token_ciphertext TEXT",
  "ALTER TABLE github_connection ADD COLUMN expires_at TEXT",
];
const ROUTE_HANDLER_DICT = {
  "POST /api/signup": postSignupResponse,
  "POST /api/login": postLoginResponse,
  "POST /api/logout": postLogoutResponse,
  "GET /api/me": getMeResponse,
  "GET /api/usage": getUsageResponse,
  "PUT /api/anthropic-key": putAnthropicKeyResponse,
  "DELETE /api/anthropic-key": deleteAnthropicKeyResponse,
  "DELETE /api/memory": deleteMemoryResponse,
  "GET /api/decisions": getDecisionsResponse,
  "POST /api/chat": postChatResponse,
  "DELETE /api/account": deleteAccountResponse,
  "GET /api/auth/providers": getProvidersResponse,
  "GET /api/auth/google/start": getGoogleStartResponse,
  [`GET ${GOOGLE_CALLBACK_PATH_STRING}`]: getGoogleCallbackResponse,
};
let schemaPromise;

/**
 * Answers a request to /api/*.
 *
 * @param {Request} request the HTTP request
 * @param {object} env Worker env with DB, KEY_ENCRYPTION_SECRET, AUTH_RATE_LIMITER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SITE_ORIGIN, ENVIRONMENT_NAME, GITHUB_APP_SETUP_TOKEN, ATLASSIAN_CLIENT_ID, ATLASSIAN_CLIENT_SECRET, STATS_API_TOKEN, OWNER_USER_ID and ASSETS
 * @param {object} [sessionDict] the session's log entry, which gets a chat's caller, outcome and Anthropic usage
 * @returns {Promise<Response>} JSON: the result, or { errorString } with a 4xx/5xx status; Google sign-in answers with redirects
 */
export async function getAccountApiResponse(request, env, sessionDict) {
  const routeKeyString = `${request.method} ${new URL(request.url).pathname}`;
  const accountRouteHandler = ROUTE_HANDLER_DICT[routeKeyString];
  const otherRouteHandler = GITHUB_ROUTE_HANDLER_DICT[routeKeyString] || JIRA_ROUTE_HANDLER_DICT[routeKeyString] || STATS_ROUTE_HANDLER_DICT[routeKeyString];
  if (!accountRouteHandler && !otherRouteHandler) return getJsonResponse({ errorString: "Not found." }, 404);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) return getJsonResponse({ errorString: "Cross-site request refused." }, 403);
  schemaPromise ??= getSchemaReadyPromise(env);
  await schemaPromise;
  if (accountRouteHandler) return accountRouteHandler(request, env, sessionDict);
  return otherRouteHandler(request, env, await getSessionUserRow(request, env));
}

/**
 * Finds the signed-in user from the session cookie.
 *
 * @param {Request} request the HTTP request
 * @param {object} env Worker env with DB
 * @returns {Promise<object|null>} the user row, or null when not signed in
 */
export async function getSignedInUserRow(request, env) {
  schemaPromise ??= getSchemaReadyPromise(env);
  await schemaPromise;
  return getSessionUserRow(request, env);
}

/**
 * Loads an account for a signed-in MCP connection, with its Anthropic key decrypted.
 *
 * @param {object} env Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {number} userIdInteger the user's id
 * @returns {Promise<{userIdInteger: number, usernameString: string, apiKeyString: string|null, trialApiKeyString: string|null}|null>} the account with
 *   its own key and, if it has trial left, our trial key; or null if it was deleted
 */
export async function getAccountDictByUserId(env, userIdInteger) {
  schemaPromise ??= getSchemaReadyPromise(env);
  await schemaPromise;
  const userRow = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userIdInteger).first();
  if (!userRow) return null;
  const apiKeyString = userRow.anthropic_key_ciphertext && env.KEY_ENCRYPTION_SECRET
    ? await getDecryptedKeyString(userRow.anthropic_key_ciphertext, userRow.id, env.KEY_ENCRYPTION_SECRET) : null;
  return { userIdInteger: userRow.id, usernameString: userRow.username, apiKeyString, trialApiKeyString: getTrialApiKeyString(env, userRow) };
}

async function postSignupResponse(request, env) {
  const { username: usernameString = "", password: passwordString = "" } = await request.json();
  if (!(await isAllowedByRateLimit(request, env))) return getJsonResponse({ errorString: "Too many tries. Wait a minute." }, 429);
  if (!USERNAME_REGEX.test(usernameString)) return getJsonResponse({ errorString: "Username: 3 to 32 of a-z, 0-9, _ or -." }, 400);
  if (passwordString.length < MIN_PASSWORD_LENGTH_INTEGER || passwordString.length > 128) return getJsonResponse({ errorString: `Password: ${MIN_PASSWORD_LENGTH_INTEGER} to 128 characters. A few random words work well.` }, 400);
  const { hashString, saltString } = await getPasswordHashDict(passwordString);
  const insertResult = await env.DB.prepare("INSERT INTO users (username, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(username) DO NOTHING")
    .bind(usernameString, hashString, saltString, new Date().toISOString()).run();
  if (!insertResult.meta.changes) return getJsonResponse({ errorString: "That username is taken." }, 409);
  return getSessionResponse(env, insertResult.meta.last_row_id, getMeDict(env, { username: usernameString }), 201);
}

async function postLoginResponse(request, env) {
  const { username: usernameString = "", password: passwordString = "" } = await request.json();
  if (!(await isAllowedByRateLimit(request, env))) return getJsonResponse({ errorString: "Too many tries. Wait a minute." }, 429);
  const userRow = await env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(usernameString).first();
  if (!userRow?.password_hash || !(await isPasswordMatching(passwordString, userRow.password_hash, userRow.password_salt))) return getJsonResponse({ errorString: "Wrong username or password." }, 401);
  return getSessionResponse(env, userRow.id, getMeDict(env, userRow), 200);
}

async function postLogoutResponse(request, env) {
  const tokenString = getSessionTokenString(request);
  if (tokenString) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await getTokenHashString(tokenString)).run();
  return getJsonResponse({ isLoggedOut: true }, 200, { "Set-Cookie": `${SESSION_COOKIE_STRING}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

async function getMeResponse(request, env) {
  const userRow = await getSessionUserRow(request, env);
  return userRow ? getJsonResponse(getMeDict(env, userRow)) : getJsonResponse({ errorString: "Not signed in." }, 401);
}

async function getUsageResponse(request, env) {
  const userRow = await getSessionUserRow(request, env);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  return getJsonResponse(await getUsageDict(env, userRow));
}

async function putAnthropicKeyResponse(request, env) {
  const userRow = await getSessionUserRow(request, env);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  if (!env.KEY_ENCRYPTION_SECRET) return getJsonResponse({ errorString: "Saving keys isn't switched on yet." }, 503);
  const { anthropicKey: apiKeyString = "" } = await request.json();
  if (!/^sk-ant-[\w-]{20,200}$/.test(apiKeyString)) return getJsonResponse({ errorString: "That doesn't look like an Anthropic API key (sk-ant-…)." }, 400);
  if (!(await isAnthropicKeyWorking(apiKeyString, env))) return getJsonResponse({ errorString: "Anthropic didn't accept that key." }, 400);
  const keyHintString = `…${apiKeyString.slice(-4)}`;
  await env.DB.prepare("UPDATE users SET anthropic_key_ciphertext = ?, anthropic_key_hint = ? WHERE id = ?")
    .bind(await getEncryptedKeyString(apiKeyString, userRow.id, env.KEY_ENCRYPTION_SECRET), keyHintString, userRow.id).run();
  return getJsonResponse({ ...getMeDict(env, userRow), isKeySet: true, keyHintString });
}

async function deleteAnthropicKeyResponse(request, env) {
  const userRow = await getSessionUserRow(request, env);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await env.DB.prepare("UPDATE users SET anthropic_key_ciphertext = NULL, anthropic_key_hint = NULL WHERE id = ?").bind(userRow.id).run();
  return getJsonResponse({ ...getMeDict(env, userRow), isKeySet: false, keyHintString: null });
}

async function deleteMemoryResponse(request, env) {
  const userRow = await getSessionUserRow(request, env);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await deleteMemoryByUserId(env, userRow.id);
  await deleteDecisionGapsByUserId(env, userRow.id);
  await deleteReceivedPromptsByUserId(env, userRow.id);
  return new Response(null, { status: 204 });
}

async function getDecisionsResponse(request, env) {
  const userRow = await getSessionUserRow(request, env);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  const queryParams = new URL(request.url).searchParams;
  const dayInteger = Number(queryParams.get("days") ?? 30);
  if (!DECISION_DAY_LIST.includes(dayInteger)) return getJsonResponse({ errorString: `days: ${DECISION_DAY_LIST.join(", ")}.` }, 400);
  const isOwner = String(userRow.id) === env.OWNER_USER_ID;
  const isEveryone = queryParams.get("scope") === "everyone";
  if (isEveryone && !isOwner) return getJsonResponse({ errorString: "Only the owner sees everyone's calls." }, 403);
  const windowStartString = new Date(Date.now() - dayInteger * 86400000).toISOString();
  // The log outlives a deleted account and D1 can give its id to a new one, so a user sees nothing from before they signed up.
  const startString = isEveryone || windowStartString > userRow.created_at ? windowStartString : userRow.created_at;
  return getJsonResponse({ ...await getDecisionResultDict(env, { userIdInteger: isEveryone ? null : userRow.id, startString, isNotrackIncluded: !isEveryone || queryParams.get("tests") === "1" }), isOwner });
}

async function postChatResponse(request, env, sessionDict) {
  sessionDict.isLoggedBeforeResponse = true;
  const userRow = await getSessionUserRow(request, env);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  const trialApiKeyString = userRow.anthropic_key_ciphertext ? null : getTrialApiKeyString(env, userRow);
  if (!userRow.anthropic_key_ciphertext && !trialApiKeyString) return getJsonResponse({ errorString: "Add your Anthropic key first." }, 400);
  const { messageList = [] } = await request.json();
  const historyMessageList = messageList.slice(-20).filter((message) => ["user", "assistant"].includes(message.role) && typeof message.content === "string");
  const lastMessage = historyMessageList.pop();
  if (lastMessage?.role !== "user" || !lastMessage.content.trim()) return getJsonResponse({ errorString: "Send a message." }, 400);
  sessionDict.promptString = getReceivedPromptString(lastMessage.content);
  const apiKeyString = trialApiKeyString || await getDecryptedKeyString(userRow.anthropic_key_ciphertext, userRow.id, env.KEY_ENCRYPTION_SECRET);
  const interactionDict = { surfaceString: "chat", toolString: "chat", callerString: trialApiKeyString ? "trial" : "own_key", startMillisecondInteger: Date.now(), sessionDict };
  try {
    const { replyString, usage, coverageString } = await getDecidedReplyDict(env, "talk_to_theboringcode",
      { messageString: lastMessage.content, apiKeyString, historyMessageList, effortString: "medium", memoryString: await getSignedInMemoryString(env, userRow.id) }, { userIdInteger: userRow.id, sessionDict });
    addInteractionDataPoint(env, { ...interactionDict, outcomeString: replyString ? "agent" : "fallback_error", usage, coverageString });
    const isTrialOver = trialApiKeyString && await isTrialOverAfterUsage(env, userRow.id, usage);
    if (!replyString) return getJsonResponse({ errorString: "No answer this time. Send it again." }, 502);
    return getJsonResponse({ replyString: isTrialOver ? `${replyString}\n\n(That was the last answer of your free trial. Add your Anthropic key at /account to keep chatting.)` : replyString });
  } catch (error) {
    addInteractionDataPoint(env, { ...interactionDict, outcomeString: "fallback_error" });
    return getJsonResponse({ errorString: `Anthropic: ${error.message || error}` }, 502);
  }
}

async function deleteAccountResponse(request, env) {
  const userRow = await getSessionUserRow(request, env);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await deleteMemoryByUserId(env, userRow.id);
  await deleteDecisionGapsByUserId(env, userRow.id);
  await deleteReceivedPromptsByUserId(env, userRow.id);
  await env.DB.batch([env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userRow.id), env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userRow.id)]);
  return getJsonResponse({ isDeleted: true }, 200, { "Set-Cookie": `${SESSION_COOKIE_STRING}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

async function getProvidersResponse(request, env) {
  return getJsonResponse({ isGoogleEnabled: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
}

async function getGoogleStartResponse(request, env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return getRedirectResponse("/account?error=google_off");
  if (!(await isAllowedByRateLimit(request, env))) return getRedirectResponse("/account?error=too_many");
  const { authUrlString, flowString } = await getGoogleStartDict(env.GOOGLE_CLIENT_ID, `${new URL(request.url).origin}${GOOGLE_CALLBACK_PATH_STRING}`);
  return getRedirectResponse(authUrlString, `${GOOGLE_FLOW_COOKIE_STRING}=${flowString}; Path=${GOOGLE_CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}

async function getGoogleCallbackResponse(request, env) {
  const clearFlowCookieString = `${GOOGLE_FLOW_COOKIE_STRING}=; Path=${GOOGLE_CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  const clientDict = { clientIdString: env.GOOGLE_CLIENT_ID, clientSecretString: env.GOOGLE_CLIENT_SECRET, redirectUrlString: `${new URL(request.url).origin}${GOOGLE_CALLBACK_PATH_STRING}` };
  const identityDict = env.GOOGLE_CLIENT_ID && await getGoogleIdentityDict(new URL(request.url).searchParams, getCookieString(request, GOOGLE_FLOW_COOKIE_STRING), clientDict);
  if (!identityDict) return getRedirectResponse("/account?error=google", clearFlowCookieString);
  const userRow = await env.DB.prepare("SELECT * FROM users WHERE google_sub = ?").bind(identityDict.googleSubString).first()
    ?? await getNewGoogleUserRow(env, identityDict);
  const nextPathString = decodeURIComponent(getCookieString(request, NEXT_COOKIE_STRING) || "");
  const locationString = nextPathString.startsWith("/authorize?") ? nextPathString : "/account";
  return getRedirectResponse(locationString, clearFlowCookieString, `${NEXT_COOKIE_STRING}=; Path=/; Secure; SameSite=Lax; Max-Age=0`, await getSessionCookieString(env, userRow.id));
}

async function getNewGoogleUserRow(env, identityDict) {
  const baseUsernameString = (identityDict.emailString || "user").split("@")[0].toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24).padEnd(3, "_");
  for (let tryInteger = 0; tryInteger < 5; tryInteger++) {
    const usernameString = tryInteger ? `${baseUsernameString}-${crypto.getRandomValues(new Uint16Array(1))[0]}` : baseUsernameString;
    const insertResult = await env.DB.prepare("INSERT INTO users (username, password_hash, password_salt, google_sub, email, created_at) VALUES (?, '', '', ?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(usernameString, identityDict.googleSubString, identityDict.emailString, new Date().toISOString()).run();
    if (insertResult.meta.changes) return env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(insertResult.meta.last_row_id).first();
  }
  throw new Error("Couldn't find a free username.");
}

async function getSchemaReadyPromise(env) {
  await env.DB.batch(SCHEMA_STATEMENT_LIST.map((statementString) => env.DB.prepare(statementString)));
  for (const statementString of SCHEMA_CHANGE_STATEMENT_LIST) {
    try {
      await env.DB.prepare(statementString).run();
    } catch (error) {
      if (!/duplicate column/i.test(error.message)) throw error;
    }
  }
}

async function getSessionResponse(env, userIdInteger, meDict, statusInteger) {
  return getJsonResponse(meDict, statusInteger, { "Set-Cookie": await getSessionCookieString(env, userIdInteger) });
}

async function getSessionCookieString(env, userIdInteger) {
  const tokenString = getNewSessionTokenString();
  const expiresDate = new Date(Date.now() + SESSION_DAY_INTEGER * 86400000);
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await getTokenHashString(tokenString), userIdInteger, expiresDate.toISOString()).run();
  return `${SESSION_COOKIE_STRING}=${tokenString}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAY_INTEGER * 86400}`;
}

async function getSessionUserRow(request, env) {
  const tokenString = getSessionTokenString(request);
  if (!tokenString) return null;
  return env.DB.prepare("SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?")
    .bind(await getTokenHashString(tokenString), new Date().toISOString()).first();
}

function getSessionTokenString(request) {
  return getCookieString(request, SESSION_COOKIE_STRING);
}

async function isAllowedByRateLimit(request, env) {
  return !env.AUTH_RATE_LIMITER || (await env.AUTH_RATE_LIMITER.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" })).success;
}

async function isAnthropicKeyWorking(apiKeyString, env) {
  if (env.ANTHROPIC_KEY_CHECK === "skip") return true;
  try {
    await new Anthropic({ apiKey: apiKeyString }).models.list({ limit: 1 });
    return true;
  } catch {
    return false;
  }
}

function getMeDict(env, userRow) {
  const trialLeftCentInteger = env.TRIAL_ANTHROPIC_API_KEY ? Math.floor(getTrialLeftMicrodollarInteger(userRow) / 10000) : 0;
  return { usernameString: userRow.username, isKeySet: Boolean(userRow.anthropic_key_ciphertext), keyHintString: userRow.anthropic_key_hint || null, trialLeftCentInteger };
}

