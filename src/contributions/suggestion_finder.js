// "Find new suggestions" in /cp: projects that fit the saved instructions (without any, well-known ones in the control file's language) and take AI-written changes, each with one issue nobody works on.
import { addTokenUsage } from "../stats/token_usage.js";
import { CONTRIBUTION_STREAM_STRING } from "./bedrock_gateway.js";
import { isImageName } from "./container_image.js";
import { getContributionSettingDict } from "./contribution_settings.js";
import { getExistingProjectNameList, getKnownProjectNameList, getProjectDict } from "./github_graph.js";
import { getDaysAgoString } from "./past_day.js";
import { getAssessmentDict } from "./project_assessor.js";
import { getPickedProjectDict } from "./project_picker.js";
import { getInstructionString } from "./suggestion_instruction.js";

// A project that turned AI away may change its mind.
export const REFUSAL_DAY_INTEGER = 90;
// Long enough for new issues to come in.
const RECENT_CHECK_DAY_INTEGER = 14;
const OWN_ISSUE_QUERY_STRING = "SELECT issue_number FROM contribution_suggestion WHERE full_name = ?1 UNION SELECT issue_number FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id WHERE full_name = ?1";
const BUSY_QUERY_STRING = "SELECT full_name FROM contribution_suggestion WHERE status = 'open' UNION SELECT full_name FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id WHERE contribution.status IN ('queued', 'running', 'judging', 'ready', 'approved', 'submitted')";

/**
 * Looks at the next projects and saves a suggestion for each that has a fitting issue. Each is saved as soon as it is found, so closing the page loses nothing.
 *
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY, KEY_ENCRYPTION_SECRET and OWNER_USER_ID
 * @returns {Promise<{checkedInteger: number, foundInteger: number}>} how many projects were looked at, and how many suggestions came of it
 * @throws {Error} if GitHub isn't connected or refuses, or Claude can't name projects
 */
export async function getFoundSuggestionCountDict(workerEnvironment) {
  const instructionString = await getInstructionString(workerEnvironment);
  const fullNameList = await getNextProjectNameList(workerEnvironment, instructionString);
  await Promise.all(fullNameList.map((fullNameString) => addFittingSuggestion(workerEnvironment, fullNameString, instructionString).catch((projectError) => console.error("contributions: suggestion:", fullNameString, projectError.message))));
  // None of these projects had an open suggestion before.
  const { results: openRowList } = await workerEnvironment.DB.prepare("SELECT full_name FROM contribution_suggestion WHERE status = 'open'").all();
  return { checkedInteger: fullNameList.length, foundInteger: openRowList.filter(({ full_name: fullNameString }) => fullNameList.includes(fullNameString)).length };
}

/**
 * Looks at one project, notes that it was looked at, and adds a suggestion if it has a fitting issue that we never had before.
 *
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY, KEY_ENCRYPTION_SECRET and OWNER_USER_ID
 * @param {string} fullNameString "owner/name"
 * @param {string} instructionString the owner's instructions; "" for none
 * @returns {Promise<void>}
 * @throws {Error} if GitHub or Claude doesn't answer
 */
export async function addFittingSuggestion(workerEnvironment, fullNameString, instructionString) {
  const projectDict = await getProjectWithNewIssuesDict(workerEnvironment, fullNameString);
  const assessmentDict = projectDict.issueDictList.length ? await getCountedAssessmentDict(workerEnvironment, projectDict, instructionString) : { isAiWelcomeBoolean: true, issueInteger: 0 };
  await workerEnvironment.DB.prepare("INSERT INTO contribution_check (full_name, is_ai_welcome, checked_at) VALUES (?, ?, ?) ON CONFLICT (full_name) DO UPDATE SET is_ai_welcome = excluded.is_ai_welcome, checked_at = excluded.checked_at")
    .bind(fullNameString, assessmentDict.isAiWelcomeBoolean ? 1 : 0, new Date().toISOString()).run();
  const issueDict = projectDict.issueDictList.find(({ number }) => number === assessmentDict.issueInteger);
  if (!assessmentDict.isAiWelcomeBoolean || !issueDict || !isImageName(assessmentDict.imageString)) return;
  const policyPathString = projectDict.fileDictList.some(({ pathString }) => pathString === assessmentDict.policyPathString) ? `/blob/${projectDict.defaultBranchString}/${assessmentDict.policyPathString}` : "";
  await workerEnvironment.DB.prepare("INSERT INTO contribution_suggestion (full_name, star_count, issue_number, issue_title, reason, policy_url, policy_summary, is_human_review_required, base_branch, image, setup_command, test_command, status, created_at) "
    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?) ON CONFLICT (full_name, issue_number) DO NOTHING")
    .bind(fullNameString, projectDict.starInteger, issueDict.number, issueDict.title.slice(0, 300), assessmentDict.reasonString, `https://github.com/${fullNameString}${policyPathString}`, assessmentDict.policySummaryString,
      assessmentDict.isHumanReviewRequiredBoolean ? 1 : 0, assessmentDict.baseBranchString, assessmentDict.imageString, assessmentDict.setupCommandString, assessmentDict.testCommandString, new Date().toISOString()).run();
}

