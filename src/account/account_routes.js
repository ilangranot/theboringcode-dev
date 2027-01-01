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
import { getDecidedReplyDict, getRuleCoverageDict } from "theboringcode-mcp/src/decisions/graph_agent.js";
import { addOurSpend, getOurModelDict, isOurBudgetLeft, isToolOnOurKey } from "theboringcode-mcp/src/agent/our_key.js";
import { getMatchingRuleString } from "theboringcode-mcp/src/agent/torah_source.js";
import { deleteReceivedPromptsByUserId, getReceivedPromptString } from "theboringcode-mcp/src/session_log/received_prompt.js";
import { ADMIN_ROUTE_HANDLER_DICT } from "./admin_routes.js";
import { GITHUB_ROUTE_HANDLER_DICT } from "./github_routes.js";
import { JIRA_ROUTE_HANDLER_DICT } from "./jira_routes.js";
import { getReviewTokenUserIdInteger, REVIEW_TOKEN_ROUTE_HANDLER_DICT } from "./review_token.js";
import { STATS_ROUTE_HANDLER_DICT } from "../stats/review_session_stats.js";
import { TOKEN_USAGE_ROUTE_HANDLER_DICT } from "../stats/token_usage.js";
import { CONTROL_PANEL_ROUTE_HANDLER_DICT } from "../contributions/control_panel_routes.js";
import { DECISION_ROUTE_HANDLER_DICT } from "../decisions/decision_routes.js";
import { getCookieString, getJsonResponse, getRedirectResponse } from "./http_response.js";
import { isAdminRow, isOwnerRow } from "./user_role.js";

const CHAT_TOOL_STRING = "talk_to_theboringcode";
const NO_AI_NOTE_STRING = "(From the Torah's rules, without AI. Save your own Anthropic key on this page and our agent answers in its own words.)";
const SESSION_COOKIE_STRING = "tbc_session";
const GOOGLE_FLOW_COOKIE_STRING = "tbc_google_flow";
// Where to go after signing in, when an MCP client sent the user to /authorize first; set by /account.
const NEXT_COOKIE_STRING = "tbc_next";
const GOOGLE_CALLBACK_PATH_STRING = "/api/auth/google/callback";
const SESSION_DAY_INTEGER = 30;
const USERNAME_REGEX = /^[a-z0-9_-]{3,32}$/;
const MIN_PASSWORD_LENGTH_INTEGER = 15; // NIST SP 800-63B rev 4, password-only accounts
const SCHEMA_STATEMENT_LIST = [
  "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, anthropic_key_ciphertext TEXT, anthropic_key_hint TEXT, created_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS deleted_user (id INTEGER PRIMARY KEY)",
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
  "ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE users ADD COLUMN review_token_hash TEXT",
  "CREATE UNIQUE INDEX IF NOT EXISTS users_review_token_hash ON users(review_token_hash)",
];
// A new account's id: one more than any account ever had. SQLite would hand a deleted account's id out again, and with it the owner's role and the agents still connected to that id.
const NEW_USER_ID_STRING = "(SELECT MAX(id) + 1 FROM (SELECT id FROM users UNION ALL SELECT id FROM deleted_user))";
const OTHER_ROUTE_HANDLER_DICT = { ...ADMIN_ROUTE_HANDLER_DICT, ...GITHUB_ROUTE_HANDLER_DICT, ...JIRA_ROUTE_HANDLER_DICT, ...REVIEW_TOKEN_ROUTE_HANDLER_DICT, ...STATS_ROUTE_HANDLER_DICT, ...DECISION_ROUTE_HANDLER_DICT, ...TOKEN_USAGE_ROUTE_HANDLER_DICT, ...CONTROL_PANEL_ROUTE_HANDLER_DICT };
const ROUTE_HANDLER_DICT = {
  "POST /api/signup": postSignupResponse,
  "POST /api/login": postLoginResponse,
  "POST /api/logout": postLogoutResponse,
  "GET /api/me": getMeResponse,
  "GET /api/usage": getUsageResponse,
  "PUT /api/anthropic-key": putAnthropicKeyResponse,
  "DELETE /api/anthropic-key": deleteAnthropicKeyResponse,
  "DELETE /api/memory": deleteMemoryResponse,
  "POST /api/chat": postChatResponse,
  "DELETE /api/account": deleteAccountResponse,
  "GET /api/auth/providers": getProvidersResponse,
  "GET /api/auth/google/start": getGoogleStartResponse,
  [`GET ${GOOGLE_CALLBACK_PATH_STRING}`]: getGoogleCallbackResponse,
};
// Every endpoint, as "GET /api/me"; test/live_endpoint_list.test.mjs keeps the live checks complete with it.
export const ENDPOINT_STRING_LIST = Object.keys({ ...ROUTE_HANDLER_DICT, ...OTHER_ROUTE_HANDLER_DICT });
let schemaPromise;

