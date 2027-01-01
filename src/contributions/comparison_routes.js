// The panel's comparison of two changes: make one again that has no rubric, and add what it taught to the Torah.
import { getSpendDict, getSpendRefusalString } from "./contribution_budget.js";
import { isComparedAgain } from "./contribution_outcome.js";
import { PRINCIPLE_LIST } from "./lesson_writer.js";
import { getAdminHandler, getBodyDict, getErrorResponse, getOwnerHandler } from "./panel_request.js";

const MAX_LINE_CHARACTER_INTEGER = 120;
const MAX_RULE_CHARACTER_INTEGER = 1200;

export const COMPARISON_ROUTE_HANDLER_DICT = {
  "POST /api/cp/comparison": getAdminHandler(postComparisonResponse),
  "POST /api/cp/lesson": getOwnerHandler(postLessonResponse),
};

async function postComparisonResponse(request, workerEnvironment) {
  const { contributionIdInteger } = await getBodyDict(request);
  const refusalString = getSpendRefusalString(await getSpendDict(workerEnvironment));
  if (refusalString) return getErrorResponse(refusalString, 409);
  if (!(await isComparedAgain(workerEnvironment, contributionIdInteger ?? 0))) return getErrorResponse("There is nothing to compare, or the judge didn't answer.", 409);
  return new Response(null, { status: 204 });
}

// scripts/contributions/teach_torah.mjs takes an approved lesson to the Torah's repo within the hour.
async function postLessonResponse(request, workerEnvironment) {
  const { contributionIdInteger, principleString, labelString = "", ruleString = "", problemString = "" } = await getBodyDict(request);
  if (!PRINCIPLE_LIST.includes(principleString)) return getErrorResponse(`Chapter: one of ${PRINCIPLE_LIST.join(", ")}.`);
  if (![labelString, problemString].every((lineString) => isTextFitting(lineString, MAX_LINE_CHARACTER_INTEGER)) || !/[a-z]/i.test(labelString)) return getErrorResponse(`The title and "when it is broken" need 1 to ${MAX_LINE_CHARACTER_INTEGER} characters each.`);
  if (!isTextFitting(ruleString, MAX_RULE_CHARACTER_INTEGER)) return getErrorResponse(`The rule needs 1 to ${MAX_RULE_CHARACTER_INTEGER} characters.`);
  const updateResult = await workerEnvironment.DB.prepare("UPDATE contribution_lesson SET principle = ?, label = ?, rule = ?, problem = ?, status = 'approved' WHERE contribution_id = ? AND status = 'suggested'")
    .bind(principleString, labelString.trim(), ruleString.trim(), problemString.trim(), contributionIdInteger ?? 0).run();
  return updateResult.meta.changes ? new Response(null, { status: 204 }) : getErrorResponse("It was added already.", 409);
}

function isTextFitting(textString, maxCharacterInteger) {
  return typeof textString === "string" && Boolean(textString.trim()) && textString.length <= maxCharacterInteger;
}
