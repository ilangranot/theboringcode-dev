// /api/jira/*: a signed-in user connects Jira (Atlassian OAuth), sees their sites and disconnects. Everything is off until ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET are set.
import { getNewSessionTokenString } from "./account_crypto.js";
import { getCookieString, getJsonResponse, getRedirectResponse } from "./http_response.js";
import { getAuthorizeUrlString, isJiraConnectedByCode } from "./jira_oauth.js";

const FLOW_COOKIE_STRING = "tbc_jira_flow";
const CALLBACK_PATH_STRING = "/api/jira/callback";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, env, userRow), userRow being the signed-in user or null.
export const JIRA_ROUTE_HANDLER_DICT = {
  "GET /api/jira/connect": getConnectResponse,
  [`GET ${CALLBACK_PATH_STRING}`]: getCallbackResponse,
  "GET /api/jira": getJiraResponse,
  "DELETE /api/jira": deleteJiraResponse,
};

async function getConnectResponse(request, env, userRow) {
  if (!isJiraOn(env)) return getJsonResponse({ errorString: "Not found." }, 404);
  if (!userRow) return getRedirectResponse("/account");
  const stateString = getNewSessionTokenString();
  return getRedirectResponse(getAuthorizeUrlString(env.ATLASSIAN_CLIENT_ID, `${env.SITE_ORIGIN}${CALLBACK_PATH_STRING}`, stateString),
    `${FLOW_COOKIE_STRING}=${stateString}; Path=${CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}

async function getCallbackResponse(request, env, userRow) {
  const searchParams = new URL(request.url).searchParams;
  const stateString = getCookieString(request, FLOW_COOKIE_STRING);
  const clearFlowCookieString = `${FLOW_COOKIE_STRING}=; Path=${CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  if (!isJiraOn(env)) return getRedirectResponse("/account?error=jira_off", clearFlowCookieString);
  if (!userRow || !stateString || searchParams.get("state") !== stateString || !searchParams.get("code")) return getRedirectResponse("/account?error=jira", clearFlowCookieString);
  const isConnected = await isJiraConnectedByCode(env, userRow.id, searchParams.get("code"), `${env.SITE_ORIGIN}${CALLBACK_PATH_STRING}`).catch(() => false);
  return getRedirectResponse(isConnected ? "/account?jira=connected" : "/account?error=jira", clearFlowCookieString);
}

async function getJiraResponse(request, env, userRow) {
  if (!isJiraOn(env)) return getJsonResponse({ errorString: "Not found." }, 404);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  const connectionRow = await env.DB.prepare("SELECT site_list_json FROM jira_connection WHERE user_id = ?").bind(userRow.id).first();
  return getJsonResponse({ isConnected: Boolean(connectionRow), siteNameList: connectionRow ? JSON.parse(connectionRow.site_list_json).map((siteDict) => siteDict.name) : [] });
}

async function deleteJiraResponse(request, env, userRow) {
  if (!isJiraOn(env)) return getJsonResponse({ errorString: "Not found." }, 404);
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await env.DB.prepare("DELETE FROM jira_connection WHERE user_id = ?").bind(userRow.id).run();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

function isJiraOn(env) {
  return Boolean(env.ATLASSIAN_CLIENT_ID && env.ATLASSIAN_CLIENT_SECRET);
}
