// The panel's suggestions: find new ones, and start or dismiss one.
import { getJsonResponse } from "../account/http_response.js";
import { getSpendDict, getSpendRefusalString } from "./contribution_budget.js";
import { getStartedContributionDict } from "./contribution_start.js";
import { getAdminHandler, getBodyDict, getErrorResponse } from "./panel_request.js";
import { getFoundSuggestionCountDict } from "./suggestion_finder.js";

export const SUGGESTION_ROUTE_HANDLER_DICT = {
  "POST /api/cp/suggestions": getAdminHandler(postSuggestionsResponse),
  "POST /api/cp/suggestion": getAdminHandler(postSuggestionResponse),
};

async function postSuggestionsResponse(_request, workerEnvironment) {
  const refusalString = getSpendRefusalString(await getSpendDict(workerEnvironment));
  if (refusalString) return getErrorResponse(refusalString, 409);
  return getFoundSuggestionCountDict(workerEnvironment).then(getJsonResponse, (githubError) => getErrorResponse(githubError.message, 502));
}

async function postSuggestionResponse(request, workerEnvironment) {
  const { suggestionIdInteger, isStarted } = await getBodyDict(request);
  if (typeof isStarted !== "boolean") return getErrorResponse("isStarted: true or false.");
  const suggestionRow = await workerEnvironment.DB.prepare("SELECT * FROM contribution_suggestion WHERE id = ? AND status = 'open'").bind(suggestionIdInteger ?? 0).first();
  if (!suggestionRow) return getErrorResponse("This suggestion is gone.", 409);
  const { refusalString } = isStarted ? await getSuggestedStartDict(workerEnvironment, suggestionRow) : {};
  if (refusalString) return getErrorResponse(refusalString, 409);
  await workerEnvironment.DB.prepare("UPDATE contribution_suggestion SET status = ? WHERE id = ?").bind(isStarted ? "started" : "dismissed", suggestionRow.id).run();
  return new Response(null, { status: 204 });
}

async function getSuggestedStartDict(workerEnvironment, suggestionRow) {
  const { id: repositoryIdInteger } = await workerEnvironment.DB.prepare("INSERT INTO contribution_repository (full_name, image, setup_command, test_command, policy_url, base_branch, is_human_review_required, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT (full_name) DO UPDATE SET image = excluded.image, policy_url = excluded.policy_url, base_branch = excluded.base_branch, is_human_review_required = excluded.is_human_review_required RETURNING id")
    .bind(suggestionRow.full_name, suggestionRow.image, suggestionRow.setup_command, suggestionRow.test_command, suggestionRow.policy_url, suggestionRow.base_branch, suggestionRow.is_human_review_required, new Date().toISOString()).first();
  return getStartedContributionDict(workerEnvironment, { repositoryIdInteger, issueInteger: suggestionRow.issue_number, issueTitleString: suggestionRow.issue_title, setupCommandString: suggestionRow.setup_command, testCommandString: suggestionRow.test_command });
}
