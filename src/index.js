// Canonicalize to https://theboringcode.dev (www -> apex, http -> https),
// serve Markdown to agents that ask for it, SPARQL at /sparql, an MCP server at /mcp,
// a code review at /review (POST a diff; nothing stored), customer accounts and chat at /api/*, everything else from ./public.
// Google Analytics: gtag.js is injected into every HTML page; .md/.txt fetches
// and .ttl (agents, no JS) are sent server-side via the GA4 Measurement Protocol.
import { getSparqlResponse } from "./sparql/sparql_endpoint.js";
import { getMcpResponse } from "./agent/mcp_server.js";
import { getReviewResponse } from "./agent/review_endpoint.js";
import { getAccountApiResponse } from "./account/account_routes.js";

const APEX = "theboringcode.dev";
const MARKDOWN_TWIN_PATH_DICT = { "/": "/index.md", "/index.html": "/index.md", "/graph": "/graph.md", "/graph.html": "/graph.md" };
const TYPES = { ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".ttl": "text/turtle; charset=utf-8" };

export default {
  async fetch(request, env, ctx) {
    const response = await getRoutedResponse(request, env, ctx);
    if (env.ENVIRONMENT_NAME !== "staging") return response;
    const stagingResponse = new Response(response.body, response);
    stagingResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
    return stagingResponse;
  },
};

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
    "/mcp": () => getMcpResponse(request, env),
    "/review": () => getReviewResponse(request),
  };
  if (url.pathname.startsWith("/api/")) return getAccountApiResponse(request, env);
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
      return getHtmlResponseWithGoogleTag(out, env);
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
 * @param {Response} htmlResponse the HTML page response
 * @param {object} env Worker env with GA_MEASUREMENT_ID
 * @returns {Response} the page with the Google tag, or unchanged if no measurement id is set
 */
function getHtmlResponseWithGoogleTag(htmlResponse, env) {
  if (!env.GA_MEASUREMENT_ID) return htmlResponse;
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
  if (!env.GA_MEASUREMENT_ID || !env.GA_API_SECRET) return;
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
