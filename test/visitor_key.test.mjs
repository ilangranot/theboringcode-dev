// Visitor key: user:<id> when signed in, else a keyed hash of IP and user agent, null without the secret or the IP.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getVisitorKeyString } from "../src/session_log/visitor_key.js";

const testWorkerEnvironment = { VISITOR_HASH_SECRET: "test-secret" };

function getRequest(ipString, userAgentString) {
  return new Request("https://theboringcode.dev/mcp", { headers: { "CF-Connecting-IP": ipString, "User-Agent": userAgentString } });
}

test("a signed-in user's key is user:<id>", async () => {
  assert.equal(await getVisitorKeyString(testWorkerEnvironment, getRequest("203.0.113.7", "a"), 42), "user:42");
});

test("an anonymous key is anon: and 16 hex characters, the same for the same IP and user agent, different for another user agent", async () => {
  const keyString = await getVisitorKeyString(testWorkerEnvironment, getRequest("203.0.113.7", "claude-code/9.9"), null);
  assert.match(keyString, /^anon:[0-9a-f]{16}$/);
  assert.equal(await getVisitorKeyString(testWorkerEnvironment, getRequest("203.0.113.7", "claude-code/9.9"), null), keyString);
  assert.notEqual(await getVisitorKeyString(testWorkerEnvironment, getRequest("203.0.113.7", "cursor/1.0"), null), keyString);
});

test("an anonymous key is null without the secret or without the IP", async () => {
  assert.equal(await getVisitorKeyString({}, getRequest("203.0.113.7", "a"), null), null);
  assert.equal(await getVisitorKeyString(testWorkerEnvironment, new Request("https://theboringcode.dev/mcp"), null), null);
});
