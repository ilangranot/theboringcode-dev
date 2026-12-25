// Who sent a request to the website: the user its session cookie names, and the key that groups the visitor's rows in session_log.
import { getTokenHashString } from "../account/account_crypto.js";
import { getVisitorKeyString } from "./visitor_key.js";

const SESSION_COOKIE_TOKEN_REGEX = /(?:^|[;,]\s*)tbc_session=([\w.%-]+)/;

/**
 * Finds out who sent a request.
 *
 * @param {Request} request the HTTP request
 * @param {Response} siteResponse its response; a sign-in's session cookie is only there
 * @param {object} workerEnvironment Worker env with DB and VISITOR_HASH_SECRET
 * @returns {Promise<{userIdInteger: number|null, visitorKeyString: string|null}>} the signed-in user, or null, and the visitor's key
 */
export async function getVisitorDict(request, siteResponse, workerEnvironment) {
  const userIdInteger = await getUserIdIntegerByCookieString(workerEnvironment, request.headers.get("cookie"))
    ?? await getUserIdIntegerByCookieString(workerEnvironment, siteResponse.headers.get("set-cookie"));
  return { userIdInteger, visitorKeyString: await getVisitorKeyString(workerEnvironment, request, userIdInteger) };
}

async function getUserIdIntegerByCookieString(workerEnvironment, cookieString) {
  const tokenString = (cookieString || "").match(SESSION_COOKIE_TOKEN_REGEX)?.[1];
  if (!tokenString || !workerEnvironment.DB) return null;
  const sessionRow = await workerEnvironment.DB.prepare("SELECT user_id FROM sessions WHERE token_hash = ?").bind(await getTokenHashString(tokenString)).first().catch(() => null);
  return sessionRow?.user_id ?? null;
}
