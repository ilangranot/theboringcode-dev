// The account's usage numbers: cost at Opus 5.5 prices (cache tokens counted), the trial, the largest call and the project count, over a real SQLite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getUsageDict } from "../src/account/usage.js";
import { addMemoryRow } from "../src/agent/tbc_memory.js";
import { getSchemaReadyPromise } from "../src/session_log/session_log.js";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

const { testDatabase, DB } = getSqliteD1Dict();
const USER_ID_INTEGER = 7;

test("usage costs each row, totals them, and finds the largest call and the projects", async () => {
  const env = { DB };
  await getSchemaReadyPromise(env);
  const insertStatement = testDatabase.prepare("INSERT INTO session_log (created_at, session_type, path, status, mcp_tool, user_id, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens) VALUES (?, 'account_api', '/api/chat', 200, NULL, ?, ?, ?, ?, ?)");
  const nowString = new Date().toISOString();
  insertStatement.run(nowString, USER_ID_INTEGER, 1000, 100, 50000, 2000);
  insertStatement.run(nowString, USER_ID_INTEGER, 10, 5, 0, 0);
  insertStatement.run(nowString, 8, 999999, 1, 0, 0);
  await addMemoryRow(env, USER_ID_INTEGER, { toolString: "review_code_changes", messageString: "m", diffString: "d", answerString: "a", projectString: "acme/alpha" });
  const usageDict = await getUsageDict(env, { id: USER_ID_INTEGER, trial_spent_microdollar: 400000 });
  // call 1: 1000*5 + 100*25 + 50000*0.5 + 2000*6.25 = 45000; call 2: 50 + 125 = 175
  assert.deepEqual(usageDict.usageRowList.map((usageRowDict) => usageRowDict.costMicrodollarInteger), [45175]);
  assert.deepEqual([usageDict.totalCostMicrodollarInteger, usageDict.largestCallInputTokenInteger, usageDict.projectCountInteger], [45175, 53000, 1]);
  assert.equal(usageDict.trialDict, null);
});

test("the trial shows only with a trial key and no own key", async () => {
  const env = { DB, TRIAL_ANTHROPIC_API_KEY: "sk-ant-test-trial-key-not-real-000000" };
  assert.deepEqual((await getUsageDict(env, { id: 9, trial_spent_microdollar: 400000 })).trialDict, { spentMicrodollarInteger: 400000, leftMicrodollarInteger: 1100000 });
  assert.equal((await getUsageDict(env, { id: 9, anthropic_key_ciphertext: "x" })).trialDict, null);
});
