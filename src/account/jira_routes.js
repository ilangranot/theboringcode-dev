// /api/jira/*: a signed-in user connects Jira (Atlassian OAuth), sees their sites and disconnects. Everything is off until ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET are set.
import { getNewSessionTokenString } from "./account_crypto.js";
import { getCookieString, getJsonResponse, getRedirectResponse } from "./http_response.js";
import { getAuthorizeUrlString, isJiraConnectedByCode } from "./jira_oauth.js";

const FLOW_COOKIE_STRING = "tbc_jira_flow";
const CALLBACK_PATH_STRING = "/api/jira/callback";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow), userRow being the signed-in user or null.
export const JIRA_ROUTE_HANDLER_DICT = {
  "GET /api/jira/connect": getConnectResponse,
  [`GET ${CALLBACK_PATH_STRING}`]: getCallbackResponse,
  "GET /api/jira": getJiraResponse,
  "DELETE /api/jira": deleteJiraResponse,
};

async function getConnectResponse(request, workerEnvironment, userRow) {
  if (!isJiraOn(workerEnvironment)) return getJsonResponse({ errorString: "Not found." }, 404);
  if (!userRow) return getRedirectResponse("/account");
  const stateString = getNewSessionTokenString();
  return getRedirectResponse(getAuthorizeUrlString(workerEnvironment.ATLASSIAN_CLIENT_ID, `${workerEnvironment.SITE_ORIGIN}${CALLBACK_PATH_STRING}`, stateString),
    `${FLOW_COOKIE_STRING}=${stateString}; Path=${CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}

async function getCallbackResponse(request, workerEnvironment, userRow) {
  const searchParams = new URL(request.url).searchParams;
  const stateString = getCookieString(request, FLOW_COOKIE_STRING);
  const clearFlowCookieString = `${FLOW_COOKIE_STRING}=; Path=${CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  if (!isJiraOn(workerEnvironment)) return getRedirectResponse("/account?error=jira_off", clearFlowCookieString);
  if (!userRow || !stateString || searchParams.get("state") !== stateString || !searchParams.get("code")) return getRedirectResponse("/account?error=jira", clearFlowCookieString);
  const isConnected = await isJiraConnectedByCode(workerEnvironment, userRow.id, searchParams.get("code"), `${workerEnvironment.SITE_ORIGIN}${CALLBACK_PATH_STRING}`).catch(() => false);
  return getRedirectResponse(isConnected ? "/account?jira=connected" : "/account?error=jira", clearFlowCookieString);
}

async function getJiraResponse(request, workerEnvironment, userRow) {
  if (!isJiraOn(workerEnvironment)) return getJsonResponse({ errorString: "Not found." }, 404);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  const connectionRow = await workerEnvironment.DB.prepare("SELECT site_list_json FROM jira_connection WHERE user_id = ?").bind(userRow.id).first();
  return getJsonResponse({ isConnected: Boolean(connectionRow), siteNameList: connectionRow ? JSON.parse(connectionRow.site_list_json).map((siteDict) => siteDict.name) : [] });
}

async function deleteJiraResponse(request, workerEnvironment, userRow) {
  if (!isJiraOn(workerEnvironment)) return getJsonResponse({ errorString: "Not found." }, 404);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await workerEnvironment.DB.prepare("DELETE FROM jira_connection WHERE user_id = ?").bind(userRow.id).run();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

function isJiraOn(workerEnvironment) {
  return Boolean(workerEnvironment.ATLASSIAN_CLIENT_ID && workerEnvironment.ATLASSIAN_CLIENT_SECRET);
}
