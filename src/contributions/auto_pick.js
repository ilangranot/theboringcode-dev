// The repos whose switch in /cp is on: every hour, each one without work of ours under way gets one new issue. What happens to the result is decided as for any other contribution.
import { getSpendDict, getStartRefusalString } from "./contribution_budget.js";
import { setContributionSchema } from "./contribution_schema.js";
import { getDaysAgoString } from "./past_day.js";
import { REFUSAL_DAY_INTEGER, addFittingSuggestion } from "./suggestion_finder.js";
import { getInstructionString } from "./suggestion_instruction.js";
import { getStartedSuggestionDict, setSuggestionStatus } from "./suggestion_start.js";

// Reading a project costs money, so one without a fitting issue is read again the next day.
const EMPTY_REST_DAY_INTEGER = 1;
// A project we can't build, or whose maintainers said no, isn't tried again at once.
const FAILURE_REST_DAY_INTEGER = 7;
const DUE_QUERY_STRING = "SELECT id, full_name FROM contribution_repository WHERE is_auto_pick_on = 1 AND COALESCE(auto_pick_empty_at, '') < ?1 AND NOT EXISTS (SELECT 1 FROM contribution WHERE repository_id = contribution_repository.id "
  + "AND (status IN ('queued', 'running', 'judging', 'ready', 'approved', 'submitted') OR (status = 'failed' AND created_at > ?2) OR (status = 'closed' AND COALESCE(progress_at, created_at) > ?2))) "
  + "AND NOT EXISTS (SELECT 1 FROM contribution_check WHERE contribution_check.full_name = contribution_repository.full_name AND is_ai_welcome = 0 AND checked_at > ?3) ORDER BY id";

/**
 * Picks and queues one issue for each repo that is due, as long as the limits allow it.
 *
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY, KEY_ENCRYPTION_SECRET, OWNER_USER_ID and ENVIRONMENT_NAME
 * @returns {Promise<void>}
 */
export async function startAutoPickedContributions(workerEnvironment) {
  await setContributionSchema(workerEnvironment);
  const { results: repositoryRowList } = await workerEnvironment.DB.prepare(DUE_QUERY_STRING).bind(getDaysAgoString(EMPTY_REST_DAY_INTEGER), getDaysAgoString(FAILURE_REST_DAY_INTEGER), getDaysAgoString(REFUSAL_DAY_INTEGER)).all();
  for (const repositoryRow of repositoryRowList) {
    if (getStartRefusalString(await getSpendDict(workerEnvironment))) return;
    await startPickedIssue(workerEnvironment, repositoryRow).catch((pickError) => console.error("contributions: auto pick:", repositoryRow.full_name, pickError.message));
  }
}

/**
 * Switches a repo's automatic picking; switched on, it is due at the next hour.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {number} repositoryIdInteger the repo's id
 * @param {boolean} isOn the switch
 * @returns {Promise<void>}
 */
export async function setAutoPick(workerEnvironment, repositoryIdInteger, isOn) {
  await workerEnvironment.DB.prepare("UPDATE contribution_repository SET is_auto_pick_on = ?, auto_pick_empty_at = NULL WHERE id = ?").bind(isOn ? 1 : 0, repositoryIdInteger).run();
}

async function startPickedIssue(workerEnvironment, { id: repositoryIdInteger, full_name: fullNameString }) {
  if (!await getOpenSuggestionRow(workerEnvironment, fullNameString)) await addFittingSuggestion(workerEnvironment, fullNameString, await getInstructionString(workerEnvironment));
  const suggestionRow = await getOpenSuggestionRow(workerEnvironment, fullNameString);
  if (!suggestionRow) return setEmptyAtString(workerEnvironment, repositoryIdInteger, new Date().toISOString());
  const { refusalString, isIssueTaken } = await getStartedSuggestionDict(workerEnvironment, suggestionRow);
  if (isIssueTaken) return setSuggestionStatus(workerEnvironment, suggestionRow.id, "dismissed");
  if (refusalString) throw new Error(refusalString);
  await setEmptyAtString(workerEnvironment, repositoryIdInteger, null);
}

function getOpenSuggestionRow(workerEnvironment, fullNameString) {
  return workerEnvironment.DB.prepare("SELECT * FROM contribution_suggestion WHERE full_name = ? AND status = 'open' ORDER BY id LIMIT 1").bind(fullNameString).first();
}

async function setEmptyAtString(workerEnvironment, repositoryIdInteger, emptyAtString) {
  await workerEnvironment.DB.prepare("UPDATE contribution_repository SET auto_pick_empty_at = ? WHERE id = ?").bind(emptyAtString, repositoryIdInteger).run();
}
