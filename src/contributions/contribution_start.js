// Queues an issue for both sessions, if nobody works on it: not in its project, and not here.
import { isContributingSite } from "./contribution_settings.js";
import { getIssueStateDict } from "./github_graph.js";

const ARM_LIST = ["with_tbc", "without_tbc"];
const OWN_WORK_QUERY_STRING = "SELECT 1 FROM contribution WHERE repository_id = ? AND issue_number = ? AND status NOT IN ('stopped', 'failed')";

/**
 * Starts a contribution from the newest commit of the branch its project takes changes on.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET, OWNER_USER_ID and ENVIRONMENT_NAME
 * @param {{repositoryIdInteger: number, issueInteger: number, issueTitleString: string, setupCommandString?: string, testCommandString?: string}} issueDict the issue; its own commands, when the repo's don't fit
 * @returns {Promise<{idInteger?: number, refusalString?: string, isIssueTaken?: boolean}>} the contribution's id, or why it didn't start; isIssueTaken when it never will
 */
export async function getStartedContributionDict(workerEnvironment, { repositoryIdInteger, issueInteger, issueTitleString, setupCommandString = null, testCommandString = null }) {
  if (!isContributingSite(workerEnvironment)) return { refusalString: "Contributions run in production only." };
  const repositoryRow = await workerEnvironment.DB.prepare("SELECT full_name, base_branch FROM contribution_repository WHERE id = ?").bind(repositoryIdInteger ?? 0).first();
  if (!repositoryRow) return { refusalString: "No such repo." };
  if (await workerEnvironment.DB.prepare(OWN_WORK_QUERY_STRING).bind(repositoryIdInteger, issueInteger).first()) return { refusalString: "We already worked on this issue.", isIssueTaken: true };
  try {
    const { takenReasonString, baseShaString } = await getIssueStateDict(workerEnvironment, repositoryRow.full_name, issueInteger, repositoryRow.base_branch);
    if (takenReasonString) return { refusalString: takenReasonString, isIssueTaken: true };
    return { idInteger: await getQueuedIdInteger(workerEnvironment, [repositoryIdInteger, issueInteger, issueTitleString.trim().slice(0, 300), baseShaString, setupCommandString, testCommandString]) };
  } catch (githubError) {
    return { refusalString: githubError.message };
  }
}

async function getQueuedIdInteger(workerEnvironment, valueList) {
  const nowString = new Date().toISOString();
  const { id: contributionIdInteger } = await workerEnvironment.DB.prepare("INSERT INTO contribution (repository_id, issue_number, issue_title, base_sha, setup_command, test_command, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?) RETURNING id").bind(...valueList, nowString).first();
  await workerEnvironment.DB.batch(ARM_LIST.map((armString) => workerEnvironment.DB.prepare("INSERT INTO contribution_session (contribution_id, arm, status, created_at) VALUES (?, ?, 'queued', ?)").bind(contributionIdInteger, armString, nowString)));
  return contributionIdInteger;
}