/**
 * Answers a request to /api/*.
 *
 * @param {Request} request the HTTP request
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET, AUTH_RATE_LIMITER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SITE_ORIGIN, ENVIRONMENT_NAME, GITHUB_APP_SETUP_TOKEN, ATLASSIAN_CLIENT_ID, ATLASSIAN_CLIENT_SECRET, STATS_API_TOKEN, OWNER_USER_ID, SIGN_IN_REQUIRED and ASSETS
 * @param {object} [sessionDict] the session's log entry, which gets a chat's caller, outcome and Anthropic usage
 * @returns {Promise<Response>} JSON: the result, or { errorString } with a 4xx/5xx status; Google sign-in answers with redirects
 */
export async function getAccountApiResponse(request, workerEnvironment, sessionDict) {
  const routeKeyString = `${request.method} ${new URL(request.url).pathname}`;
  const accountRouteHandler = ROUTE_HANDLER_DICT[routeKeyString];
  const otherRouteHandler = OTHER_ROUTE_HANDLER_DICT[routeKeyString];
  if (!accountRouteHandler && !otherRouteHandler) return getJsonResponse({ errorString: "Not found." }, 404);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) return getJsonResponse({ errorString: "Cross-site request refused." }, 403);
  schemaPromise ??= getSchemaReadyPromise(workerEnvironment);
  await schemaPromise;
  if (accountRouteHandler) return accountRouteHandler(request, workerEnvironment, sessionDict);
  return otherRouteHandler(request, workerEnvironment, await getSessionUserRow(request, workerEnvironment));
}

/**
 * Finds the signed-in user from the session cookie.
 *
 * @param {Request} request the HTTP request
 * @param {object} workerEnvironment Worker env with DB
 * @returns {Promise<object|null>} the user row, or null when not signed in
 */
export async function getSignedInUserRow(request, workerEnvironment) {
  schemaPromise ??= getSchemaReadyPromise(workerEnvironment);
  await schemaPromise;
  return getSessionUserRow(request, workerEnvironment);
}

/**
 * Loads an account for a signed-in MCP connection, with its Anthropic key decrypted.
 *
 * @param {object} workerEnvironment Worker env with DB and KEY_ENCRYPTION_SECRET
 * @param {number} userIdInteger the user's id
 * @returns {Promise<{userIdInteger: number, usernameString: string, apiKeyString: string|null, trialApiKeyString: string|null}|null>} the account with
 *   its own key and, if it has trial left, our trial key; or null if it was deleted
 */
export async function getAccountDictByUserId(workerEnvironment, userIdInteger) {
  schemaPromise ??= getSchemaReadyPromise(workerEnvironment);
  await schemaPromise;
  const userRow = await workerEnvironment.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userIdInteger).first();
  if (!userRow) return null;
  const apiKeyString = userRow.anthropic_key_ciphertext && workerEnvironment.KEY_ENCRYPTION_SECRET
    ? await getDecryptedKeyString(userRow.anthropic_key_ciphertext, userRow.id, workerEnvironment.KEY_ENCRYPTION_SECRET) : null;
  return { userIdInteger: userRow.id, usernameString: userRow.username, apiKeyString, trialApiKeyString: getTrialApiKeyString(workerEnvironment, userRow) };
}

