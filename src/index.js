// Canonicalize to https://theboringcode.dev (www -> apex, http -> https),
// serve Markdown to agents that ask for it, SPARQL at /sparql, an MCP server at /mcp (anonymous) and /mcp/account (OAuth: the user's own key),
// a code review at /review (POST a diff; the code isn't stored), customer accounts and chat at /api/*, everything else from ./public.
// Google Analytics: gtag.js is injected into every HTML page; .md/.txt fetches
// and .ttl (agents, no JS) are sent server-side via the GA4 Measurement Protocol.
// Our own visits stay out of GA: /?notrack sets the tbc_notrack cookie in that browser; /?track removes it.
// Every session (MCP, review, SPARQL, account, OAuth, agent fetches) gets a row in D1's session_log, never its contents.
// Hourly cron: expired TBC memory is deleted; old decision gaps are unlinked from their user; the number of registered users goes to Analytics Engine for Grafana; so does every HTML page view (hit counter).
import { getSparqlResponse } from "./sparql/sparql_endpoint.js";
import { getMcpResponse } from "./agent/mcp_server.js";
import { getReviewResponse } from "./agent/review_endpoint.js";
import { getAccountApiResponse, getAccountDictByUserId } from "./account/account_routes.js";
import { getAuthorizeResponse } from "./account/mcp_authorize.js";
import { getLoggedResponse } from "./session_log/session_log.js";
import { deleteExpiredReceivedPrompts } from "./session_log/received_prompt.js";
import { isNotrackRequest } from "./tracking/notrack.js";
import { addRegisteredUserCountDataPoint } from "./stats/registered_users.js";
import { deleteExpiredMemory } from "./agent/tbc_memory.js";
import { unlinkExpiredDecisionGaps } from "./decisions/decision_gap.js";
import { getAuthorizationServer } from "./account/authorization_server.js";
import { OAuthResourceServer } from "@cloudflare/workers-oauth-provider";

export { AccountService } from "./account/account_service.js";

const APEX = "theboringcode.dev";
const MARKDOWN_TWIN_PATH_DICT = { "/": "/index.md", "/index.html": "/index.md", "/graph": "/graph.md", "/graph.html": "/graph.md", "/claude-md-ignored": "/claude-md-ignored.md", "/claude-md-ignored.html": "/claude-md-ignored.md" };
const TYPES = { ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".ttl": "text/turtle; charset=utf-8" };

const TRACKING_COOKIE_DICT = {
  "?notrack": "tbc_notrack=1; Max-Age=34560000; Path=/; Secure; SameSite=Lax",
  "?track": "tbc_notrack=; Max-Age=0; Path=/; Secure; SameSite=Lax",
};

const AUTHORIZATION_SERVER_PATH_LIST = ["/oauth/token", "/oauth/register", "/.well-known/oauth-authorization-server"];
const ACCOUNT_MCP_PATH_REGEX = /^(\/\.well-known\/oauth-protected-resource)?\/mcp\/account$/;
const accountMcpServerDict = {};

export default {
  async fetch(request, env, ctx) {
    const response = await getLoggedResponse(request, env, ctx, () => getRoutedResponse(request, env, ctx));
    const trackingCookieString = TRACKING_COOKIE_DICT[new URL(request.url).search];
    if (env.ENVIRONMENT_NAME !== "staging" && !trackingCookieString) return response;
    const changedResponse = new Response(response.body, response);
    if (trackingCookieString) changedResponse.headers.append("Set-Cookie", trackingCookieString);
    if (env.ENVIRONMENT_NAME === "staging") changedResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
    return changedResponse;
  },
  async scheduled(scheduledController, env, ctx) {
    ctx.waitUntil(addRegisteredUserCountDataPoint(env));
    ctx.waitUntil(deleteExpiredMemory(env).catch(() => {}));
    ctx.waitUntil(deleteExpiredReceivedPrompts(env).catch(() => {}));
    ctx.waitUntil(unlinkExpiredDecisionGaps(env).catch(() => {}));
  },
};

// /mcp/account, for signed-in agents: checks the token, then answers as that account.
function getAccountMcpServer(env) {
  return accountMcpServerDict[env.SITE_ORIGIN] ??= new OAuthResourceServer({
    resourceMetadata: { resource: `${env.SITE_ORIGIN}/mcp/account`, authorization_servers: [env.SITE_ORIGIN] },
    requiredScopes: ["mcp"],
    validateToken: getTokenValidator,
    handler: { fetch: getAccountMcpResponse },
  });
}

function getTokenValidator(env) {
  return (resourceString, tokenString) => getAuthorizationServer(env).validateToken(resourceString, tokenString, env);
}

async function getAccountMcpResponse(request, env, ctx) {
  const accountDict = await getAccountDictByUserId(env, ctx.props.userIdInteger);
  if (!accountDict) return new Response("This account was deleted. Connect again.", { status: 401 });
  ctx.waitUntil(sendAgentFetchEvent(request, new URL(request.url), env));
  return getMcpResponse(request, env, accountDict, ctx.sessionDict);
}

