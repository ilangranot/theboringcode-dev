// /api/github/*: the owner creates the site's GitHub App once (manifest flow); a signed-in user connects, lists and disconnects their GitHub account (a user access token, so organization repos work too).
import { getTokenHashString } from "./account_crypto.js";
import { getCookieString, getJsonResponse, getRedirectResponse } from "./http_response.js";
import { createAppFromManifestCode, getAppDict, getGithubDictByCode, getManifestDict, getRepositoryNameList, getTokenColumnList, getUserAccessTokenString } from "./github_app.js";

const SETUP_COOKIE_STRING = "tbc_github_setup";
const FLOW_COOKIE_STRING = "tbc_github_flow";
const APP_CREATED_PATH_STRING = "/api/github/app-created";
const CALLBACK_PATH_STRING = "/api/github/callback";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, env, userRow), userRow being the signed-in user or null.
export const GITHUB_ROUTE_HANDLER_DICT = {
  "GET /api/github/app-setup": getAppSetupResponse,
  [`GET ${APP_CREATED_PATH_STRING}`]: getAppCreatedResponse,
  "GET /api/github/connect": getConnectResponse,
  [`GET ${CALLBACK_PATH_STRING}`]: getCallbackResponse,
  "GET /api/github": getGithubResponse,
  "DELETE /api/github": deleteGithubResponse,
};

async function getAppSetupResponse(request, env) {
  if (!(await isSetupTokenMatching(new URL(request.url).searchParams.get("token") || "", env.GITHUB_APP_SETUP_TOKEN)) || await getAppDict(env)) return getTextResponse("Not found.", 404);
  const stateString = getRandomString();
  const manifestString = JSON.stringify(getManifestDict(env.SITE_ORIGIN, env.ENVIRONMENT_NAME === "staging")).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return getHtmlResponse(`<form id="f" method="post" action="https://github.com/settings/apps/new?state=${stateString}"><input type="hidden" name="manifest" value="${manifestString}"></form><script>document.getElementById("f").submit()</script>`,
    `${SETUP_COOKIE_STRING}=${stateString}; Path=${APP_CREATED_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}

async function getAppCreatedResponse(request, env) {
  const searchParams = new URL(request.url).searchParams;
  const stateString = getCookieString(request, SETUP_COOKIE_STRING);
  if (await getAppDict(env) || !stateString || searchParams.get("state") !== stateString || !searchParams.get("code")) return getTextResponse("Not found.", 404);
  try {
    return getHtmlResponse(`<p>GitHub App created: ${await createAppFromManifestCode(env, searchParams.get("code"))}</p>`);
  } catch (error) {
    return getTextResponse(error.message, 502);
  }
}

async function getConnectResponse(request, env, userRow) {
  const appDict = await getAppDict(env);
  if (!userRow || !appDict) return getRedirectResponse(userRow ? "/account?error=github_off" : "/account");
  const stateString = getRandomString();
  const authorizeParams = new URLSearchParams({ client_id: appDict.clientIdString, state: stateString, redirect_uri: `${env.SITE_ORIGIN}${CALLBACK_PATH_STRING}` });
  return getRedirectResponse(`https://github.com/login/oauth/authorize?${authorizeParams}`,
    `${FLOW_COOKIE_STRING}=${stateString}; Path=${CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
}

async function getCallbackResponse(request, env, userRow) {
  const appDict = await getAppDict(env);
  const searchParams = new URL(request.url).searchParams;
  const stateString = getCookieString(request, FLOW_COOKIE_STRING);
  const clearFlowCookieString = `${FLOW_COOKIE_STRING}=; Path=${CALLBACK_PATH_STRING}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  if (userRow && !appDict) return getRedirectResponse("/account?error=github_off", clearFlowCookieString);
  if (!userRow || !stateString || searchParams.get("state") !== stateString || !searchParams.get("code")) return getRedirectResponse("/account?error=github", clearFlowCookieString);
  const githubDict = await getGithubDictByCode(env, searchParams.get("code")).catch(() => null);
  if (!githubDict) return getRedirectResponse("/account?error=github", clearFlowCookieString);
  if (!githubDict.installationIdInteger) return getRedirectResponse(`https://github.com/apps/${appDict.slugString}/installations/new`, clearFlowCookieString);
  await env.DB.prepare("INSERT INTO github_connection (user_id, installation_id, github_login, created_at, access_token_ciphertext, refresh_token_ciphertext, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT(user_id) DO UPDATE SET installation_id = excluded.installation_id, github_login = excluded.github_login, created_at = excluded.created_at, "
    + "access_token_ciphertext = excluded.access_token_ciphertext, refresh_token_ciphertext = excluded.refresh_token_ciphertext, expires_at = excluded.expires_at")
    .bind(userRow.id, githubDict.installationIdInteger, githubDict.githubLoginString, new Date().toISOString(), ...(await getTokenColumnList(env, userRow.id, githubDict.tokenDict))).run();
  return getRedirectResponse("/account", clearFlowCookieString);
}

async function getGithubResponse(request, env, userRow) {
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  if (!(await getAppDict(env))) return getJsonResponse({ errorString: "GitHub isn't switched on yet." }, 503);
  let userAccessTokenString;
  try {
    userAccessTokenString = await getUserAccessTokenString(env, userRow.id);
  } catch (error) {
    return getJsonResponse({ errorString: error.message }, 502);
  }
  if (!userAccessTokenString) return getJsonResponse({ isConnected: false, githubLoginString: null, repositoryNameList: [] });
  const connectionRow = await env.DB.prepare("SELECT github_login FROM github_connection WHERE user_id = ?").bind(userRow.id).first();
  const repositoryNameList = await getRepositoryNameList(env, userAccessTokenString).catch(() => []);
  return getJsonResponse({ isConnected: true, githubLoginString: connectionRow.github_login, repositoryNameList });
}

async function deleteGithubResponse(request, env, userRow) {
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  await env.DB.prepare("DELETE FROM github_connection WHERE user_id = ?").bind(userRow.id).run();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

async function isSetupTokenMatching(tokenString, expectedTokenString) {
  const [candidateHashString, expectedHashString] = await Promise.all([tokenString, expectedTokenString || crypto.randomUUID()].map(getTokenHashString));
  return Boolean(expectedTokenString) && crypto.subtle.timingSafeEqual(new TextEncoder().encode(candidateHashString), new TextEncoder().encode(expectedHashString));
}

function getRandomString() {
  return crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
}

function getHtmlResponse(bodyString, cookieString) {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">${bodyString}`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...(cookieString && { "Set-Cookie": cookieString }) } });
}

function getTextResponse(textString, statusInteger) {
  return new Response(textString, { status: statusInteger, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
