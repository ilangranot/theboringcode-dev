// When a contribution may become a pull request: by the owner's click, or by itself while the owner's auto-approve switch is on.
import { getSpendDict } from "./contribution_budget.js";
import { getContributionSettingDict } from "./contribution_settings.js";

const CANDIDATE_QUERY_STRING = "SELECT repository_id, preferred_arm, is_human_review_required, diff, test_after, (SELECT COUNT(*) FROM contribution AS other WHERE other.repository_id = contribution.repository_id AND other.status IN ('approved', 'submitted')) AS open_count "
  + "FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id JOIN contribution_session ON contribution_id = contribution.id AND arm = 'with_tbc' WHERE contribution.id = ? AND contribution.status = 'ready'";

/**
 * Says why the change made with TBC can't be sent.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {number} contributionIdInteger the contribution's id
 * @returns {Promise<string>} the reason in plain words, or "" when the owner may approve it
 */
export async function getApprovalRefusalString(workerEnvironment, contributionIdInteger) {
  const candidateRow = await getCandidateRow(workerEnvironment, contributionIdInteger);
  if (!candidateRow) return "It isn't waiting for a decision.";
  if (!candidateRow.diff) return "The session with TBC changed nothing, so there is nothing to send.";
  return candidateRow.open_count >= getContributionSettingDict().maxOpenPullRequestInteger ? "This repo already has as many open pull requests from us as contributions.json allows." : "";
}

/**
 * Approves a contribution without the owner when their switch is on, its tests pass, the judge didn't prefer the other change, and the project doesn't ask for a person to review AI's work first.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {number} contributionIdInteger a contribution that just became ready
 * @returns {Promise<void>}
 */
export async function setAutoApproval(workerEnvironment, contributionIdInteger) {
  const { isAutoApproveOn } = await getSpendDict(workerEnvironment);
  if (!isAutoApproveOn || await getApprovalRefusalString(workerEnvironment, contributionIdInteger)) return;
  const { is_human_review_required: humanReviewInteger, preferred_arm: preferredArmString, test_after: testAfterString } = await getCandidateRow(workerEnvironment, contributionIdInteger);
  if (humanReviewInteger || preferredArmString === "without_tbc" || testAfterString !== "passed") return;
  await workerEnvironment.DB.prepare("UPDATE contribution SET status = 'approved', is_auto_approved = 1, decided_at = ? WHERE id = ? AND status = 'ready'").bind(new Date().toISOString(), contributionIdInteger).run();
}

function getCandidateRow(workerEnvironment, contributionIdInteger) {
  return workerEnvironment.DB.prepare(CANDIDATE_QUERY_STRING).bind(contributionIdInteger).first();
}
