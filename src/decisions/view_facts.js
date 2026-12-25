// The facts that explain an empty /decisions: when the graph went live, when the user last called, and how many of our own tests are listed elsewhere.
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";
import { PROMPT_CALL_CONDITION_STRING } from "./prompt_call.js";

/**
 * Gets the facts behind what the signed-in user sees, or doesn't.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {{id: number, created_at: string}} userRow the signed-in user
 * @param {string} startString the start of the period shown (ISO time), for the count of our own tests
 * @returns {Promise<{graphStartString: string|null, myCallInteger: number, myLastCallString: string|null, myCallSinceGraphInteger: number, testCallInteger: number}>}
 *   when the first call was decided by the graph, the user's own calls since they signed up, and our own signed-out test calls in the period
 */
export async function getViewFactDict(workerEnvironment, { id: userIdInteger, created_at: signUpString }, startString) {
  await getSchemaReadyPromise(workerEnvironment);
  const { graphStartString } = await workerEnvironment.DB.prepare("SELECT MIN(created_at) AS graphStartString FROM session_log WHERE graph_coverage IS NOT NULL").first();
  const myCallRow = await workerEnvironment.DB.prepare("SELECT COUNT(*) AS myCallInteger, MAX(created_at) AS myLastCallString, COALESCE(SUM(created_at >= ?), 0) AS myCallSinceGraphInteger "
    + `FROM session_log WHERE user_id = ? AND created_at >= ? AND ${PROMPT_CALL_CONDITION_STRING}`).bind(graphStartString, userIdInteger, signUpString).first();
  const testCallRow = await workerEnvironment.DB.prepare(`SELECT COUNT(*) AS testCallInteger FROM session_log WHERE is_notrack = 1 AND user_id IS NULL AND created_at >= ? AND ${PROMPT_CALL_CONDITION_STRING}`)
    .bind(startString).first();
  return { graphStartString, ...myCallRow, ...testCallRow };
}
