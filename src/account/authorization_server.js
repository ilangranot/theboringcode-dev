// The OAuth authorization server for MCP clients (MCP authorization 2026-07-28): signs a user in on /authorize and issues tokens for /mcp/account.
// It knows two resources: /mcp/account on this site, which agents connected first, and /mcp/account on MCP_ORIGIN.
import { OAuthAuthorizationServer } from "@cloudflare/workers-oauth-provider";

const ACCOUNT_MCP_PATH_STRING = "/mcp/account";
const authorizationServerDict = {};

/**
 * Gets the authorization server of this environment, made once per Worker instance.
 *
 * @param {object} env Worker env with SITE_ORIGIN and MCP_ORIGIN
 * @returns {OAuthAuthorizationServer} the server: fetch() answers the token, registration and metadata endpoints, validateToken() checks a token
 */
export function getAuthorizationServer(env) {
  return authorizationServerDict[env.SITE_ORIGIN] ??= getNewAuthorizationServer(env);
}

function getNewAuthorizationServer(env) {
  const siteResourceString = `${env.SITE_ORIGIN}${ACCOUNT_MCP_PATH_STRING}`;
  return new OAuthAuthorizationServer({
    issuer: env.SITE_ORIGIN,
    clientRegistrationEndpoint: "/oauth/register",
    clientIdMetadataDocumentEnabled: true,
    scopesSupported: ["mcp"],
    resources: [siteResourceString, `${env.MCP_ORIGIN}${ACCOUNT_MCP_PATH_STRING}`],
    defaultResource: siteResourceString,
    legacyGrantResource: siteResourceString,
  });
}