async function getRoutedResponse(request, env, ctx) {
  const url = new URL(request.url);
  const isCustomDomain = url.hostname === APEX || url.hostname === `www.${APEX}`;
  if (isCustomDomain && (url.hostname !== APEX || url.protocol !== "https:")) {
    url.hostname = APEX;
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  const agentEndpointDict = {
    "/sparql": () => getSparqlResponse(request, env),
    "/mcp": () => getMcpResponse(request, env, null, ctx.sessionDict),
    "/review": () => getReviewResponse(request, env, ctx.sessionDict),
  };
  if (url.pathname.startsWith("/api/")) return getAccountApiResponse(request, env, ctx.sessionDict);
  if (url.pathname === "/authorize") return getAuthorizeResponse(request, env, getAuthorizationServer(env).getOAuthApi(env));
  if (AUTHORIZATION_SERVER_PATH_LIST.includes(url.pathname)) return getAuthorizationServer(env).fetch(request, env, ctx);
  if (ACCOUNT_MCP_PATH_REGEX.test(url.pathname)) return getAccountMcpServer(env).fetch(request, env, ctx);
  if (url.pathname === "/chat") return Response.redirect(`${url.origin}/account#chat`, 301);
  if (url.pathname === "/ontology") return Response.redirect(`${url.origin}/ontology/ontology.ttl`, 303);
  if (agentEndpointDict[url.pathname]) {
    ctx.waitUntil(sendAgentFetchEvent(request, url, env));
    return agentEndpointDict[url.pathname]();
  }

  // Content negotiation: agents sending `Accept: text/markdown` get the .md twin.
  const accept = request.headers.get("accept") || "";
  const wantsMarkdown = accept.includes("text/markdown") && !accept.includes("text/html");
  const markdownTwinPathString = MARKDOWN_TWIN_PATH_DICT[url.pathname] || "/index.md";
  if (wantsMarkdown && MARKDOWN_TWIN_PATH_DICT[url.pathname]) {
    url.pathname = markdownTwinPathString;
  }

  const res = await env.ASSETS.fetch(new Request(url, request));
  const ext = url.pathname.match(/\.(md|txt|ttl)$/)?.[0];
  if (!ext || !res.ok) {
    if (res.headers.get("content-type")?.startsWith("text/html")) {
      const out = new Response(res.body, res);
      out.headers.append("Link", `<${markdownTwinPathString}>; rel="alternate"; type="text/markdown"`);
      out.headers.append("Link", '</llms.txt>; rel="describedby"; type="text/plain"');
      out.headers.set("Vary", "Accept");
      return getHtmlResponseWithGoogleTag(request, out, env);
    }
    return res;
  }
  const out = new Response(res.body, res);
  out.headers.set("Content-Type", TYPES[ext]);
  out.headers.set("Access-Control-Allow-Origin", "*");
  out.headers.set("Vary", "Accept");
  ctx.waitUntil(sendAgentFetchEvent(request, url, env));
  return out;
}

/**
 * Injects the GA4 gtag.js snippet into the page's <head>.
 * @param {Request} request the incoming request
 * @param {Response} htmlResponse the HTML page response
 * @param {object} env Worker env with GA_MEASUREMENT_ID
 * @returns {Response} the page with the Google tag, or unchanged if no measurement id is set or the visitor opted out
 */
function getHtmlResponseWithGoogleTag(request, htmlResponse, env) {
  if (!env.GA_MEASUREMENT_ID || isNotrackRequest(request)) return htmlResponse;
  const googleTagHtmlString = `<script async src="https://www.googletagmanager.com/gtag/js?id=${env.GA_MEASUREMENT_ID}"></script>`
    + `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${env.GA_MEASUREMENT_ID}');</script>`;
  return new HTMLRewriter().on("head", { element: (headElement) => headElement.append(googleTagHtmlString, { html: true }) }).transform(htmlResponse);
}

/**
 * Sends an `agent_fetch` event to GA4 for a Markdown/text fetch (agents don't run gtag.js).
 * One GA user per user agent, so each agent/crawler counts once.
 * @param {Request} request the incoming request
 * @param {URL} url the resolved asset url
 * @param {object} env Worker env with GA_MEASUREMENT_ID and GA_API_SECRET
 * @returns {Promise<void>}
 */
async function sendAgentFetchEvent(request, url, env) {
  if (!env.GA_MEASUREMENT_ID || !env.GA_API_SECRET || isNotrackRequest(request)) return;
  const userAgentString = request.headers.get("user-agent") || "unknown";
  const userAgentHashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(userAgentString));
  const userAgentHashView = new DataView(userAgentHashBuffer);
  const clientIdString = `${userAgentHashView.getUint32(0)}.${userAgentHashView.getUint32(4)}`;
  const eventBodyString = JSON.stringify({
    client_id: clientIdString,
    user_location: { country_id: request.cf?.country, region_id: request.cf?.regionCode && `${request.cf.country}-${request.cf.regionCode}` },
    events: [{ name: "agent_fetch", params: {
      page_location: url.toString().slice(0, 100),
      user_agent: userAgentString.slice(0, 100),
      accept: (request.headers.get("accept") || "").slice(0, 100),
      engagement_time_msec: 1,
    } }],
  });
  await fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${env.GA_MEASUREMENT_ID}&api_secret=${env.GA_API_SECRET}`, { method: "POST", body: eventBodyString });
}
