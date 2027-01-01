// What becomes of a contribution once both of its sessions ended: compared and ready for a decision, or failed. A comparison also teaches a rule for the Torah.
import { addTokenUsage } from "../stats/token_usage.js";
import { CONTRIBUTION_STREAM_STRING } from "./bedrock_gateway.js";
import { setAutoApproval } from "./contribution_approval.js";
import { getVerdictDict } from "./contribution_judge.js";
import { getLessonDict } from "./lesson_writer.js";

const NO_VERDICT_DICT = { preferredArmString: null, scoreByArmDict: {} };

/**
 * Settles a contribution when none of its sessions is left to run; does nothing before that, or when another request already settles it.
 *
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY and ASSETS
 * @param {number} contributionIdInteger the contribution's id
 * @returns {Promise<void>}
 */
export async function setContributionOutcome(workerEnvironment, contributionIdInteger) {
  const contributionRow = await workerEnvironment.DB.prepare("UPDATE contribution SET status = 'judging' WHERE id = ?1 AND status = 'running' "
    + "AND NOT EXISTS (SELECT 1 FROM contribution_session WHERE contribution_id = ?1 AND status IN ('queued', 'running')) RETURNING *").bind(contributionIdInteger).first();
  if (!contributionRow) return;
  const { results: sessionRowList } = await workerEnvironment.DB.prepare("SELECT status, diff FROM contribution_session WHERE contribution_id = ?").bind(contributionIdInteger).all();
  const isComparable = sessionRowList.every(({ status }) => status === "finished");
  await setVerdict(workerEnvironment, contributionIdInteger, isComparable ? await getOutcomeVerdictDict(workerEnvironment, contributionIdInteger) : { ...NO_VERDICT_DICT, reasonString: "A session failed, so there is nothing to compare." });
  const isReady = isComparable && sessionRowList.some(({ diff }) => diff);
  await workerEnvironment.DB.prepare("UPDATE contribution SET status = ? WHERE id = ?").bind(isReady ? "ready" : "failed", contributionIdInteger).run();
  if (isReady) await setAutoApproval(workerEnvironment, contributionIdInteger);
}

/**
 * Compares a contribution's two changes again, when it has no rubric: it is from before there were any, or the judge didn't answer. What was decided stays.
 *
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY and ASSETS
 * @param {number} contributionIdInteger the contribution's id
 * @returns {Promise<boolean>} whether there is a new comparison
 */
export async function isComparedAgain(workerEnvironment, contributionIdInteger) {
  const contributionRow = await workerEnvironment.DB.prepare("SELECT 1 FROM contribution WHERE id = ? AND criterion_json IS NULL AND status NOT IN ('queued', 'running', 'judging', 'failed', 'stopped')").bind(contributionIdInteger).first();
  const verdictDict = contributionRow ? await getOutcomeVerdictDict(workerEnvironment, contributionIdInteger) : NO_VERDICT_DICT;
  if (verdictDict.criterionDictList) await setVerdict(workerEnvironment, contributionIdInteger, verdictDict);
  return Boolean(verdictDict.criterionDictList);
}

async function getOutcomeVerdictDict(workerEnvironment, contributionIdInteger) {
  const { results: sessionRowList } = await workerEnvironment.DB.prepare("SELECT arm, diff FROM contribution_session WHERE contribution_id = ?").bind(contributionIdInteger).all();
  const diffByArmDict = Object.fromEntries(sessionRowList.map(({ arm, diff }) => [arm, diff ?? ""]));
  const changedArmList = Object.keys(diffByArmDict).filter((armString) => diffByArmDict[armString]);
  if (!changedArmList.length) return { ...NO_VERDICT_DICT, reasonString: "Neither session changed anything." };
  if (changedArmList.length === 1) return { ...NO_VERDICT_DICT, preferredArmString: changedArmList[0], reasonString: "The other session changed nothing." };
  return getVerdictDict(workerEnvironment, await getIssueString(workerEnvironment, contributionIdInteger), diffByArmDict).catch((judgeError) => {
    console.error("contributions: judge:", judgeError.message);
    return { ...NO_VERDICT_DICT, reasonString: "The judge didn't answer; compare the two changes yourself." };
  });
}

async function setVerdict(workerEnvironment, contributionIdInteger, { preferredArmString, reasonString, scoreByArmDict, criterionDictList, usage: judgeUsageDict }) {
  await workerEnvironment.DB.prepare("UPDATE contribution SET preferred_arm = ?, judge_reason = ?, judge_score_with_tbc = ?, judge_score_without_tbc = ?, criterion_json = ? WHERE id = ?")
    .bind(preferredArmString, reasonString, scoreByArmDict.with_tbc ?? null, scoreByArmDict.without_tbc ?? null, criterionDictList ? JSON.stringify(criterionDictList) : null, contributionIdInteger).run();
  if (!criterionDictList) return;
  await addJudgeUsage(workerEnvironment, contributionIdInteger, judgeUsageDict);
  await setLesson(workerEnvironment, contributionIdInteger, { reasonString, criterionDictList }).catch((lessonError) => console.error("contributions: lesson:", lessonError.message));
}

async function setLesson(workerEnvironment, contributionIdInteger, verdictDict) {
  const { lessonDict, usage: judgeUsageDict } = await getLessonDict(workerEnvironment, await getIssueString(workerEnvironment, contributionIdInteger), verdictDict);
  await addJudgeUsage(workerEnvironment, contributionIdInteger, judgeUsageDict);
  await workerEnvironment.DB.prepare("INSERT INTO contribution_lesson (contribution_id, principle, label, rule, problem, status) VALUES (?, ?, ?, ?, ?, 'suggested') ON CONFLICT (contribution_id) DO NOTHING")
    .bind(contributionIdInteger, lessonDict.principleString, lessonDict.labelString, lessonDict.ruleString, lessonDict.problemString).run();
}

async function addJudgeUsage(workerEnvironment, contributionIdInteger, judgeUsageDict) {
  await workerEnvironment.DB.prepare("UPDATE contribution SET judge_microdollar = judge_microdollar + ? WHERE id = ?").bind(judgeUsageDict.cost_microdollar, contributionIdInteger).run();
  await addTokenUsage(workerEnvironment, CONTRIBUTION_STREAM_STRING, judgeUsageDict.model, judgeUsageDict);
}

async function getIssueString(workerEnvironment, contributionIdInteger) {
  const issueRow = await workerEnvironment.DB.prepare("SELECT full_name, issue_number, issue_title FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id WHERE contribution.id = ?").bind(contributionIdInteger).first();
  return `${issueRow.full_name}#${issueRow.issue_number}: ${issueRow.issue_title}`;
}
