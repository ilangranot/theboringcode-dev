// MCP sign-in (OAuth 2.1 + PKCE): an agent connects to /mcp/account, its user signs in and allows it, and it works as that account.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { unstable_startWorker } from "wrangler";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const SITE_URL_STRING = "https://theboringcode.dev";
const REDIRECT_URL_STRING = "http://localhost:33418/callback";
let worker;

before(async () => {
  worker = await unstable_startWorker({
    config: "wrangler.jsonc",
    bindings: { KEY_ENCRYPTION_SECRET: { type: "plain_text", value: randomBytes(32).toString("base64") } },
    dev: { server: { port: 0 }, inspector: false, origin: { hostname: "theboringcode.dev", secure: true } },
  });
  await worker.ready;
});
after(() => worker?.dispose());

test("without a token, /mcp/account answers 401 pointing at its metadata, and the metadata names our sign-in server", async () => {
  const response = await worker.fetch(`${SITE_URL_STRING}/mcp/account`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate"), /resource_metadata="https:\/\/theboringcode\.dev\/\.well-known\/oauth-protected-resource\/mcp\/account"/);
  const resourceDict = await (await worker.fetch(`${SITE_URL_STRING}/.well-known/oauth-protected-resource/mcp/account`)).json();
  assert.deepEqual([resourceDict.resource, resourceDict.authorization_servers], [`${SITE_URL_STRING}/mcp/account`, [SITE_URL_STRING]]);
  const serverDict = await (await worker.fetch(`${SITE_URL_STRING}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual([serverDict.authorization_endpoint, serverDict.code_challenge_methods_supported], [`${SITE_URL_STRING}/authorize`, ["S256"]]);
  assert.deepEqual(serverDict.protected_resources, [`${SITE_URL_STRING}/mcp/account`, "https://mcp.theboringcode.dev/mcp/account"]);
});

test("an agent registers, its user signs in and allows it, and MCP then runs as that account", async () => {
  const { client_id: clientIdString } = await (await worker.fetch(`${SITE_URL_STRING}/oauth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Test agent", redirect_uris: [REDIRECT_URL_STRING], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
  })).json();
  const verifierString = randomBytes(32).toString("base64url");
  const authorizeUrlString = `${SITE_URL_STRING}/authorize?${new URLSearchParams({
    response_type: "code", client_id: clientIdString, redirect_uri: REDIRECT_URL_STRING, scope: "mcp", state: "state-1",
    code_challenge: createHash("sha256").update(verifierString).digest("base64url"), code_challenge_method: "S256", resource: `${SITE_URL_STRING}/mcp/account`,
  })}`;

  const signedOutResponse = await worker.fetch(authorizeUrlString, { redirect: "manual" });
  assert.match(signedOutResponse.headers.get("location"), /\/account\?next=%2Fauthorize%3F/);

  const usernameString = `mcp_${randomBytes(5).toString("hex")}`;
  const signupResponse = await worker.fetch(`${SITE_URL_STRING}/api/signup`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: SITE_URL_STRING, "CF-Connecting-IP": `10.9.${randomBytes(2).join(".")}` },
    body: JSON.stringify({ username: usernameString, password: "correct horse battery staple" }),
  });
  const sessionCookieString = signupResponse.headers.get("set-cookie").split(";")[0];
  const consentResponse = await worker.fetch(authorizeUrlString, { headers: { Cookie: sessionCookieString } });
  const consentHtmlString = await consentResponse.text();
  assert.match(consentHtmlString, new RegExp(`Let <strong>Test agent</strong> use theboringcode\\.dev as <strong>${usernameString}</strong>`));
  assert.match(consentHtmlString, /no Anthropic key saved/);
  const handleString = consentHtmlString.match(/name="handle" value="([^"]+)"/)[1];
  const cookieString = [sessionCookieString, ...consentResponse.headers.getSetCookie().map((setCookieString) => setCookieString.split(";")[0])].join("; ");

  const approveResponse = await worker.fetch(authorizeUrlString, {
    method: "POST", redirect: "manual", headers: { Cookie: cookieString, Origin: SITE_URL_STRING, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ handle: handleString, decision: "approve" }),
  });
  const callbackUrl = new URL(approveResponse.headers.get("location"));
  assert.deepEqual([callbackUrl.origin + callbackUrl.pathname, callbackUrl.searchParams.get("state")], [REDIRECT_URL_STRING, "state-1"]);

  const tokenDict = await (await worker.fetch(`${SITE_URL_STRING}/oauth/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: callbackUrl.searchParams.get("code"), redirect_uri: REDIRECT_URL_STRING, client_id: clientIdString, code_verifier: verifierString }),
  })).json();
  assert.ok(tokenDict.access_token);

  const mcpClient = new Client({ name: "test", version: "1.0.0" });
  await mcpClient.connect(new StreamableHTTPClientTransport(new URL(`${SITE_URL_STRING}/mcp/account`), {
    fetch: (url, init) => worker.fetch(url, { ...init, headers: { ...Object.fromEntries(new Headers(init?.headers)), Authorization: `Bearer ${tokenDict.access_token}` } }),
  }));
  const reviewString = (await mcpClient.callTool({ name: "review_code_changes", arguments: { diff: "" } })).content[0].text;
  assert.match(reviewString, new RegExp(`${usernameString} has no Anthropic key saved`));
  await mcpClient.close();
});
