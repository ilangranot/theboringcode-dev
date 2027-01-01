// What the contributions have spent, and whether a session may start or go on: contributions.json's limits, the pause switch of /cp, and the session's own stop.
import { getContributionSettingDict, isContributingSite } from "./contribution_settings.js";

const MICRODOLLAR_PER_DOLLAR_INTEGER = 1000000;
const MINUTE_MILLISECOND_INTEGER = 60000;
// Setting up and testing may run on after the agent's own time.
const SETUP_AND_TEST_MINUTE_INTEGER = 60;
// A judge's cost counts on the day its contribution was started.
const SPEND_QUERY_STRING = "SELECT (SELECT COALESCE(SUM(microdollar), 0) FROM contribution_session) + (SELECT COALESCE(SUM(judge_microdollar), 0) FROM contribution) + (SELECT COALESCE(SUM(microdollar), 0) FROM contribution_search_cost) AS total_microdollar, "
  + "(SELECT COALESCE(SUM(microdollar), 0) FROM contribution_session WHERE started_at >= ?1) + (SELECT COALESCE(SUM(judge_microdollar), 0) FROM contribution WHERE created_at >= ?1) + (SELECT COALESCE(SUM(microdollar), 0) FROM contribution_search_cost WHERE created_at >= ?1) AS daily_microdollar, "
  + "(SELECT COUNT(*) FROM contribution_session WHERE started_at >= ?1) AS daily_session_count, (SELECT COUNT(*) FROM contribution_session WHERE status = 'running') AS running_session_count, "
  + "COALESCE((SELECT is_paused FROM contribution_control WHERE id = 1), 0) AS is_paused, COALESCE((SELECT is_auto_approve_on FROM contribution_control WHERE id = 1), 0) AS is_auto_approve_on";

/**
 * Reads what was spent and what is running.
 *
 * @param {object} workerEnvironment Worker env with DB and ENVIRONMENT_NAME
 * @returns {Promise<{totalDollarNumber: number, dailyDollarNumber: number, dailySessionInteger: number, runningSessionInteger: number, isPaused: boolean, isAutoApproveOn: boolean, isContributingSite: boolean}>} the spend and the switches; a day is a UTC day
 */
export async function getSpendDict(workerEnvironment) {
  const spendRow = await workerEnvironment.DB.prepare(SPEND_QUERY_STRING).bind(new Date().toISOString().slice(0, 10)).first();
  return { totalDollarNumber: spendRow.total_microdollar / MICRODOLLAR_PER_DOLLAR_INTEGER, dailyDollarNumber: spendRow.daily_microdollar / MICRODOLLAR_PER_DOLLAR_INTEGER,
    dailySessionInteger: spendRow.daily_session_count, runningSessionInteger: spendRow.running_session_count, isPaused: spendRow.is_paused === 1,
    isAutoApproveOn: spendRow.is_auto_approve_on === 1, isContributingSite: isContributingSite(workerEnvironment) };
}

/**
 * Says why no session may start now.
 *
 * @param {object} spendDict what getSpendDict returned
 * @returns {string} the reason in plain words, or "" when one may start
 */
export function getStartRefusalString(spendDict) {
  const settingDict = getContributionSettingDict();
  if (spendDict.dailySessionInteger >= settingDict.maxDailySessionInteger) return "Today's sessions are used up.";
  if (spendDict.runningSessionInteger >= settingDict.maxParallelSessionInteger) return "Enough sessions are running.";
  return getSpendRefusalString(spendDict);
}

/**
 * Says why a running session may not call a model any more.
 *
 * @param {object} spendDict what getSpendDict returned
 * @param {object} sessionRow the session's row
 * @returns {string} the reason in plain words, or "" when it may go on
 */
export function getCallRefusalString(spendDict, sessionRow) {
  const { maxSessionDollarNumber, maxSessionMinuteInteger } = getContributionSettingDict();
  if (sessionRow.status !== "running") return "This session was stopped.";
  if (sessionRow.microdollar >= maxSessionDollarNumber * MICRODOLLAR_PER_DOLLAR_INTEGER) return "This session's budget is used up.";
  if (Date.now() - Date.parse(sessionRow.started_at) > (maxSessionMinuteInteger + SETUP_AND_TEST_MINUTE_INTEGER) * MINUTE_MILLISECOND_INTEGER) return "This session's time is up.";
  return getSpendRefusalString(spendDict);
}

/**
 * Says why nothing may be spent now.
 *
 * @param {object} spendDict what getSpendDict returned
 * @returns {string} the reason in plain words, or "" when money is left
 */
export function getSpendRefusalString(spendDict) {
  if (!spendDict.isContributingSite) return "Contributions run in production only.";
  const { isOn, maxDailyDollarNumber, maxTotalDollarNumber } = getContributionSettingDict();
  if (!isOn) return "contributions.json is switched off.";
  if (spendDict.isPaused) return "Paused in the control panel.";
  if (spendDict.totalDollarNumber >= maxTotalDollarNumber) return "The whole budget is used up.";
  return spendDict.dailyDollarNumber >= maxDailyDollarNumber ? "Today's budget is used up." : "";
}
