// Our own machines sign in to the MCP server with a short-lived token from Auth0 (OAuth client credentials); theboringcode-mcp's src/sign_in/machine_token.js checks it.
// The secret is AUTH0_CLIENT_SECRET, a GitHub secret. The plan gives 1,000 tokens a month, so ask for one per run, not per call.
const TOKEN_URL_STRING = "https://dev-3mmlwofopc0fllh4.us.auth0.com/oauth/token";
const CLIENT_ID_STRING = "E4FzURUKar3LECEcONgWLWOKTcnVZBPW";

/**
 * Gets a token for one MCP server.
 *
 * @param {string} mcpUrlString the server's address, e.g. https://mcp-staging.theboringcode.dev/mcp
 * @returns {Promise<string|null>} the token, or null when this machine has no secret
 * @throws {Error} if Auth0 refuses
 */
export async function getMachineTokenString(mcpUrlString) {
  const clientSecretString = process.env.AUTH0_CLIENT_SECRET;
  if (!clientSecretString) return null;
  const tokenResponse = await fetch(TOKEN_URL_STRING, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials", client_id: CLIENT_ID_STRING, client_secret: clientSecretString, audience: mcpUrlString }) });
  if (!tokenResponse.ok) throw new Error(`Auth0 gave no token for ${mcpUrlString}: ${tokenResponse.status}`);
  return (await tokenResponse.json()).access_token;
}
