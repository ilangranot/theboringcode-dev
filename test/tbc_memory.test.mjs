// TBC's memory per visitor, in a real SQLite: round trip, caps, isolation, expiry and deletion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addMemoryRow, deleteExpiredMemory, deleteMemoryByVisitorKey, getMemoryString } from "../src/agent/tbc_memory.js";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

const { testDatabase, DB } = getSqliteD1Dict();
const env = { DB };
const HOUR_MILLISECOND_INTEGER = 3600000;
let visitorNumberInteger = 0;

const getNewVisitorKeyString = (prefixString) => `${prefixString}:test${++visitorNumberInteger}`;
const getRoundDict = (messageString, answerString = "answer") => ({ toolString: "review_code_changes", messageString, diffString: "diff body", answerString, pullRequestUrlString: "https://github.com/o/r/pull/1" });
const getExpiresInHourNumber = (visitorKeyString) => testDatabase.prepare("SELECT expires_at FROM tbc_memory WHERE visitor_key = ? ORDER BY id").all(visitorKeyString).map((row) => (Date.parse(row.expires_at) - Date.now()) / HOUR_MILLISECOND_INTEGER);

test("a round comes back as a round block, newest first", async () => {
  const visitorKeyString = getNewVisitorKeyString("user");
  await addMemoryRow(env, visitorKeyString, getRoundDict("first message"));
  await addMemoryRow(env, visitorKeyString, getRoundDict("second message"));
  const memoryString = await getMemoryString(env, visitorKeyString);
  assert.match(memoryString, /^<round at="[^"]+" tool="review_code_changes">\nsecond message\ndiff body\nhttps:\/\/github.com\/o\/r\/pull\/1\nanswer\n<\/round>\n<round /);
  assert.ok(memoryString.indexOf("second message") < memoryString.indexOf("first message"));
});

test("message, diff and answer are cut to 4,000, 8,000 and 8,000 characters", async () => {
  const visitorKeyString = getNewVisitorKeyString("user");
  await addMemoryRow(env, visitorKeyString, { toolString: "talk_to_theboringcode", messageString: "m".repeat(5000), diffString: "d".repeat(9000), answerString: "a".repeat(9000) });
  const rowDict = testDatabase.prepare("SELECT * FROM tbc_memory WHERE visitor_key = ?").get(visitorKeyString);
  assert.deepEqual([rowDict.message.length, rowDict.diff_excerpt.length, rowDict.answer.length, rowDict.pull_request_url], [4000, 8000, 8000, null]);
});

test("at most 8 rounds come back, the newest ones", async () => {
  const visitorKeyString = getNewVisitorKeyString("user");
  for (let roundInteger = 1; roundInteger <= 10; roundInteger++) await addMemoryRow(env, visitorKeyString, getRoundDict(`round ${roundInteger}x`));
  const memoryString = await getMemoryString(env, visitorKeyString);
  assert.equal(memoryString.match(/<round /g).length, 8);
  assert.ok(memoryString.includes("round 10x") && memoryString.includes("round 3x") && !memoryString.includes("round 2x"));
});

test("at most 40,000 characters come back, dropping the oldest", async () => {
  const visitorKeyString = getNewVisitorKeyString("user");
  for (let roundInteger = 1; roundInteger <= 6; roundInteger++) await addMemoryRow(env, visitorKeyString, getRoundDict(`round ${roundInteger}x`, "a".repeat(8000)));
  const memoryString = await getMemoryString(env, visitorKeyString);
  assert.ok(memoryString.length <= 40000);
  assert.equal(memoryString.match(/<round /g).length, 4);
  assert.ok(memoryString.includes("round 6x") && !memoryString.includes("round 1x"));
});

test("a visitor sees only their own rounds; no rows or no key give an empty string", async () => {
  const firstKeyString = getNewVisitorKeyString("user");
  await addMemoryRow(env, firstKeyString, getRoundDict("mine"));
  assert.equal(await getMemoryString(env, getNewVisitorKeyString("user")), "");
  assert.equal(await getMemoryString(env, null), "");
  assert.ok((await getMemoryString(env, firstKeyString)).includes("mine"));
});

test("rounds older than 24 hours or expired are not remembered", async () => {
  const visitorKeyString = getNewVisitorKeyString("user");
  await addMemoryRow(env, visitorKeyString, getRoundDict("old"));
  testDatabase.prepare("UPDATE tbc_memory SET created_at = ? WHERE visitor_key = ?").run(new Date(Date.now() - 25 * HOUR_MILLISECOND_INTEGER).toISOString(), visitorKeyString);
  assert.equal(await getMemoryString(env, visitorKeyString), "");
  await addMemoryRow(env, visitorKeyString, getRoundDict("expired"));
  testDatabase.prepare("UPDATE tbc_memory SET expires_at = ? WHERE visitor_key = ?").run(new Date(Date.now() - 1000).toISOString(), visitorKeyString);
  assert.equal(await getMemoryString(env, visitorKeyString), "");
});

test("every row expires 30 days after it was written", async () => {
  const userKeyString = getNewVisitorKeyString("user");
  await addMemoryRow(env, userKeyString, getRoundDict("one"));
  assert.ok(getExpiresInHourNumber(userKeyString)[0] > 719.9 && getExpiresInHourNumber(userKeyString)[0] <= 720);
});

test("deleteExpiredMemory removes only expired rows; deleteMemoryByVisitorKey removes one visitor's rows", async () => {
  const expiredKeyString = getNewVisitorKeyString("user");
  const keptKeyString = getNewVisitorKeyString("user");
  await addMemoryRow(env, expiredKeyString, getRoundDict("expired"));
  await addMemoryRow(env, keptKeyString, getRoundDict("kept"));
  testDatabase.prepare("UPDATE tbc_memory SET expires_at = ? WHERE visitor_key = ?").run(new Date(Date.now() - 1000).toISOString(), expiredKeyString);
  await deleteExpiredMemory(env);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS c FROM tbc_memory WHERE visitor_key = ?").get(expiredKeyString).c, 0);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS c FROM tbc_memory WHERE visitor_key = ?").get(keptKeyString).c, 1);
  await deleteMemoryByVisitorKey(env, keptKeyString);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS c FROM tbc_memory WHERE visitor_key = ?").get(keptKeyString).c, 0);
});

test("a null key or a missing DB writes nothing", async () => {
  const rowCountInteger = () => testDatabase.prepare("SELECT COUNT(*) AS c FROM tbc_memory").get().c;
  const beforeInteger = rowCountInteger();
  await addMemoryRow(env, null, getRoundDict("nobody"));
  await addMemoryRow({}, "user:x", getRoundDict("no db"));
  assert.equal(rowCountInteger(), beforeInteger);
});
