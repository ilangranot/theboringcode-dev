// Canonicalize to https://theboringcode.dev (www -> apex, http -> https),
// serve Markdown to agents that ask for it, the Torah's pages rendered from its graph, SPARQL at /sparql, sign-in for MCP clients at /authorize and /oauth/*, customer accounts and chat at /api/*, everything else from ./public.
// The MCP server and /review are another Worker, github.com/ilangranot/theboringcode-mcp: their old addresses here are passed on to it.
// Google Analytics: gtag.js is injected into every HTML page; .md/.txt fetches
// and .ttl (agents, no JS) and /sparql are sent server-side via the GA4 Measurement Protocol. MCP and /review calls never go to GA: Grafana has them.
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
import { getTorahPageString } from "./pages/torah_page.js";

export { AccountService } from "./account/account_service.js";

const SITE_DOMAIN_STRING = "theboringcode.dev";
const MARKDOWN_TWIN_PATH_DICT = { "/": "/index.md", "/index.html": "/index.md", "/graph": "/graph.md", "/graph.html": "/graph.md", "/claude-md-ignored": "/claude-md-ignored.md", "/claude-md-ignored.html": "/claude-md-ignored.md" };
const CONTENT_TYPE_BY_EXTENSION_DICT = { ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".ttl": "text/turtle; charset=utf-8" };

const TRACKING_COOKIE_DICT = {
  "?notrack": "tbc_notrack=1; Max-Age=34560000; Path=/; Secure; SameSite=Lax",
  "?track": "tbc_notrack=; Max-Age=0; Path=/; Secure; SameSite=Lax",
};

const AUTHORIZATION_SERVER_PATH_LIST = ["/oauth/token", "/oauth/register", "/.well-known/oauth-authorization-server"];
// Agents connected before mcp.theboringcode.dev existed use these addresses, so they keep working.
const MCP_PATH_LIST = ["/mcp", "/mcp/account", "/review", "/.well-known/oauth-protected-resource/mcp/account"];

export default {
  async fetch(request, workerEnvironment, executionContext) {
    // The MCP Worker answers and logs its own requests, so they aren't logged here too.
    const resultResponse = isMcpRequest(request, workerEnvironment) ? await workerEnvironment.MCP.fetch(request) : await getLoggedResponse(request, workerEnvironment, executionContext, {
      getResponse: () => getRoutedResponse(request, workerEnvironment, executionContext),
      getVisitorDict: (routedResponse) => getVisitorDict(request, routedResponse, workerEnvironment),
    });
    const trackingCookieString = TRACKING_COOKIE_DICT[new URL(request.url).search];
    if (workerEnvironment.ENVIRONMENT_NAME !== "staging" && !trackingCookieString) return resultResponse;
    const changedResponse = new Response(resultResponse.body, resultResponse);
    if (trackingCookieString) changedResponse.headers.append("Set-Cookie", trackingCookieString);
    if (workerEnvironment.ENVIRONMENT_NAME === "staging") changedResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
    return changedResponse;
  },
  async scheduled(scheduledController, workerEnvironment, executionContext) {
    executionContext.waitUntil(addRegisteredUserCountDataPoint(workerEnvironment));
    executionContext.waitUntil(deleteExpiredMemory(workerEnvironment).catch(() => {}));
    executionContext.waitUntil(deleteExpiredReceivedPrompts(workerEnvironment).catch(() => {}));
    executionContext.waitUntil(unlinkExpiredDecisionGaps(workerEnvironment).catch(() => {}));
  },
};

function isMcpRequest(request, workerEnvironment) {
  const { origin: originString, pathname: pathString } = new URL(request.url);
  return originString === workerEnvironment.SITE_ORIGIN && MCP_PATH_LIST.includes(pathString);
}

