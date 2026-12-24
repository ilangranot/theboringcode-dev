// Canonicalize to https://theboringcode.dev (www -> apex, http -> https),
// serve Markdown to agents that ask for it, SPARQL at /sparql, sign-in for MCP clients at /authorize and /oauth/*, customer accounts and chat at /api/*, everything else from ./public.
// The MCP server and /review are another Worker, github.com/ilangranot/theboringcode-mcp: their old addresses here are passed on to it.
// Google Analytics: gtag.js is injected into every HTML page; .md/.txt fetches
// and .ttl (agents, no JS) are sent server-side via the GA4 Measurement Protocol.
// Our own visits stay out of GA: /?notrack sets the tbc_notrack cookie in that browser; /?track removes it.
// Every session (SPARQL, account, OAuth, agent fetches) gets a row in D1's session_log, never its contents.
// Hourly cron: expired TBC memory is deleted; old decision gaps are unlinked from their user; the number of registered users goes to Analytics Engine for Grafana; so does every HTML page view (hit counter).
import { getSparqlResponse } from "theboringcode-mcp/src/sparql/sparql_endpoint.js";
import { getAccountApiResponse } from "./account/account_routes.js";
import { getAuthorizeResponse } from "./account/mcp_authorize.js";
import { getLoggedResponse } from "theboringcode-mcp/src/session_log/session_log.js";
import { deleteExpiredReceivedPrompts } from "theboringcode-mcp/src/session_log/received_prompt.js";
import { isNotrackRequest } from "theboringcode-mcp/src/tracking/notrack.js";
import { addRegisteredUserCountDataPoint } from "./stats/registered_users.js";
import { deleteExpiredMemory } from "theboringcode-mcp/src/agent/tbc_memory.js";
import { unlinkExpiredDecisionGaps } from "theboringcode-mcp/src/decisions/decision_gap.js";
import { getAuthorizationServer } from "./account/authorization_server.js";
import { getVisitorDict } from "./session_log/visitor.js";

export { AccountService } from "./account/account_service.js";

const APEX = "theboringcode.dev";
const MARKDOWN_TWIN_PATH_DICT = { "/": "/index.md", "/index.html": "/index.md", "/graph": "/graph.md", "/graph.html": "/graph.md", "/claude-md-ignored": "/claude-md-ignored.md", "/claude-md-ignored.html": "/claude-md-ignored.md" };
const TYPES = { ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".ttl": "text/turtle; charset=utf-8" };

const TRACKING_COOKIE_DICT = {
  "?notrack": "tbc_notrack=1; Max-Age=34560000; Path=/; Secure; SameSite=Lax",
  "?track": "tbc_notrack=; Max-Age=0; Path=/; Secure; SameSite=Lax",
};

const AUTHORIZATION_SERVER_PATH_LIST = ["/oauth/token", "/oauth/register", "/.well-known/oauth-authorization-server"];
// Agents connected before mcp.theboringcode.dev existed use these addresses, so they keep working.
const MCP_PATH_LIST = ["/mcp", "/mcp/account", "/review"];
const MCP_METADATA_PATH_STRING = "/.well-known/oauth-protected-resource/mcp/account";

export default {
  async fetch(request, env, ctx) {
    const response = isMcpRequest(request, env) ? await getForwardedMcpResponse(request, env, ctx) : await getLoggedResponse(request, env, ctx, {
      getResponse: () => getRoutedResponse(request, env, ctx),
      getVisitorDict: (response) => getVisitorDict(request, response, env),
    });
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

function isMcpRequest(request, env) {
  const { origin: originString, pathname: pathString } = new URL(request.url);
  return originString === env.SITE_ORIGIN && [...MCP_PATH_LIST, MCP_METADATA_PATH_STRING].includes(pathString);
}

// The MCP Worker answers and logs it, so it isn't logged here too.
async function getForwardedMcpResponse(request, env, ctx) {
  const url = new URL(request.url);
  const response = await env.MCP.fetch(request);
  if (MCP_PATH_LIST.includes(url.pathname) && response.status !== 401) ctx.waitUntil(sendAgentFetchEvent(request, url, env));
  return response;
}

async function getRoutedResponse(request, env, ctx) {
  const url = new URL(request.url);
  const isCustomDomain = url.hostname === APEX || url.hostname === `www.${APEX}`;
  if (isCustomDomain && (url.hostname !== APEX || url.protocol !== "https:")) {
    url.hostname = APEX;
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  if (url.pathname.startsWith("/api/")) return getAccountApiResponse(request, env, ctx.sessionDict);
  if (url.pathname === "/authorize") return getAuthorizeResponse(request, env, getAuthorizationServer(env).getOAuthApi(env));
  if (AUTHORIZATION_SERVER_PATH_LIST.includes(url.pathname)) return getAuthorizationServer(env).fetch(request, env, ctx);
  if (url.pathname === "/chat") return Response.redirect(`${url.origin}/account#chat`, 301);
  if (url.pathname === "/ontology") return Response.redirect(`${url.origin}/ontology/ontology.ttl`, 303);
  if (url.pathname === "/sparql") {
    ctx.waitUntil(sendAgentFetchEvent(request, url, env));
    return getSparqlResponse(request, env);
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