/**
 * Finds the account a review token belongs to.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {string} tokenString the token the hook or the GitHub Action sent
 * @returns {Promise<number|null>} the user's id, or null when no account has this token
 */
export async function getUserIdIntegerByReviewToken(workerEnvironment, tokenString) {
  schemaPromise ??= getSchemaReadyPromise(workerEnvironment);
  await schemaPromise;
  return getReviewTokenUserIdInteger(workerEnvironment, tokenString);
}

async function postSignupResponse(request, workerEnvironment) {
  const { username: usernameString = "", password: passwordString = "" } = await request.json();
  if (!(await isAllowedByRateLimit(request, workerEnvironment))) return getJsonResponse({ errorString: "Too many tries. Wait a minute." }, 429);
  if (!USERNAME_REGEX.test(usernameString)) return getJsonResponse({ errorString: "Username: 3 to 32 of a-z, 0-9, _ or -." }, 400);
  if (passwordString.length < MIN_PASSWORD_LENGTH_INTEGER || passwordString.length > 128) return getJsonResponse({ errorString: `Password: ${MIN_PASSWORD_LENGTH_INTEGER} to 128 characters. A few random words work well.` }, 400);
  const { hashString, saltString } = await getPasswordHashDict(passwordString);
  const insertResult = await workerEnvironment.DB.prepare(`INSERT INTO users (id, username, password_hash, password_salt, created_at) VALUES (${NEW_USER_ID_STRING}, ?, ?, ?, ?) ON CONFLICT(username) DO NOTHING`)
    .bind(usernameString, hashString, saltString, new Date().toISOString()).run();
  if (!insertResult.meta.changes) return getJsonResponse({ errorString: "That username is taken." }, 409);
  return getSessionResponse(workerEnvironment, insertResult.meta.last_row_id, getMeDict(workerEnvironment, { username: usernameString }), 201);
}

async function postLoginResponse(request, workerEnvironment) {
  const { username: usernameString = "", password: passwordString = "" } = await request.json();
  if (!(await isAllowedByRateLimit(request, workerEnvironment))) return getJsonResponse({ errorString: "Too many tries. Wait a minute." }, 429);
  const userRow = await workerEnvironment.DB.prepare("SELECT * FROM users WHERE username = ?").bind(usernameString).first();
  if (!userRow?.password_hash || !(await isPasswordMatching(passwordString, userRow.password_hash, userRow.password_salt))) return getJsonResponse({ errorString: "Wrong username or password." }, 401);
  return getSessionResponse(workerEnvironment, userRow.id, getMeDict(workerEnvironment, userRow), 200);
}

