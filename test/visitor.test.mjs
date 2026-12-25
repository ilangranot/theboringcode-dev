// Who sent a request: the user the session cookie names, also when the response is what sets it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getVisitorDict } from "../src/session_log/visitor.js";

const SITE_URL_STRING = "https://theboringcode.dev/api/me";
const COOKIE_STRING = "tbc_session=abc";
const testWorkerEnvironment = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ user_id: 42 }) }) }) } };

test("a session cookie names the user, from the request or from a sign-in's response; without one the visitor is anonymous", async () => {
  const signedInDict = { userIdInteger: 42, visitorKeyString: "user:42" };
  assert.deepEqual(await getVisitorDict(new Request(SITE_URL_STRING, { headers: { Cookie: COOKIE_STRING } }), new Response(), testWorkerEnvironment), signedInDict);
  assert.deepEqual(await getVisitorDict(new Request(SITE_URL_STRING), new Response("", { headers: { "Set-Cookie": `${COOKIE_STRING}; Path=/` } }), testWorkerEnvironment), signedInDict);
  assert.deepEqual(await getVisitorDict(new Request(SITE_URL_STRING), new Response(), testWorkerEnvironment), { userIdInteger: null, visitorKeyString: null });
});
