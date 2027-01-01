// The panel's decision about a drafted answer. It reaches other projects in the owner's name, so it is the owner's alone, and no switch makes it for them.
import { setAnswerDecision } from "./answer_draft.js";
import { getBodyDict, getErrorResponse, getOwnerHandler } from "./panel_request.js";

const MAX_ANSWER_CHARACTER_INTEGER = 10000;

export const ANSWER_ROUTE_HANDLER_DICT = { "POST /api/cp/answer": getOwnerHandler(postAnswerResponse) };

async function postAnswerResponse(request, workerEnvironment) {
  const { contributionIdInteger = 0, lastMessageAtString = "", isApproved, answerString = "" } = await getBodyDict(request);
  if (typeof isApproved !== "boolean") return getErrorResponse("isApproved: true or false.");
  if (typeof answerString !== "string" || answerString.length > MAX_ANSWER_CHARACTER_INTEGER) return getErrorResponse(`The answer needs 1 to ${MAX_ANSWER_CHARACTER_INTEGER} characters.`);
  if (isApproved && !answerString.trim()) return getErrorResponse("Write an answer first.");
  try {
    await setAnswerDecision(workerEnvironment, { contributionIdInteger, lastMessageAtString, isApproved, answerString: answerString.trim() });
  } catch (decisionError) {
    if (decisionError instanceof RangeError) return getErrorResponse(decisionError.message, 409);
    throw decisionError;
  }
  return new Response(null, { status: 204 });
}