async function postLogoutResponse(request, workerEnvironment) {
  const tokenString = getSessionTokenString(request);
  if (tokenString) await workerEnvironment.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await getTokenHashString(tokenString)).run();
  return getJsonResponse({ isLoggedOut: true }, 200, { "Set-Cookie": `${SESSION_COOKIE_STRING}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

async function getMeResponse(request, workerEnvironment) {
  const userRow = await getSessionUserRow(request, workerEnvironment);
  return userRow ? getJsonResponse(getMeDict(workerEnvironment, userRow)) : getJsonResponse({ errorString: "Not signed in." }, 401);
}

async function getUsageResponse(request, workerEnvironment) {
  const userRow = await getSessionUserRow(request, workerEnvironment);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  return getJsonResponse(await getUsageDict(workerEnvironment, userRow));
}

async function putAnthropicKeyResponse(request, workerEnvironment) {
  const userRow = await getSessionUserRow(request, workerEnvironment);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  if (!workerEnvironment.KEY_ENCRYPTION_SECRET) return getJsonResponse({ errorString: "Saving keys isn't switched on yet." }, 503);
  const { anthropicKey: apiKeyString = "" } = await request.json();
  if (!/^sk-ant-[\w-]{20,200}$/.test(apiKeyString)) return getJsonResponse({ errorString: "That doesn't look like an Anthropic API key (sk-ant-…)." }, 400);
  if (!(await isAnthropicKeyWorking(apiKeyString, workerEnvironment))) return getJsonResponse({ errorString: "Anthropic didn't accept that key." }, 400);
  const keyHintString = `…${apiKeyString.slice(-4)}`;
  await workerEnvironment.DB.prepare("UPDATE users SET anthropic_key_ciphertext = ?, anthropic_key_hint = ? WHERE id = ?")
    .bind(await getEncryptedKeyString(apiKeyString, userRow.id, workerEnvironment.KEY_ENCRYPTION_SECRET), keyHintString, userRow.id).run();
  return getJsonResponse({ ...getMeDict(workerEnvironment, userRow), isKeySet: true, keyHintString });
}

async function deleteAnthropicKeyResponse(request, workerEnvironment) {
  const userRow = await getSessionUserRow(request, workerEnvironment);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await workerEnvironment.DB.prepare("UPDATE users SET anthropic_key_ciphertext = NULL, anthropic_key_hint = NULL WHERE id = ?").bind(userRow.id).run();
  return getJsonResponse({ ...getMeDict(workerEnvironment, userRow), isKeySet: false, keyHintString: null });
}

async function deleteMemoryResponse(request, workerEnvironment) {
  const userRow = await getSessionUserRow(request, workerEnvironment);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await deleteMemoryByUserId(workerEnvironment, userRow.id);
  await deleteDecisionGapsByUserId(workerEnvironment, userRow.id);
  await deleteReceivedPromptsByUserId(workerEnvironment, userRow.id);
  return new Response(null, { status: 204 });
}

async function postChatResponse(request, workerEnvironment, sessionDict) {
  sessionDict.isLoggedBeforeResponse = true;
  const userRow = await getSessionUserRow(request, workerEnvironment);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  const trialApiKeyString = userRow.anthropic_key_ciphertext ? null : getTrialApiKeyString(workerEnvironment, userRow);
  if (!userRow.anthropic_key_ciphertext && !trialApiKeyString) return getJsonResponse({ errorString: "Add your Anthropic key first." }, 400);
  const { messageList = [] } = await request.json();
  const historyMessageList = messageList.slice(-20).filter((chatMessageDict) => ["user", "assistant"].includes(chatMessageDict.role) && typeof chatMessageDict.content === "string");
  const lastMessage = historyMessageList.pop();
  if (lastMessage?.role !== "user" || !lastMessage.content.trim()) return getJsonResponse({ errorString: "Send a message." }, 400);
  sessionDict.promptString = getReceivedPromptString(lastMessage.content);
  const apiKeyString = trialApiKeyString || await getDecryptedKeyString(userRow.anthropic_key_ciphertext, userRow.id, workerEnvironment.KEY_ENCRYPTION_SECRET);
  const interactionDict = { surfaceString: "chat", toolString: "chat", callerString: trialApiKeyString ? "trial" : "own_key", startMillisecondInteger: Date.now(), sessionDict };
  try {
    if (trialApiKeyString && !(isToolOnOurKey(workerEnvironment, CHAT_TOOL_STRING) && await isOurBudgetLeft(workerEnvironment))) {
      sessionDict.answerString = `${await getMatchingRuleString(workerEnvironment, lastMessage.content)}\n\n${NO_AI_NOTE_STRING}`;
      addInteractionDataPoint(workerEnvironment, { ...interactionDict, outcomeString: "tool", coverageString: getRuleCoverageDict(workerEnvironment, []).coverageString });
      return getJsonResponse({ replyString: sessionDict.answerString });
    }
    const modelDict = trialApiKeyString ? await getOurModelDict(workerEnvironment, CHAT_TOOL_STRING) : {};
    const { replyString, usage: claudeUsageDict, coverageString } = await getDecidedReplyDict(workerEnvironment, CHAT_TOOL_STRING,
      { messageString: lastMessage.content, apiKeyString, historyMessageList, effortString: "medium", ...modelDict, memoryString: await getSignedInMemoryString(workerEnvironment, userRow.id) }, { userIdInteger: userRow.id, sessionDict });
    addInteractionDataPoint(workerEnvironment, { ...interactionDict, outcomeString: replyString ? "agent" : "fallback_error", usage: claudeUsageDict, coverageString });
    if (trialApiKeyString) await addOurSpend(workerEnvironment, claudeUsageDict);
    const isTrialOver = trialApiKeyString && await isTrialOverAfterUsage(workerEnvironment, userRow.id, claudeUsageDict);
    if (!replyString) return getJsonResponse({ errorString: "No answer this time. Send it again." }, 502);
    sessionDict.answerString = isTrialOver ? `${replyString}\n\n(That was the last answer of your free trial. Add your Anthropic key at /account to keep chatting.)` : replyString;
    return getJsonResponse({ replyString: sessionDict.answerString });
  } catch (agentError) {
    addInteractionDataPoint(workerEnvironment, { ...interactionDict, outcomeString: "fallback_error" });
    return getJsonResponse({ errorString: `Anthropic: ${agentError.message || agentError}` }, 502);
  }
}

async function deleteAccountResponse(request, workerEnvironment) {
  const userRow = await getSessionUserRow(request, workerEnvironment);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await deleteMemoryByUserId(workerEnvironment, userRow.id);
  await deleteDecisionGapsByUserId(workerEnvironment, userRow.id);
  await deleteReceivedPromptsByUserId(workerEnvironment, userRow.id);
  await workerEnvironment.DB.batch([workerEnvironment.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userRow.id), workerEnvironment.DB.prepare("DELETE FROM users WHERE id = ?").bind(userRow.id),
    workerEnvironment.DB.prepare("INSERT OR IGNORE INTO deleted_user (id) VALUES (?)").bind(userRow.id)]);
  return getJsonResponse({ isDeleted: true }, 200, { "Set-Cookie": `${SESSION_COOKIE_STRING}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

async function getProvidersResponse(request, workerEnvironment) {
  return getJsonResponse({ isGoogleEnabled: Boolean(workerEnvironment.GOOGLE_CLIENT_ID && workerEnvironment.GOOGLE_CLIENT_SECRET) });
}

async function getGoogleStartResponse(request, workerEnvironment) {
  if (!workerEnvironment.GOOGLE_CLIENT_ID || !workerEnvironment.GOOGLE_CLIENT_SECRET) return getRedirectResponse("/account?error=google_off");
  if (!(await isAllowedByRateLimit(request, workerEnvironment))) return getRedirectResponse("/account?error=too_many");
  const { authUrlString, flowString } = await getGoogleStartDict(workerEnvironment.GOOGLE_CLIENT_ID, `${new URL(request.url).origin}${GOOGLE_CALLBACK_PATH_STRING}`);
  return getRedirectResponse(authUrlString, `${GOOGLE_FLOW_COOKIE_STRING}=${flowString}; Path=${GOOGLE_CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}

async function getGoogleCallbackResponse(request, workerEnvironment) {
  const clearFlowCookieString = `${GOOGLE_FLOW_COOKIE_STRING}=; Path=${GOOGLE_CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  const clientDict = { clientIdString: workerEnvironment.GOOGLE_CLIENT_ID, clientSecretString: workerEnvironment.GOOGLE_CLIENT_SECRET, redirectUrlString: `${new URL(request.url).origin}${GOOGLE_CALLBACK_PATH_STRING}` };
  const identityDict = workerEnvironment.GOOGLE_CLIENT_ID && await getGoogleIdentityDict(new URL(request.url).searchParams, getCookieString(request, GOOGLE_FLOW_COOKIE_STRING), clientDict);
  if (!identityDict) return getRedirectResponse("/account?error=google", clearFlowCookieString);
  const userRow = await workerEnvironment.DB.prepare("SELECT * FROM users WHERE google_sub = ?").bind(identityDict.googleSubString).first()
    ?? await getNewGoogleUserRow(workerEnvironment, identityDict);
  const nextPathString = decodeURIComponent(getCookieString(request, NEXT_COOKIE_STRING) || "");
  const locationString = nextPathString.startsWith("/authorize?") ? nextPathString : "/account";
  return getRedirectResponse(locationString, clearFlowCookieString, `${NEXT_COOKIE_STRING}=; Path=/; Secure; SameSite=Lax; Max-Age=0`, await getSessionCookieString(workerEnvironment, userRow.id));
}

async function getNewGoogleUserRow(workerEnvironment, identityDict) {
  const baseUsernameString = (identityDict.emailString || "user").split("@")[0].toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24).padEnd(3, "_");
  for (let tryInteger = 0; tryInteger < 5; tryInteger++) {
    const usernameString = tryInteger ? `${baseUsernameString}-${crypto.getRandomValues(new Uint16Array(1))[0]}` : baseUsernameString;
    const insertResult = await workerEnvironment.DB.prepare(`INSERT INTO users (id, username, password_hash, password_salt, google_sub, email, created_at) VALUES (${NEW_USER_ID_STRING}, ?, '', '', ?, ?, ?) ON CONFLICT DO NOTHING`)
      .bind(usernameString, identityDict.googleSubString, identityDict.emailString, new Date().toISOString()).run();
    if (insertResult.meta.changes) return workerEnvironment.DB.prepare("SELECT * FROM users WHERE id = ?").bind(insertResult.meta.last_row_id).first();
  }
  throw new Error("Couldn't find a free username.");
}

async function getSchemaReadyPromise(workerEnvironment) {
  await workerEnvironment.DB.batch(SCHEMA_STATEMENT_LIST.map((statementString) => workerEnvironment.DB.prepare(statementString)));
  for (const statementString of SCHEMA_CHANGE_STATEMENT_LIST) {
    try {
      await workerEnvironment.DB.prepare(statementString).run();
    } catch (schemaError) {
      if (!/duplicate column/i.test(schemaError.message)) throw schemaError;
    }
  }
}

async function getSessionResponse(workerEnvironment, userIdInteger, meDict, statusInteger) {
  return getJsonResponse(meDict, statusInteger, { "Set-Cookie": await getSessionCookieString(workerEnvironment, userIdInteger) });
}

async function getSessionCookieString(workerEnvironment, userIdInteger) {
  const tokenString = getNewSessionTokenString();
  const expiresDate = new Date(Date.now() + SESSION_DAY_INTEGER * 86400000);
  await workerEnvironment.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await getTokenHashString(tokenString), userIdInteger, expiresDate.toISOString()).run();
  return `${SESSION_COOKIE_STRING}=${tokenString}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAY_INTEGER * 86400}`;
}

async function getSessionUserRow(request, workerEnvironment) {
  const tokenString = getSessionTokenString(request);
  if (!tokenString) return null;
  return workerEnvironment.DB.prepare("SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?")
    .bind(await getTokenHashString(tokenString), new Date().toISOString()).first();
}

function getSessionTokenString(request) {
  return getCookieString(request, SESSION_COOKIE_STRING);
}

async function isAllowedByRateLimit(request, workerEnvironment) {
  return !workerEnvironment.AUTH_RATE_LIMITER || (await workerEnvironment.AUTH_RATE_LIMITER.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" })).success;
}

async function isAnthropicKeyWorking(apiKeyString, workerEnvironment) {
  if (workerEnvironment.ANTHROPIC_KEY_CHECK === "skip") return true;
  try {
    await new Anthropic({ apiKey: apiKeyString }).models.list({ limit: 1 });
    return true;
  } catch {
    return false;
  }
}

function getMeDict(workerEnvironment, userRow) {
  const trialLeftCentInteger = workerEnvironment.TRIAL_ANTHROPIC_API_KEY ? Math.floor(getTrialLeftMicrodollarInteger(userRow) / 10000) : 0;
  return { usernameString: userRow.username, isKeySet: Boolean(userRow.anthropic_key_ciphertext), keyHintString: userRow.anthropic_key_hint || null, trialLeftCentInteger, isAdmin: isAdminRow(workerEnvironment, userRow), isOwner: isOwnerRow(workerEnvironment, userRow) };
}

