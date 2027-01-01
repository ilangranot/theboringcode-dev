// A machine without the secret stays anonymous; with it, Auth0 is asked for a token for exactly the server that will get it.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { getMachineTokenString } from "../scripts/shared/machine_token.mjs";

const MCP_URL_STRING = "https://mcp-staging.theboringcode.dev/mcp";

test("no secret, no call; with one, the token is for the server asked for, and a refusal never shows the secret", async (testContext) => {
  const fetchMock = mock.method(globalThis, "fetch", async () => Response.json({ access_token: "test-token" }));
  testContext.after(() => { fetchMock.mock.restore(); delete process.env.AUTH0_CLIENT_SECRET; });
  delete process.env.AUTH0_CLIENT_SECRET;
  assert.equal(await getMachineTokenString(MCP_URL_STRING), null);
  assert.equal(fetchMock.mock.callCount(), 0);

  process.env.AUTH0_CLIENT_SECRET = "test-secret";
  assert.equal(await getMachineTokenString(MCP_URL_STRING), "test-token");
  const [, { body: bodyString }] = fetchMock.mock.calls[0].arguments;
  assert.equal(JSON.parse(bodyString).audience, MCP_URL_STRING);

  fetchMock.mock.mockImplementation(async () => new Response("test-secret is wrong", { status: 401 }));
  await assert.rejects(getMachineTokenString(MCP_URL_STRING), (tokenError) => tokenError.message.includes("401") && !tokenError.message.includes("test-secret"));
});
