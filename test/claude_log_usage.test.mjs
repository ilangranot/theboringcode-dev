// The totals of Claude Code's logs: each message once, in the right stream, at its model's price.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getUsageRowList } from "../scripts/token_usage/claude_log_usage.mjs";

test("a message counts once, a shared folder's log goes to the project it names most, and other projects stay out", async () => {
  const directoryString = await mkdtemp(join(tmpdir(), "claude-log-"));
  await writeLog(directoryString, "-Users-me-work-theboringcode-dev", [getLine("a", { output_tokens: 1 }), getLine("a", { output_tokens: 100 }), "not json"]);
  await writeLog(directoryString, "-Users-me-work-tbc-autoconference-work-paper", [getLine("b", { output_tokens: 10 })]);
  await writeLog(directoryString, "-Users-me-work", [getLine("c", { output_tokens: 7 }, "/work/tbc-autoconference /work/tbc-autoconference /work/theboringcode-dev"), getLine("a", { output_tokens: 100 })]);
  await writeLog(directoryString, "-Users-me-work-other-app", [getLine("d", { output_tokens: 1000 })]);
  const usageRowList = await getUsageRowList(directoryString);
  await rm(directoryString, { recursive: true });
  const getStreamRow = (streamString) => usageRowList.find(({ stream }) => stream === streamString);
  assert.equal(usageRowList.length, 2);
  // Files are read in no set order, so the copied message is in one of the two, once.
  assert.equal(getStreamRow("tbc_dev").output_tokens + getStreamRow("autoconference").output_tokens, 117);
  assert.equal(getStreamRow("autoconference").hour, "2026-12-31T10:00:00Z");
});

test("an hour's cache write costs more than five minutes' one", async () => {
  const directoryString = await mkdtemp(join(tmpdir(), "claude-log-"));
  await writeLog(directoryString, "-Users-me-work-theboringcode-dev", [getLine("a", { cache_creation_input_tokens: 1000, cache_creation: { ephemeral_1h_input_tokens: 1000 } })]);
  const [{ microdollar, cache_write_tokens: cacheWriteInteger }] = await getUsageRowList(directoryString);
  await rm(directoryString, { recursive: true });
  assert.deepEqual([microdollar, cacheWriteInteger], [8000, 1000]);
});

async function writeLog(directoryString, projectString, lineList) {
  await mkdir(join(directoryString, projectString));
  await writeFile(join(directoryString, projectString, "session.jsonl"), lineList.join("\n"));
}

function getLine(messageIdString, claudeUsageDict, textString = "") {
  return JSON.stringify({ timestamp: "2026-12-31T10:20:30.000Z", textString, message: { id: messageIdString, model: "claude-opus-5-6", usage: claudeUsageDict } });
}
