// Calls the deployed site that LIVE_SITE_ORIGIN names, staging by default. Every call is marked as our own traffic, and its referrer labels it as a live check in Grafana's Synthetics section.
import { setTimeout as wait } from "node:timers/promises";

export const SITE_ORIGIN_STRING = process.env.LIVE_SITE_ORIGIN || "https://staging.theboringcode.dev";
// Staging needs sign-in to connect an agent and to review; production doesn't yet (SIGN_IN_REQUIRED in wrangler.jsonc).
export const isSignInRequired = new URL(SITE_ORIGIN_STRING).hostname.startsWith("staging.");
const NOTRACK_COOKIE_STRING = "tbc_notrack=1";
const LIVE_CHECK_REFERRER_URL_STRING = "https://live-check.theboringcode.dev/";
const TIMEOUT_MILLISECOND_INTEGER = 20000;
const RATE_LIMIT_MILLISECOND_INTEGER = 61000;
const SHORT_NAME_DIFF_STRING = "diff --git a/pay.py b/pay.py\n--- /dev/null\n+++ b/pay.py\n@@ -0,0 +1,5 @@\n+def total(rows):\n+    out = 0\n+    for r in rows:\n+        out += r[\"amount\"]\n+    return out\n";

/**
 * Calls a page or an endpoint, without following redirects. The site takes 10 sign-in tries a minute from one address; over that, it waits a minute and tries once more.
 *
 * @param {string} endpointString the method and path, e.g. "GET /api/me"
 * @param {{bodyDict?: object, cookieString?: string}} [optionDict] a JSON body ({} by default, none for GET) and the cookies to send
 * @returns {Promise<Response>} the site's response
 */
export async function getSiteResponse(endpointString, { bodyDict = {}, cookieString = "" } = {}) {
  const [methodString, pathString] = endpointString.split(" ");
  const getResponse = () => getLiveResponse(`${SITE_ORIGIN_STRING}${pathString}`, {
    method: methodString, body: methodString === "GET" ? undefined : JSON.stringify(bodyDict),
    headers: { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString },
  });
  const firstResponse = await getResponse();
  if (!isRateLimited(firstResponse)) return firstResponse;
  await wait(RATE_LIMIT_MILLISECOND_INTEGER);
  return getResponse();
}

/**
 * Calls any address of ours, without following redirects.
 *
 * @param {string} urlString the address
 * @param {RequestInit} [requestDict] fetch's options, with headers as a plain object
 * @returns {Promise<Response>} the response
 */
export function getLiveResponse(urlString, requestDict = {}) {
  const cookieString = [NOTRACK_COOKIE_STRING, requestDict.headers?.Cookie].filter(Boolean).join("; ");
  return fetch(urlString, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MILLISECOND_INTEGER), ...requestDict, headers: { ...requestDict.headers, Referer: LIVE_CHECK_REFERRER_URL_STRING, Cookie: cookieString } });
}

/**
 * Asks the MCP server for its tools.
 *
 * @param {string} mcpUrlString the MCP server's address
 * @param {string} [tokenString] the account's access token; none for an anonymous call
 * @returns {Promise<Response>} the MCP response
 */
export function getToolListResponse(mcpUrlString, tokenString) {
  return getLiveResponse(mcpUrlString, {
    method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(tokenString && { Authorization: `Bearer ${tokenString}` }) },
  });
}

/**
 * Sends a diff to /review.
 *
 * @param {string} mcpUrlString an address of the MCP server; /review is on the same host
 * @param {string} [tokenString] a review token or a machine's token; none for an anonymous call
 * @returns {Promise<Response>} the review
 */
export function getReviewResponse(mcpUrlString, tokenString) {
  return getLiveResponse(new URL("/review", mcpUrlString).href, { method: "POST", body: SHORT_NAME_DIFF_STRING, headers: tokenString ? { Authorization: `Bearer ${tokenString}` } : {} });
}

/**
 * Finds the MCP server's addresses on both hosts, as the sign-in server lists them.
 *
 * @param {string} pathString "/mcp" or "/mcp/account"
 * @returns {Promise<string[]>} the addresses that end in the path
 */
export async function getMcpUrlStringList(pathString) {
  const serverDict = await (await getSiteResponse("GET /.well-known/oauth-authorization-server")).json();
  return serverDict.protected_resources.filter((resourceString) => new URL(resourceString).pathname === pathString);
}

/**
 * Finds the addresses that need sign-in: /mcp/account always does, /mcp only where isSignInRequired.
 *
 * @returns {Promise<string[]>} the addresses on both hosts
 */
export async function getSignInMcpUrlStringList() {
  const accountMcpUrlStringList = await getMcpUrlStringList("/mcp/account");
  return isSignInRequired ? [...accountMcpUrlStringList, ...await getMcpUrlStringList("/mcp")] : accountMcpUrlStringList;
}

/**
 * Reads the cookies a response sets, ready to send back.
 *
 * @param {Response} receivedResponse the response
 * @returns {string} the Cookie header's value
 */
export function getSetCookieString(receivedResponse) {
  return receivedResponse.headers.getSetCookie().map((setCookieString) => setCookieString.split(";")[0]).join("; ");
}

// Google's start link answers with a redirect, so it says so there.
function isRateLimited(receivedResponse) {
  return receivedResponse.status === 429 || receivedResponse.headers.get("location")?.endsWith("error=too_many");
}
