// The panel's suggestions: say what to look for, find new ones, and start or dismiss one; and the switch that lets a repo's issues be picked automatically.
import { getJsonResponse } from "../account/http_response.js";
import { setAutoPick } from "./auto_pick.js";
import { getSpendDict, getSpendRefusalString } from "./contribution_budget.js";
import { getAdminHandler, getBodyDict, getErrorResponse } from "./panel_request.js";
import { getFoundSuggestionCountDict } from "./suggestion_finder.js";
import { setInstructionString } from "./suggestion_instruction.js";
import { getStartedSuggestionDict, setSuggestionStatus } from "./suggestion_start.js";

export const SUGGESTION_ROUTE_HANDLER_DICT = {
  "POST /api/cp/suggestions": getAdminHandler(postSuggestionsResponse),
  "POST /api/cp/suggestion": getAdminHandler(postSuggestionResponse),
  "PUT /api/cp/instruction": getAdminHandler(putInstructionResponse),
  "PUT /api/cp/auto-pick": getAdminHandler(putAutoPickResponse),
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
  if (!isStarted) await setSuggestionStatus(workerEnvironment, suggestionRow.id, "dismissed");
  const { refusalString } = isStarted ? await getStartedSuggestionDict(workerEnvironment, suggestionRow) : {};
  return refusalString ? getErrorResponse(refusalString, 409) : new Response(null, { status: 204 });
}

async function putInstructionResponse(request, workerEnvironment) {
  const { instructionString } = await getBodyDict(request);
  if (typeof instructionString !== "string") return getErrorResponse("instructionString: a text.");
  try {
    await setInstructionString(workerEnvironment, instructionString);
  } catch (instructionError) {
    if (instructionError instanceof RangeError) return getErrorResponse(instructionError.message);
    throw instructionError;
  }
  return new Response(null, { status: 204 });
}

async function putAutoPickResponse(request, workerEnvironment) {
  const { repositoryIdInteger, isOn } = await getBodyDict(request);
  if (typeof isOn !== "boolean") return getErrorResponse("isOn: true or false.");
  const repositoryRow = await workerEnvironment.DB.prepare("SELECT id FROM contribution_repository WHERE id = ?").bind(repositoryIdInteger ?? 0).first();
  if (!repositoryRow) return getErrorResponse("No such repo.", 404);
  await setAutoPick(workerEnvironment, repositoryRow.id, isOn);
  return new Response(null, { status: 204 });
}
