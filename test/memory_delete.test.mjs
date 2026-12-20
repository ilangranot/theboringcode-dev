// DELETE /api/memory: 401 when signed out; signed in, it deletes that user's TBC memory and nobody else's (account routes on a real SQLite).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

mock.module("../src/agent/torah_agent.js", { namedExports: { getAgentReplyDict: async () => null } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");
const { addMemoryRow } = await import("../src/agent/tbc_memory.js");

const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const { testDatabase, DB } = getSqliteD1Dict();
const env = { DB, KEY_ENCRYPTION_SECRET: "x".repeat(44) };
const getApiResponse = (pathString, methodString, bodyDict, cookieString = "") => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, {
  method: methodString, headers: { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString }, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), env, {});
const getRowCountInteger = (visitorKeyString) => testDatabase.prepare("SELECT COUNT(*) AS c FROM tbc_memory WHERE visitor_key = ?").get(visitorKeyString).c;
const roundDict = { toolString: "talk_to_theboringcode", messageString: "hi", diffString: "", answerString: "hello" };

test("DELETE /api/memory is 401 signed out; signed in it returns 204 and deletes only that user's rows", async () => {
  assert.equal((await getApiResponse("/api/memory", "DELETE")).status, 401);
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: "memory_user", password: "correct horse battery staple" });
  assert.equal(signupResponse.status, 201);
  const cookieString = signupResponse.headers.get("set-cookie").split(";")[0];
  const userKeyString = `user:${testDatabase.prepare("SELECT id FROM users WHERE username = 'memory_user'").get().id}`;
  await addMemoryRow(env, userKeyString, roundDict);
  await addMemoryRow(env, "user:other", roundDict);
  const deleteResponse = await getApiResponse("/api/memory", "DELETE", null, cookieString);
  assert.equal(deleteResponse.status, 204);
  assert.equal(getRowCountInteger(userKeyString), 0);
  assert.equal(getRowCountInteger("user:other"), 1);
});
