// What an account used of our agent, and what it cost.
import { getCostMicrodollarInteger, getTrialLeftMicrodollarInteger } from "./free_trial.js";
import { getProjectCountByUserId } from "../agent/tbc_memory.js";
import { getUsageRowListByUserId } from "../session_log/session_log.js";

const USAGE_DAY_INTEGER = 30;

/** The context window of the model our agent runs on (claude-opus-5-5, see MODEL_STRING in torah_agent.js), in tokens. */
export const CONTEXT_WINDOW_TOKEN_INTEGER = 1000000;

/**
 * Returns what an account used of our agent over the last 30 days, and the most it cost (priced at the dearest model a reply may come from).
 *
 * @param {object} env Worker env with DB, and TRIAL_ANTHROPIC_API_KEY when the trial is on
 * @param {object} userRow the account's users row
 * @returns {Promise<object>} the usage rows with their cost, the total cost, the trial (null on an own key or without a trial key), the largest call, and the project count
 */
export async function getUsageDict(env, userRow) {
  const usageRowList = (await getUsageRowListByUserId(env, userRow.id, USAGE_DAY_INTEGER)).map((usageRowDict) => ({ ...usageRowDict, costMicrodollarInteger: getCostMicrodollarInteger({
    input_tokens: usageRowDict.inputTokenInteger, output_tokens: usageRowDict.outputTokenInteger,
    cache_read_input_tokens: usageRowDict.cacheReadTokenInteger, cache_creation_input_tokens: usageRowDict.cacheWriteTokenInteger }) }));
  const isTrialShown = env.TRIAL_ANTHROPIC_API_KEY && !userRow.anthropic_key_ciphertext;
  return {
    dayInteger: USAGE_DAY_INTEGER,
    usageRowList,
    totalCostMicrodollarInteger: usageRowList.reduce((sumInteger, usageRowDict) => sumInteger + usageRowDict.costMicrodollarInteger, 0),
    trialDict: isTrialShown ? { spentMicrodollarInteger: userRow.trial_spent_microdollar || 0, leftMicrodollarInteger: getTrialLeftMicrodollarInteger(userRow) } : null,
    largestCallInputTokenInteger: Math.max(0, ...usageRowList.map((usageRowDict) => usageRowDict.largestCallTokenInteger)),
    projectCountInteger: await getProjectCountByUserId(env, userRow.id, USAGE_DAY_INTEGER),
  };
}
