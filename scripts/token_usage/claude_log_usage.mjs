// Totals the token usage in Claude Code's logs by hour, stream and model. A log belongs to a stream by its project folder; one from a shared folder, by the project it mentions most.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { getCostMicrodollarInteger } from "theboringcode-mcp/src/agent/model_settings.js";

const PROJECT_REGEX_BY_STREAM_DICT = { autoconference: /work[-/]tbc-autoconference/g, tbc_dev: /work[-/](?:theboringcode-|tbc-(?!autoconference))/g };
// The logs also name models that models.json doesn't price; each costs what its family costs there.
const PRICED_MODEL_BY_FAMILY_DICT = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-6", opus: "claude-opus-5-5" };
// A cache write that lasts an hour costs 2 times the input price, against 1.25 for the usual 5 minutes.
const HOUR_CACHE_WRITE_FACTOR_NUMBER = 1.6;

/**
 * Totals every log under a folder.
 *
 * @param {string} projectsDirectoryString Claude Code's projects folder
 * @returns {Promise<object[]>} token_usage rows; microdollar is what the tokens cost at API prices, also where a Claude subscription paid for them
 */
export async function getUsageRowList(projectsDirectoryString) {
  const usageRowByKeyDict = {};
  const seenMessageIdSet = new Set();
  const logPathList = (await readdir(projectsDirectoryString, { recursive: true })).filter((pathString) => pathString.endsWith(".jsonl"));
  for (const logPathString of logPathList) {
    const logString = await readFile(join(projectsDirectoryString, logPathString), "utf8");
    const streamString = getStreamString(logPathString.split("/")[0], logString);
    if (streamString) addLogUsage(usageRowByKeyDict, seenMessageIdSet, streamString, logString);
  }
  return Object.values(usageRowByKeyDict);
}

function getStreamString(projectFolderString, logString) {
  return getMostNamedStreamString(projectFolderString) ?? getMostNamedStreamString(logString);
}

function getMostNamedStreamString(textString) {
  const countPairList = Object.entries(PROJECT_REGEX_BY_STREAM_DICT).map(([streamString, projectRegex]) => [streamString, textString.match(projectRegex)?.length ?? 0]);
  const [streamString, countInteger] = countPairList.toSorted(([, firstInteger], [, secondInteger]) => secondInteger - firstInteger)[0];
  return countInteger ? streamString : null;
}

function addLogUsage(usageRowByKeyDict, seenMessageIdSet, streamString, logString) {
  for (const [messageIdString, { timestamp: timestampString, message: { model: modelString, usage: claudeUsageDict } }] of Object.entries(getLastEntryByMessageIdDict(logString))) {
    // A resumed session copies its earlier messages into a new log.
    if (seenMessageIdSet.has(messageIdString)) continue;
    seenMessageIdSet.add(messageIdString);
    const hourString = `${timestampString.slice(0, 13)}:00:00Z`;
    const usageRow = usageRowByKeyDict[`${hourString} ${streamString} ${modelString}`] ??= { hour: hourString, stream: streamString, model: modelString, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, microdollar: 0, call_count: 0 };
    usageRow.input_tokens += claudeUsageDict.input_tokens || 0;
    usageRow.output_tokens += claudeUsageDict.output_tokens || 0;
    usageRow.cache_read_tokens += claudeUsageDict.cache_read_input_tokens || 0;
    usageRow.cache_write_tokens += claudeUsageDict.cache_creation_input_tokens || 0;
    usageRow.microdollar += getEquivalentMicrodollarInteger(modelString, claudeUsageDict);
    usageRow.call_count += 1;
  }
}

// Claude Code logs one message several times, once per content block, with the same usage; the last one is complete.
function getLastEntryByMessageIdDict(logString) {
  const usageEntryList = logString.split("\n")
    .filter((lineString) => lineString.includes('"usage"'))
    .map(getEntryDict)
    .filter((entryDict) => entryDict?.message?.usage && entryDict.message.model?.startsWith("claude-"));
  return Object.fromEntries(usageEntryList.map((entryDict) => [entryDict.message.id, entryDict]));
}

function getEquivalentMicrodollarInteger(modelString, claudeUsageDict) {
  const familyString = Object.keys(PRICED_MODEL_BY_FAMILY_DICT).find((nameString) => modelString.includes(nameString));
  const hourWriteInteger = claudeUsageDict.cache_creation?.ephemeral_1h_input_tokens || 0;
  const pricedWriteNumber = (claudeUsageDict.cache_creation_input_tokens || 0) + hourWriteInteger * (HOUR_CACHE_WRITE_FACTOR_NUMBER - 1);
  return getCostMicrodollarInteger({ ...claudeUsageDict, cache_creation_input_tokens: pricedWriteNumber }, PRICED_MODEL_BY_FAMILY_DICT[familyString] ?? modelString);
}

function getEntryDict(lineString) {
  try {
    return JSON.parse(lineString);
  } catch {
    return null;
  }
}