async function getRoutedResponse(request, workerEnvironment, executionContext) {
  const requestUrl = new URL(request.url);
  const isCustomDomain = requestUrl.hostname === SITE_DOMAIN_STRING || requestUrl.hostname === `www.${SITE_DOMAIN_STRING}`;
  if (isCustomDomain && (requestUrl.hostname !== SITE_DOMAIN_STRING || requestUrl.protocol !== "https:")) {
    requestUrl.hostname = SITE_DOMAIN_STRING;
    requestUrl.protocol = "https:";
    return Response.redirect(requestUrl.toString(), 301);
  }
  if (requestUrl.pathname.startsWith("/api/")) return getAccountApiResponse(request, workerEnvironment, executionContext.sessionDict);
  if (requestUrl.pathname === "/authorize") return getAuthorizeResponse(request, workerEnvironment, getAuthorizationServer(workerEnvironment).getOAuthApi(workerEnvironment));
  if (AUTHORIZATION_SERVER_PATH_LIST.includes(requestUrl.pathname)) return getAuthorizationServer(workerEnvironment).fetch(request, workerEnvironment, executionContext);
  if (requestUrl.pathname === "/chat") return Response.redirect(`${requestUrl.origin}/account#chat`, 301);
  if (requestUrl.pathname === "/ontology") return Response.redirect(`${requestUrl.origin}/ontology/ontology.ttl`, 303);
  if (requestUrl.pathname === "/sparql") {
    executionContext.waitUntil(sendAgentFetchEvent(request, requestUrl, workerEnvironment));
    return getSparqlResponse(request, workerEnvironment);
  }

  // Content negotiation: agents sending `Accept: text/markdown` get the .md twin.
  const acceptHeaderString = request.headers.get("accept") || "";
  const isMarkdownWanted = acceptHeaderString.includes("text/markdown") && !acceptHeaderString.includes("text/html");
  const markdownTwinPathString = MARKDOWN_TWIN_PATH_DICT[requestUrl.pathname] || "/index.md";
  if (isMarkdownWanted && MARKDOWN_TWIN_PATH_DICT[requestUrl.pathname]) {
    requestUrl.pathname = markdownTwinPathString;
  }

  const torahPageString = await getTorahPageString(requestUrl.pathname, workerEnvironment);
  const assetResponse = torahPageString ? new Response(torahPageString) : await workerEnvironment.ASSETS.fetch(new Request(requestUrl, request));
  const fileExtensionString = requestUrl.pathname.match(/\.(md|txt|ttl)$/)?.[0];
  if (!fileExtensionString || !assetResponse.ok) {
    if (assetResponse.headers.get("content-type")?.startsWith("text/html")) {
      const htmlPageResponse = new Response(assetResponse.body, assetResponse);
      htmlPageResponse.headers.append("Link", `<${markdownTwinPathString}>; rel="alternate"; type="text/markdown"`);
      htmlPageResponse.headers.append("Link", '</llms.txt>; rel="describedby"; type="text/plain"');
      htmlPageResponse.headers.set("Vary", "Accept");
      return getHtmlResponseWithGoogleTag(request, htmlPageResponse, workerEnvironment);
    }
    return assetResponse;
  }
  const agentFileResponse = new Response(assetResponse.body, assetResponse);
  agentFileResponse.headers.set("Content-Type", CONTENT_TYPE_BY_EXTENSION_DICT[fileExtensionString]);
  agentFileResponse.headers.set("Access-Control-Allow-Origin", "*");
  agentFileResponse.headers.set("Vary", "Accept");
  executionContext.waitUntil(sendAgentFetchEvent(request, requestUrl, workerEnvironment));
  return agentFileResponse;
}

/**
 * Injects the GA4 gtag.js snippet into the page's <head>.
 * @param {Request} request the incoming request
 * @param {Response} htmlResponse the HTML page response
 * @param {object} workerEnvironment Worker env with GA_MEASUREMENT_ID
 * @returns {Response} the page with the Google tag, or unchanged if no measurement id is set or the visitor opted out
 */
function getHtmlResponseWithGoogleTag(request, htmlResponse, workerEnvironment) {
  if (!workerEnvironment.GA_MEASUREMENT_ID || isNotrackRequest(request)) return htmlResponse;
  const googleTagHtmlString = `<script async src="https://www.googletagmanager.com/gtag/js?id=${workerEnvironment.GA_MEASUREMENT_ID}"></script>`
    + `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${workerEnvironment.GA_MEASUREMENT_ID}');</script>`;
  return new HTMLRewriter().on("head", { element: (headElement) => headElement.append(googleTagHtmlString, { html: true }) }).transform(htmlResponse);
}

/**
 * Sends an `agent_fetch` event to GA4 for a Markdown/text fetch (agents don't run gtag.js).
 * One GA user per user agent, so each agent/crawler counts once.
 * @param {Request} request the incoming request
 * @param {URL} fetchedUrl the resolved asset url
 * @param {object} workerEnvironment Worker env with GA_MEASUREMENT_ID and GA_API_SECRET
 * @returns {Promise<void>}
 */
async function sendAgentFetchEvent(request, fetchedUrl, workerEnvironment) {
  if (!workerEnvironment.GA_MEASUREMENT_ID || !workerEnvironment.GA_API_SECRET || isNotrackRequest(request)) return;
  const userAgentString = request.headers.get("user-agent") || "unknown";
  const userAgentHashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(userAgentString));
  const userAgentHashView = new DataView(userAgentHashBuffer);
  const clientIdString = `${userAgentHashView.getUint32(0)}.${userAgentHashView.getUint32(4)}`;
  const eventBodyString = JSON.stringify({
    client_id: clientIdString,
    user_location: { country_id: request.cf?.country, region_id: request.cf?.regionCode && `${request.cf.country}-${request.cf.regionCode}` },
    events: [{ name: "agent_fetch", params: {
      page_location: fetchedUrl.toString().slice(0, 100),
      user_agent: userAgentString.slice(0, 100),
      accept: (request.headers.get("accept") || "").slice(0, 100),
      engagement_time_msec: 1,
    } }],
  });
  await fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${workerEnvironment.GA_MEASUREMENT_ID}&api_secret=${workerEnvironment.GA_API_SECRET}`, { method: "POST", body: eventBodyString });
}
