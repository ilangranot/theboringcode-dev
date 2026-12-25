// The account's usage numbers: cost at the price ceiling (cache tokens counted), the trial, the largest call and the project count, over a real SQLite.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { addMemoryRow } from "theboringcode-mcp/src/agent/tbc_memory.js";
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

mock.module("theboringcode-mcp/src/agent/torah_agent.js", { namedExports: { CONTEXT_WINDOW_TOKEN_INTEGER: 1000000 } });
const { getUsageDict } = await import("../src/account/usage.js");

const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
const USER_ID_INTEGER = 7;

test("usage costs each row, totals them, and finds the largest call and the projects", async () => {
  const testWorkerEnvironment = { DB: testDatabaseBinding };
  await getSchemaReadyPromise(testWorkerEnvironment);
  const insertStatement = testDatabase.prepare("INSERT INTO session_log (created_at, session_type, path, status, mcp_tool, user_id, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens) VALUES (?, 'account_api', '/api/chat', 200, NULL, ?, ?, ?, ?, ?)");
  const nowString = new Date().toISOString();
  insertStatement.run(nowString, USER_ID_INTEGER, 1000, 100, 50000, 2000);
  insertStatement.run(nowString, USER_ID_INTEGER, 10, 5, 0, 0);
  insertStatement.run(nowString, 8, 999999, 1, 0, 0);
  await addMemoryRow(testWorkerEnvironment, USER_ID_INTEGER, { toolString: "review_code_changes", messageString: "m", diffString: "d", answerString: "a", projectString: "acme/alpha" });
  const usageDict = await getUsageDict(testWorkerEnvironment, { id: USER_ID_INTEGER, trial_spent_microdollar: 400000 });
  // call 1: 1000*5 + 100*25 + 50000*0.5 + 2000*6.25 = 45000; call 2: 50 + 125 = 175
  assert.deepEqual(usageDict.usageRowList.map((usageRowDict) => usageRowDict.costMicrodollarInteger), [45175]);
  assert.deepEqual([usageDict.totalCostMicrodollarInteger, usageDict.largestCallPromptTokenInteger, usageDict.contextWindowTokenInteger, usageDict.projectCountInteger, usageDict.isKeySet], [45175, 53000, 1000000, 1, false]);
  assert.equal(usageDict.trialDict, null);
});

test("the trial shows only with a trial key and no own key", async () => {
  const testWorkerEnvironment = { DB: testDatabaseBinding, TRIAL_ANTHROPIC_API_KEY: "sk-ant-test-trial-key-not-real-000000" };
  assert.deepEqual((await getUsageDict(testWorkerEnvironment, { id: 9, trial_spent_microdollar: 400000 })).trialDict, { spentMicrodollarInteger: 400000, leftMicrodollarInteger: 1100000 });
  assert.equal((await getUsageDict(testWorkerEnvironment, { id: 9, anthropic_key_ciphertext: "x" })).trialDict, null);
});
