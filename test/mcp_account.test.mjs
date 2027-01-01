// MCP sign-in (OAuth 2.1 + PKCE): an agent connects, its user signs in and allows it, and it works as that account.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { getStartedWorkerPair } from "./worker_pair.mjs";

const SITE_URL_STRING = "https://theboringcode.dev";
const REDIRECT_URL_STRING = "http://localhost:33418/callback";
let workerPair;
let siteWorker;

before(async () => {
  workerPair = await getStartedWorkerPair({ KEY_ENCRYPTION_SECRET: { type: "plain_text", value: randomBytes(32).toString("base64") } });
  siteWorker = workerPair.siteWorker;
});
after(() => workerPair?.dispose());

test("the old MCP addresses reach the MCP Worker with their URL, method and body, and nothing else does", async () => {
  for (const pathString of ["/mcp", "/mcp/account", "/review", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource/mcp/account"]) {
    const forwardedDict = await (await siteWorker.fetch(`${SITE_URL_STRING}${pathString}`, { method: "POST", body: "the body" })).json();
    assert.deepEqual(forwardedDict, { urlString: `${SITE_URL_STRING}${pathString}`, methodString: "POST", bodyString: "the body", usernameString: null });
  }
  assert.match((await (await siteWorker.fetch(`${SITE_URL_STRING}/mcp/.well-known/glama.json`)).json()).claim, /^glama_claim_/);
});

test("the sign-in server names its endpoints and the addresses of the MCP server on both hosts", async () => {
  const serverDict = await (await siteWorker.fetch(`${SITE_URL_STRING}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual([serverDict.authorization_endpoint, serverDict.code_challenge_methods_supported], [`${SITE_URL_STRING}/authorize`, ["S256"]]);
  assert.deepEqual(serverDict.protected_resources, [`${SITE_URL_STRING}/mcp/account`, "https://mcp.theboringcode.dev/mcp/account", `${SITE_URL_STRING}/mcp`, "https://mcp.theboringcode.dev/mcp"]);
});

for (const pathString of ["/mcp", "/mcp/account"]) test(`an agent connects to ${pathString}, its user signs in and allows it, and the MCP Worker then sees that account there`, async () => {
  const { client_id: clientIdString } = await (await siteWorker.fetch(`${SITE_URL_STRING}/oauth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Test agent", redirect_uris: [REDIRECT_URL_STRING], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
  })).json();
  const verifierString = randomBytes(32).toString("base64url");
  const authorizeUrlString = `${SITE_URL_STRING}/authorize?${new URLSearchParams({
    response_type: "code", client_id: clientIdString, redirect_uri: REDIRECT_URL_STRING, scope: "mcp", state: "state-1",
    code_challenge: createHash("sha256").update(verifierString).digest("base64url"), code_challenge_method: "S256", resource: `${SITE_URL_STRING}${pathString}`,
  })}`;

  const signedOutResponse = await siteWorker.fetch(authorizeUrlString, { redirect: "manual" });
  assert.match(signedOutResponse.headers.get("location"), /\/account\?next=%2Fauthorize%3F/);

  const usernameString = `mcp_${randomBytes(5).toString("hex")}`;
  const signupResponse = await siteWorker.fetch(`${SITE_URL_STRING}/api/signup`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: SITE_URL_STRING, "CF-Connecting-IP": `10.9.${randomBytes(2).join(".")}` },
    body: JSON.stringify({ username: usernameString, password: "correct horse battery staple" }),
  });
  const sessionCookieString = signupResponse.headers.get("set-cookie").split(";")[0];
  const consentResponse = await siteWorker.fetch(authorizeUrlString, { headers: { Cookie: sessionCookieString } });
  const consentHtmlString = await consentResponse.text();
  assert.match(consentHtmlString, new RegExp(`Let <strong>Test agent</strong> use theboringcode\\.dev as <strong>${usernameString}</strong>`));
  assert.match(consentHtmlString, /no Anthropic key saved/);
  const handleString = consentHtmlString.match(/name="handle" value="([^"]+)"/)[1];
  const cookieString = [sessionCookieString, ...consentResponse.headers.getSetCookie().map((setCookieString) => setCookieString.split(";")[0])].join("; ");

  const approveResponse = await siteWorker.fetch(authorizeUrlString, {
    method: "POST", redirect: "manual", headers: { Cookie: cookieString, Origin: SITE_URL_STRING, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ handle: handleString, decision: "approve" }),
  });
  const callbackUrl = new URL(approveResponse.headers.get("location"));
  assert.deepEqual([callbackUrl.origin + callbackUrl.pathname, callbackUrl.searchParams.get("state")], [REDIRECT_URL_STRING, "state-1"]);

  const tokenDict = await (await siteWorker.fetch(`${SITE_URL_STRING}/oauth/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: callbackUrl.searchParams.get("code"), redirect_uri: REDIRECT_URL_STRING, client_id: clientIdString, code_verifier: verifierString, resource: `${SITE_URL_STRING}${pathString}` }),
  })).json();
  assert.ok(tokenDict.access_token);

  const mcpResponse = await siteWorker.fetch(`${SITE_URL_STRING}${pathString}`, { method: "POST", headers: { Authorization: `Bearer ${tokenDict.access_token}` }, body: "{}" });
  assert.equal((await mcpResponse.json()).usernameString, usernameString);
});