async function getNextProjectNameList(workerEnvironment, instructionString) {
  const busyNameSet = new Set((await workerEnvironment.DB.prepare(BUSY_QUERY_STRING).all()).results.map(({ full_name: fullNameString }) => fullNameString));
  const { results: checkRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution_check").all();
  const refusalEndString = getDaysAgoString(REFUSAL_DAY_INTEGER);
  const closedNameList = [...busyNameSet, ...checkRowList.filter((checkRow) => !checkRow.is_ai_welcome && checkRow.checked_at >= refusalEndString).map((checkRow) => checkRow.full_name)];
  const candidateNameList = instructionString ? await getInstructedNameList(workerEnvironment, instructionString, closedNameList, checkRowList) : await getLanguageNameList(workerEnvironment, checkRowList);
  return candidateNameList.filter((fullNameString) => !closedNameList.includes(fullNameString)).slice(0, getContributionSettingDict().maxSuggestionCheckInteger);
}

async function getInstructedNameList(workerEnvironment, instructionString, closedNameList, checkRowList) {
  const recentCheckStartString = getDaysAgoString(RECENT_CHECK_DAY_INTEGER);
  const recentNameList = checkRowList.filter((checkRow) => checkRow.checked_at > recentCheckStartString).map((checkRow) => checkRow.full_name);
  const { fullNameList, usage } = await getPickedProjectDict(workerEnvironment, instructionString, [...new Set([...closedNameList, ...recentNameList])]);
  await addSearchCost(workerEnvironment, usage);
  return (await getExistingProjectNameList(workerEnvironment, fullNameList)).filter((fullNameString) => !recentNameList.includes(fullNameString));
}

async function getLanguageNameList(workerEnvironment, checkRowList) {
  const { suggestedLanguageString, minSuggestedStarInteger } = getContributionSettingDict();
  const checkedAtByNameMap = new Map(checkRowList.map((checkRow) => [checkRow.full_name, checkRow.checked_at]));
  const getCheckedAtString = (fullNameString) => checkedAtByNameMap.get(fullNameString) ?? "";
  // Never looked at first, the most starred of them first; then those looked at longest ago.
  return (await getKnownProjectNameList(workerEnvironment, suggestedLanguageString, minSuggestedStarInteger)).sort((firstNameString, secondNameString) => getCheckedAtString(firstNameString).localeCompare(getCheckedAtString(secondNameString)));
}

async function getProjectWithNewIssuesDict(workerEnvironment, fullNameString) {
  const projectDict = await getProjectDict(workerEnvironment, fullNameString);
  const { results: ownIssueRowList } = await workerEnvironment.DB.prepare(OWN_ISSUE_QUERY_STRING).bind(fullNameString).all();
  const ownIssueIntegerList = ownIssueRowList.map(({ issue_number: issueInteger }) => issueInteger);
  return { ...projectDict, issueDictList: projectDict.issueDictList.filter(({ number: issueInteger }) => !ownIssueIntegerList.includes(issueInteger)) };
}

async function getCountedAssessmentDict(workerEnvironment, projectDict, instructionString) {
  const { assessmentDict, usage } = await getAssessmentDict(workerEnvironment, projectDict, instructionString);
  await addSearchCost(workerEnvironment, usage);
  return assessmentDict;
}

async function addSearchCost(workerEnvironment, usage) {
  await workerEnvironment.DB.prepare("INSERT INTO contribution_search_cost (created_at, microdollar) VALUES (?, ?)").bind(new Date().toISOString(), usage.cost_microdollar).run();
  await addTokenUsage(workerEnvironment, CONTRIBUTION_STREAM_STRING, usage.model, usage);
}
