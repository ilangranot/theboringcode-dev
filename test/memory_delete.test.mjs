// DELETE /api/memory: 401 when signed out; signed in, it deletes that user's TBC memory and nobody else's (account routes on a real SQLite).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");
const { addMemoryRow } = await import("theboringcode-mcp/src/agent/tbc_memory.js");

const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
const testWorkerEnvironment = { DB: testDatabaseBinding, KEY_ENCRYPTION_SECRET: "x".repeat(44) };
const getApiResponse = (pathString, methodString, bodyDict, cookieString = "") => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, {
  method: methodString, headers: { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString }, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), testWorkerEnvironment, {});
const getRowCountInteger = (userIdInteger) => testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM tbc_memory WHERE user_id = ?").get(userIdInteger).rowCount;
const roundDict = { toolString: "talk_to_theboringcode", messageString: "hi", diffString: "", answerString: "hello" };

test("DELETE /api/memory is 401 signed out; signed in it returns 204 and deletes only that user's rows; deleting the account deletes them too", async () => {
  assert.equal((await getApiResponse("/api/memory", "DELETE")).status, 401);
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: "memory_user", password: "correct horse battery staple" });
  assert.equal(signupResponse.status, 201);
  const cookieString = signupResponse.headers.get("set-cookie").split(";")[0];
  const userIdInteger = testDatabase.prepare("SELECT id FROM users WHERE username = 'memory_user'").get().id;
  await addMemoryRow(testWorkerEnvironment, userIdInteger, roundDict);
  await addMemoryRow(testWorkerEnvironment, 999, roundDict);
  const deleteResponse = await getApiResponse("/api/memory", "DELETE", null, cookieString);
  assert.equal(deleteResponse.status, 204);
  assert.equal(getRowCountInteger(userIdInteger), 0);
  assert.equal(getRowCountInteger(999), 1);
  await addMemoryRow(testWorkerEnvironment, userIdInteger, roundDict);
  assert.equal((await getApiResponse("/api/account", "DELETE", null, cookieString)).status, 200);
  assert.equal(getRowCountInteger(userIdInteger), 0);
  assert.equal(getRowCountInteger(999), 1);
});
