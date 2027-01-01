// Canonicalize to https://theboringcode.dev (www -> apex, http -> https),
// serve Markdown to agents that ask for it, the Torah's pages rendered from its graph, SPARQL at /sparql, sign-in for MCP clients at /authorize and /oauth/*, customer accounts and chat at /api/*, the admins' control panel of our open source contributions at /cp (src/contributions), everything else from ./public.
// The MCP server and /review are another Worker, github.com/ilangranot/theboringcode-mcp: their old addresses here are passed on to it.
// Analytics: Cloudflare Web Analytics adds its cookieless script to every HTML page (this site only; Grafana has the MCP server).
// Staging and our own visits stay out of it: /?notrack sets the tbc_notrack cookie in that browser and /?track removes it; Cloudflare adds no script to a no-transform page.
// Every session (SPARQL, account, OAuth, agent fetches) gets a row in D1's session_log, never its contents.
// Hourly cron: each repo whose switch in /cp is on gets its next issue (src/contributions/auto_pick.js); new messages on the pull requests we sent get a drafted answer (src/contributions/answer_draft.js); expired TBC memory is deleted; old decision gaps are unlinked from their user; the number of registered users goes to Analytics Engine for Grafana; so does every HTML page view (hit counter).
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
import { addAnswerDrafts } from "./contributions/answer_draft.js";
import { startAutoPickedContributions } from "./contributions/auto_pick.js";
import { getControlPanelPageResponse, isControlPanelPath } from "./contributions/control_panel_page.js";
import { getRunnerResponse, RUNNER_PATH_PREFIX_STRING } from "./contributions/runner_routes.js";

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
const MCP_PATH_LIST = ["/mcp", "/mcp/account", "/review", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource/mcp/account"];

export default {
  async fetch(request, workerEnvironment, executionContext) {
    // The contributions' runner makes hundreds of calls per session, and /cp counts them; no session_log row for each.
    if (new URL(request.url).pathname.startsWith(RUNNER_PATH_PREFIX_STRING)) return getRunnerResponse(request, workerEnvironment, executionContext);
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
    executionContext.waitUntil(startAutoPickedContributions(workerEnvironment).catch((pickError) => console.error("contributions: auto pick:", pickError.message)));
    executionContext.waitUntil(addAnswerDrafts(workerEnvironment).catch((draftError) => console.error("contributions: answers:", draftError.message)));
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
  if (isControlPanelPath(requestUrl.pathname)) return getControlPanelPageResponse(request, workerEnvironment);
  if (requestUrl.pathname === "/authorize") return getAuthorizeResponse(request, workerEnvironment, getAuthorizationServer(workerEnvironment).getOAuthApi(workerEnvironment));
  if (AUTHORIZATION_SERVER_PATH_LIST.includes(requestUrl.pathname)) return getAuthorizationServer(workerEnvironment).fetch(request, workerEnvironment, executionContext);
  if (requestUrl.pathname === "/chat") return Response.redirect(`${requestUrl.origin}/account#chat`, 301);
  if (requestUrl.pathname === "/ontology") return Response.redirect(`${requestUrl.origin}/ontology/ontology.ttl`, 303);
  if (requestUrl.pathname === "/sparql") return getSparqlResponse(request, workerEnvironment);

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
      if (isNotrackRequest(request) || workerEnvironment.ENVIRONMENT_NAME === "staging") htmlPageResponse.headers.append("Cache-Control", "no-transform");
      return htmlPageResponse;
    }
    return assetResponse;
  }
  const agentFileResponse = new Response(assetResponse.body, assetResponse);
  agentFileResponse.headers.set("Content-Type", CONTENT_TYPE_BY_EXTENSION_DICT[fileExtensionString]);
  agentFileResponse.headers.set("Access-Control-Allow-Origin", "*");
  agentFileResponse.headers.set("Vary", "Accept");
  return agentFileResponse;
}
