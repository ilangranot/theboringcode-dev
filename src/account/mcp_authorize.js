// /authorize: an MCP client (Claude Code, Cursor, …) asks to act for a theboringcode.dev account.
// Not signed in → /account, then back here. Signed in → a consent page; Allow issues the client a token for the address it connects to.
import { AuthorizationError, CimdFetchError } from "@cloudflare/workers-oauth-provider";
import { getSignedInUserRow } from "./account_routes.js";
import { getTrialApiKeyString } from "theboringcode-mcp/src/trial/free_trial.js";

const SCOPE_STRING = "mcp";

/**
 * Answers GET and POST /authorize.
 *
 * @param {Request} request the HTTP request
 * @param {object} workerEnvironment Worker env with DB and ASSETS
 * @param {OAuthHelpers} oauthHelpers the authorization server's helpers, which parse and complete the client's request
 * @returns {Promise<Response>} the consent page, a redirect, or an error page
 */
export async function getAuthorizeResponse(request, workerEnvironment, oauthHelpers) {
  try {
    const userRow = await getSignedInUserRow(request, workerEnvironment);
    if (!userRow) {
      const authorizeUrl = new URL(request.url);
      return Response.redirect(`${authorizeUrl.origin}/account?next=${encodeURIComponent(authorizeUrl.pathname + authorizeUrl.search)}`, 302);
    }
    return request.method === "POST" ? await getDecisionResponse(request, oauthHelpers, userRow) : await getConsentPageResponse(request, workerEnvironment, oauthHelpers, userRow);
  } catch (authorizeError) {
    if (authorizeError instanceof AuthorizationError && authorizeError.redirectTo) return Response.redirect(authorizeError.redirectTo, 302);
    if (authorizeError instanceof AuthorizationError || authorizeError instanceof CimdFetchError) {
      const messageString = authorizeError instanceof AuthorizationError ? authorizeError.description : "This app could not be verified.";
      return getHtmlResponse(`<p>${getEscapedString(messageString)}</p><p>Start again from your agent.</p>`, 400);
    }
    throw authorizeError;
  }
}

async function getConsentPageResponse(request, workerEnvironment, oauthHelpers, userRow) {
  const authRequest = await oauthHelpers.parseAuthRequest(request);
  const consentDict = await oauthHelpers.describeConsent(authRequest);
  const startedConsentDict = await oauthHelpers.beginConsent(authRequest);
  const clientNameString = getEscapedString(consentDict.clientName);
  const keyLineString = userRow.anthropic_key_ciphertext
    ? `Reviews and answers will run on your Anthropic key (${getEscapedString(userRow.anthropic_key_hint || "")}), billed to you.`
    : getTrialApiKeyString(workerEnvironment, userRow)
      ? `You have no Anthropic key saved, so it runs on your free trial of our agent, then gets free-fallback answers. <a href="/account">Add a key</a> to keep our agent after that.`
      : `You have no Anthropic key saved, so it gets free-fallback answers. <a href="/account">Add a key</a> first if you want our agent.`;
  const bodyString = `
    <p class="cmd"><span class="p">&gt;</span> connect ${clientNameString}</p>
    <p>Let <strong>${clientNameString}</strong> use theboringcode.dev as <strong>${getEscapedString(userRow.username)}</strong>?</p>
    <p class="hint">${consentDict.clientDomain ? `Published by <strong>${getEscapedString(consentDict.clientDomain)}</strong>.` : "This app registered itself; its name is not verified."}
      Access goes to <strong>${getEscapedString(consentDict.redirectHost)}</strong>.</p>
    ${consentDict.redirectIsLoopback ? "<p><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</p>" : ""}
    <p>${keyLineString}</p>
    <form method="post">
      <input type="hidden" name="handle" value="${getEscapedString(startedConsentDict.handle)}">
      <p><button name="decision" value="approve">allow</button> <button name="decision" value="deny">deny</button></p>
    </form>`;
  const consentPageResponse = getHtmlResponse(bodyString, 200);
  for (const [nameString, valueString] of startedConsentDict.headers) consentPageResponse.headers.append(nameString, valueString);
  return consentPageResponse;
}

async function getDecisionResponse(request, oauthHelpers, userRow) {
  const formData = await request.formData();
  const handleString = String(formData.get("handle"));
  if (formData.get("decision") !== "approve") {
    const deniedConsentDict = await oauthHelpers.denyConsent(request, handleString);
    return new Response(null, { status: 302, headers: deniedConsentDict.headers });
  }
  const approvedConsentDict = await oauthHelpers.approveConsent(request, handleString, { scope: [SCOPE_STRING] });
  const { redirectTo } = await oauthHelpers.completeAuthorization({
    request: approvedConsentDict.request,
    userId: String(userRow.id),
    metadata: {},
    scope: approvedConsentDict.request.scope,
    props: { userIdInteger: userRow.id },
  });
  approvedConsentDict.headers.set("Location", redirectTo);
  return new Response(null, { status: 302, headers: approvedConsentDict.headers });
}

function getHtmlResponse(bodyString, statusInteger) {
  const htmlString = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Connect · The Boring Code Dev</title><link rel="stylesheet" href="/styles.css"></head>
<body><main class="term"><p class="cmd"><span class="p">&gt;</span> <a href="/">cd ~</a></p><section>${bodyString}</section></main></body></html>`;
  return new Response(htmlString, { status: statusInteger, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function getEscapedString(valueString) {
  return String(valueString).replace(/[&<>"']/g, (unsafeCharacterString) => `&#${unsafeCharacterString.charCodeAt(0)};`);
}
