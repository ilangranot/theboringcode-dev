// What becomes of a contribution once both of its sessions ended: judged and ready for a decision, or failed.
import { addTokenUsage } from "../stats/token_usage.js";
import { CONTRIBUTION_STREAM_STRING } from "./bedrock_gateway.js";
import { getVerdictDict } from "./contribution_judge.js";

const NO_VERDICT_DICT = { preferredArmString: null, scoreByArmDict: {} };

/**
 * Settles a contribution when none of its sessions is left to run; does nothing before that, or when another request already settles it.
 *
 * @param {object} workerEnvironment Worker env with DB and BEDROCK_API_KEY
 * @param {number} contributionIdInteger the contribution's id
 * @returns {Promise<void>}
 */
export async function setContributionOutcome(workerEnvironment, contributionIdInteger) {
  const contributionRow = await workerEnvironment.DB.prepare("UPDATE contribution SET status = 'judging' WHERE id = ?1 AND status = 'running' "
    + "AND NOT EXISTS (SELECT 1 FROM contribution_session WHERE contribution_id = ?1 AND status IN ('queued', 'running')) RETURNING *").bind(contributionIdInteger).first();
  if (!contributionRow) return;
  const { results: sessionRowList } = await workerEnvironment.DB.prepare("SELECT arm, status, diff FROM contribution_session WHERE contribution_id = ?").bind(contributionIdInteger).all();
  const diffByArmDict = Object.fromEntries(sessionRowList.map(({ arm, diff }) => [arm, diff ?? ""]));
  const isComparable = sessionRowList.every(({ status }) => status === "finished");
  const verdictDict = isComparable ? await getOutcomeVerdictDict(workerEnvironment, contributionRow, diffByArmDict) : { ...NO_VERDICT_DICT, reasonString: "A session failed, so there is nothing to compare." };
  const isReady = isComparable && Object.values(diffByArmDict).some(Boolean);
  await workerEnvironment.DB.prepare("UPDATE contribution SET status = ?, preferred_arm = ?, judge_reason = ?, judge_score_with_tbc = ?, judge_score_without_tbc = ?, judge_microdollar = ? WHERE id = ?")
    .bind(isReady ? "ready" : "failed", verdictDict.preferredArmString, verdictDict.reasonString, verdictDict.scoreByArmDict.with_tbc ?? null, verdictDict.scoreByArmDict.without_tbc ?? null, verdictDict.usage?.cost_microdollar ?? 0, contributionIdInteger).run();
}

async function getOutcomeVerdictDict(workerEnvironment, contributionRow, diffByArmDict) {
  const changedArmList = Object.keys(diffByArmDict).filter((armString) => diffByArmDict[armString]);
  if (!changedArmList.length) return { ...NO_VERDICT_DICT, reasonString: "Neither session changed anything." };
  if (changedArmList.length === 1) return { ...NO_VERDICT_DICT, preferredArmString: changedArmList[0], reasonString: "The other session changed nothing." };
  try {
    const { full_name: fullNameString } = await workerEnvironment.DB.prepare("SELECT full_name FROM contribution_repository WHERE id = ?").bind(contributionRow.repository_id).first();
    const verdictDict = await getVerdictDict(workerEnvironment, `${fullNameString}#${contributionRow.issue_number}: ${contributionRow.issue_title}`, diffByArmDict);
    await addTokenUsage(workerEnvironment, CONTRIBUTION_STREAM_STRING, verdictDict.usage.model, verdictDict.usage);
    return verdictDict;
  } catch (judgeError) {
    console.error("contributions: judge:", judgeError.message);
    return { ...NO_VERDICT_DICT, reasonString: "The judge didn't answer; compare the two changes yourself." };
  }
}
