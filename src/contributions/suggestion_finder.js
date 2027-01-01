// "Find new suggestions" in /cp: well-known projects in the control file's language that take AI-written changes, each with one issue nobody works on.
import { addTokenUsage } from "../stats/token_usage.js";
import { CONTRIBUTION_STREAM_STRING } from "./bedrock_gateway.js";
import { getContributionSettingDict } from "./contribution_settings.js";
import { getKnownProjectNameList, getProjectDict } from "./github_graph.js";
import { getAssessmentDict } from "./project_assessor.js";

// A project that turned AI away may change its mind.
const REFUSAL_DAY_INTEGER = 90;
const IMAGE_REGEX = /^[a-z0-9][a-z0-9./_-]*(?::[\w.-]+)?$/;
const BUSY_QUERY_STRING = "SELECT full_name FROM contribution_suggestion WHERE status = 'open' UNION SELECT full_name FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id WHERE contribution.status IN ('queued', 'running', 'judging', 'ready', 'approved', 'submitted')";

/**
 * Looks at the next projects and saves a suggestion for each that has a fitting issue. Each is saved as soon as it is found, so closing the page loses nothing.
 *
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY, KEY_ENCRYPTION_SECRET and OWNER_USER_ID
 * @returns {Promise<{checkedInteger: number, foundInteger: number}>} how many projects were looked at, and how many suggestions came of it
 * @throws {Error} if GitHub isn't connected or refuses
 */
export async function getFoundSuggestionCountDict(workerEnvironment) {
  const fullNameList = await getNextProjectNameList(workerEnvironment);
  const isFoundList = await Promise.all(fullNameList.map((fullNameString) => isSuggestionAdded(workerEnvironment, fullNameString).catch((projectError) => {
    console.error("contributions: suggestion:", fullNameString, projectError.message);
    return false;
  })));
  return { checkedInteger: fullNameList.length, foundInteger: isFoundList.filter(Boolean).length };
}

async function getNextProjectNameList(workerEnvironment) {
  const { suggestedLanguageString, minSuggestedStarInteger, maxSuggestionCheckInteger } = getContributionSettingDict();
  const knownNameList = await getKnownProjectNameList(workerEnvironment, suggestedLanguageString, minSuggestedStarInteger);
  const busyNameSet = new Set((await workerEnvironment.DB.prepare(BUSY_QUERY_STRING).all()).results.map(({ full_name: fullNameString }) => fullNameString));
  const { results: checkRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution_check").all();
  const checkRowByNameMap = new Map(checkRowList.map((checkRow) => [checkRow.full_name, checkRow]));
  const refusalEndString = new Date(Date.now() - REFUSAL_DAY_INTEGER * 86400000).toISOString();
  const isOpenToUs = (fullNameString) => !busyNameSet.has(fullNameString) && (checkRowByNameMap.get(fullNameString)?.is_ai_welcome !== 0 || checkRowByNameMap.get(fullNameString).checked_at < refusalEndString);
  const getCheckedAtString = (fullNameString) => checkRowByNameMap.get(fullNameString)?.checked_at ?? "";
  // Never looked at first, the most starred of them first; then those looked at longest ago.
  return knownNameList.filter(isOpenToUs).sort((firstNameString, secondNameString) => getCheckedAtString(firstNameString).localeCompare(getCheckedAtString(secondNameString))).slice(0, maxSuggestionCheckInteger);
}

async function isSuggestionAdded(workerEnvironment, fullNameString) {
  const projectDict = await getProjectDict(workerEnvironment, fullNameString);
  const assessmentDict = projectDict.issueDictList.length ? await getCountedAssessmentDict(workerEnvironment, projectDict) : { isAiWelcomeBoolean: true, issueInteger: 0 };
  await workerEnvironment.DB.prepare("INSERT INTO contribution_check (full_name, is_ai_welcome, checked_at) VALUES (?, ?, ?) ON CONFLICT (full_name) DO UPDATE SET is_ai_welcome = excluded.is_ai_welcome, checked_at = excluded.checked_at")
    .bind(fullNameString, assessmentDict.isAiWelcomeBoolean ? 1 : 0, new Date().toISOString()).run();
  const issueDict = projectDict.issueDictList.find(({ number }) => number === assessmentDict.issueInteger);
  if (!assessmentDict.isAiWelcomeBoolean || !issueDict || !IMAGE_REGEX.test(assessmentDict.imageString)) return false;
  const policyPathString = projectDict.fileDictList.some(({ pathString }) => pathString === assessmentDict.policyPathString) ? `/blob/${projectDict.defaultBranchString}/${assessmentDict.policyPathString}` : "";
  const insertResult = await workerEnvironment.DB.prepare("INSERT INTO contribution_suggestion (full_name, star_count, issue_number, issue_title, reason, policy_url, policy_summary, is_human_review_required, base_branch, image, setup_command, test_command, status, created_at) "
    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?) ON CONFLICT (full_name, issue_number) DO NOTHING")
    .bind(fullNameString, projectDict.starInteger, issueDict.number, issueDict.title.slice(0, 300), assessmentDict.reasonString, `https://github.com/${fullNameString}${policyPathString}`, assessmentDict.policySummaryString,
      assessmentDict.isHumanReviewRequiredBoolean ? 1 : 0, assessmentDict.baseBranchString, assessmentDict.imageString, assessmentDict.setupCommandString, assessmentDict.testCommandString, new Date().toISOString()).run();
  return insertResult.meta.changes > 0;
}

async function getCountedAssessmentDict(workerEnvironment, projectDict) {
  const { assessmentDict, usage } = await getAssessmentDict(workerEnvironment, projectDict);
  await workerEnvironment.DB.prepare("INSERT INTO contribution_search_cost (created_at, microdollar) VALUES (?, ?)").bind(new Date().toISOString(), usage.cost_microdollar).run();
  await addTokenUsage(workerEnvironment, CONTRIBUTION_STREAM_STRING, usage.model, usage);
  return assessmentDict;
}
