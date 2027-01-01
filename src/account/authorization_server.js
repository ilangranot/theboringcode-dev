// The OAuth authorization server for MCP clients (MCP authorization 2026-07-28): signs a user in on /authorize and issues tokens for /mcp and /mcp/account.
// It knows both addresses on this site, which agents connected first, and on MCP_ORIGIN. A token works only on the address it was issued for.
import { OAuthAuthorizationServer } from "@cloudflare/workers-oauth-provider";

const CONNECT_MCP_PATH_STRING = "/mcp";
const ACCOUNT_MCP_PATH_STRING = "/mcp/account";
const authorizationServerDict = {};

/**
 * Gets the authorization server of this environment, made once per Worker instance.
 *
 * @param {object} workerEnvironment Worker env with SITE_ORIGIN and MCP_ORIGIN
 * @returns {OAuthAuthorizationServer} the server: fetch() answers the token, registration and metadata endpoints, validateToken() checks a token
 */
export function getAuthorizationServer(workerEnvironment) {
  return authorizationServerDict[workerEnvironment.SITE_ORIGIN] ??= getNewAuthorizationServer(workerEnvironment);
}

function getNewAuthorizationServer(workerEnvironment) {
  const { SITE_ORIGIN: siteOriginString, MCP_ORIGIN: mcpOriginString } = workerEnvironment;
  const siteResourceString = `${siteOriginString}${ACCOUNT_MCP_PATH_STRING}`;
  return new OAuthAuthorizationServer({
    issuer: siteOriginString,
    clientRegistrationEndpoint: "/oauth/register",
    clientIdMetadataDocumentEnabled: true,
    scopesSupported: ["mcp"],
    resources: [siteResourceString, `${mcpOriginString}${ACCOUNT_MCP_PATH_STRING}`, `${siteOriginString}${CONNECT_MCP_PATH_STRING}`, `${mcpOriginString}${CONNECT_MCP_PATH_STRING}`],
    defaultResource: siteResourceString,
    legacyGrantResource: siteResourceString,
  });
}
