// What an account used of our agent, and what it cost.
import { CONTEXT_WINDOW_TOKEN_INTEGER } from "theboringcode-mcp/src/agent/torah_agent.js";
import { getCostMicrodollarInteger } from "theboringcode-mcp/src/agent/model_settings.js";
import { getTrialLeftMicrodollarInteger } from "theboringcode-mcp/src/trial/free_trial.js";
import { getProjectCountByUserId } from "theboringcode-mcp/src/agent/tbc_memory.js";
import { getUsageRowListByUserId } from "theboringcode-mcp/src/session_log/session_log.js";

const USAGE_DAY_INTEGER = 30;

/**
 * Returns what an account used of our agent over the last 30 days, and the most it cost (on an own key, priced at the dearest model a reply may come from; else at the model our key uses).
 *
 * @param {object} workerEnvironment Worker env with DB, and TRIAL_ANTHROPIC_API_KEY when the trial is on
 * @param {object} userRow the account's users row
 * @returns {Promise<{dayInteger: number, usageRowList: Array<object>, totalCostMicrodollarInteger: number, trialDict: {spentMicrodollarInteger: number, leftMicrodollarInteger: number}|null, largestCallPromptTokenInteger: number, contextWindowTokenInteger: number, projectCountInteger: number, isKeySet: boolean}>} the usage rows with their cost, the total cost, the trial (null on an own key or without a trial key), the largest call against the context window, the project count, and whether the account has its own key
 */
export async function getUsageDict(workerEnvironment, userRow) {
  const usageRowList = (await getUsageRowListByUserId(workerEnvironment, userRow.id, USAGE_DAY_INTEGER)).map((usageRowDict) => ({ ...usageRowDict, costMicrodollarInteger: getCostMicrodollarInteger({
    input_tokens: usageRowDict.inputTokenInteger, output_tokens: usageRowDict.outputTokenInteger,
    cache_read_input_tokens: usageRowDict.cacheReadTokenInteger, cache_creation_input_tokens: usageRowDict.cacheWriteTokenInteger }, userRow.anthropic_key_ciphertext ? undefined : workerEnvironment.OUR_KEY_MODEL) }));
  const isTrialShown = Boolean(workerEnvironment.TRIAL_ANTHROPIC_API_KEY) && !userRow.anthropic_key_ciphertext;
  return {
    dayInteger: USAGE_DAY_INTEGER,
    usageRowList,
    totalCostMicrodollarInteger: usageRowList.reduce((sumInteger, usageRowDict) => sumInteger + usageRowDict.costMicrodollarInteger, 0),
    trialDict: isTrialShown ? { spentMicrodollarInteger: userRow.trial_spent_microdollar || 0, leftMicrodollarInteger: getTrialLeftMicrodollarInteger(userRow) } : null,
    largestCallPromptTokenInteger: Math.max(0, ...usageRowList.map((usageRowDict) => usageRowDict.largestCallPromptTokenInteger)),
    contextWindowTokenInteger: CONTEXT_WINDOW_TOKEN_INTEGER,
    projectCountInteger: await getProjectCountByUserId(workerEnvironment, userRow.id, USAGE_DAY_INTEGER),
    isKeySet: Boolean(userRow.anthropic_key_ciphertext),
  };
}
