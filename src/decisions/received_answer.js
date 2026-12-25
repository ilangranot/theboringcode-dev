// TBC's answer to one prompt, for the prompt's pane on /decisions. It is there for 30 days (src/session_log/received_prompt.js in theboringcode-mcp).
import { getReceivedPromptSchemaReadyPromise } from "theboringcode-mcp/src/session_log/received_prompt.js";

/**
 * Gets the answer TBC gave to a prompt.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {{sessionLogIdInteger: number, userIdInteger: number|null}} filterDict the prompt's session_log row, and whose it must be (null for anyone's)
 * @returns {Promise<string|null>} the answer, "" for a review without findings, null when none is kept or the prompt is someone else's
 */
export async function getReceivedAnswerString(workerEnvironment, { sessionLogIdInteger, userIdInteger }) {
  await getReceivedPromptSchemaReadyPromise(workerEnvironment);
  const answerRow = await workerEnvironment.DB.prepare("SELECT answer AS answerString FROM received_prompt WHERE session_log_id = ? AND (? IS NULL OR user_id = ?)").bind(sessionLogIdInteger, userIdInteger, userIdInteger).first();
  return answerRow?.answerString ?? null;
}
