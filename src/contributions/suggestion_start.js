// Starts a suggested issue: saves its project as a repo with what the assessment found out, and queues the issue with its own commands.
import { getStartedContributionDict } from "./contribution_start.js";

/**
 * Starts a suggestion, and takes it off the list once it is queued.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET, OWNER_USER_ID and ENVIRONMENT_NAME
 * @param {object} suggestionRow the open suggestion's row
 * @returns {Promise<{idInteger?: number, refusalString?: string, isIssueTaken?: boolean}>} what getStartedContributionDict returned
 */
export async function getStartedSuggestionDict(workerEnvironment, suggestionRow) {
  const { id: repositoryIdInteger } = await workerEnvironment.DB.prepare("INSERT INTO contribution_repository (full_name, image, setup_command, test_command, policy_url, base_branch, is_human_review_required, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT (full_name) DO UPDATE SET image = excluded.image, policy_url = excluded.policy_url, base_branch = excluded.base_branch, is_human_review_required = excluded.is_human_review_required RETURNING id")
    .bind(suggestionRow.full_name, suggestionRow.image, suggestionRow.setup_command, suggestionRow.test_command, suggestionRow.policy_url, suggestionRow.base_branch, suggestionRow.is_human_review_required, new Date().toISOString()).first();
  const startedDict = await getStartedContributionDict(workerEnvironment, { repositoryIdInteger, issueInteger: suggestionRow.issue_number, issueTitleString: suggestionRow.issue_title, setupCommandString: suggestionRow.setup_command, testCommandString: suggestionRow.test_command });
  if (!startedDict.refusalString) await setSuggestionStatus(workerEnvironment, suggestionRow.id, "started");
  return startedDict;
}

/**
 * Takes a suggestion off the list.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {number} suggestionIdInteger the suggestion's id
 * @param {"started"|"dismissed"} statusString what became of it
 * @returns {Promise<void>}
 */
export async function setSuggestionStatus(workerEnvironment, suggestionIdInteger, statusString) {
  await workerEnvironment.DB.prepare("UPDATE contribution_suggestion SET status = ? WHERE id = ?").bind(statusString, suggestionIdInteger).run();
}
