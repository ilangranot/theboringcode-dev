// The answers to the people of a project, from their messages (scripts/contributions/maintainer_answer.mjs brings them) to the owner's decision. An answer's status: new, drafted, approved, sent or dismissed.
import { getDraftDict } from "./answer_writer.js";
import { addClaudeCost } from "./claude_cost.js";
import { getSpendDict, getSpendRefusalString } from "./contribution_budget.js";
import { setContributionSchema } from "./contribution_schema.js";

const NEW_QUERY_STRING = "SELECT contribution_answer.contribution_id, message_json, last_message_at, full_name, issue_number, issue_title, summary, diff FROM contribution_answer JOIN contribution ON contribution.id = contribution_answer.contribution_id "
  + "JOIN contribution_repository ON contribution_repository.id = repository_id JOIN contribution_session ON contribution_session.contribution_id = contribution.id AND arm = 'with_tbc' WHERE contribution_answer.status = 'new' ORDER BY last_message_at";

/**
 * Drafts an answer wherever new messages wait, as long as the limits allow it.
 *
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY and ENVIRONMENT_NAME
 * @returns {Promise<void>}
 */
export async function addAnswerDrafts(workerEnvironment) {
  await setContributionSchema(workerEnvironment);
  const { results: answerRowList } = await workerEnvironment.DB.prepare(NEW_QUERY_STRING).all();
  for (const answerRow of answerRowList) {
    if (getSpendRefusalString(await getSpendDict(workerEnvironment))) return;
    await addAnswerDraft(workerEnvironment, answerRow).catch((draftError) => console.error("contributions: answer:", answerRow.full_name, draftError.message));
  }
}

/**
 * Saves the owner's decision about the messages they saw.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {{contributionIdInteger: number, lastMessageAtString: string, isApproved: boolean, answerString: string}} decisionDict the answer as the owner left it, and the time of the last message they saw
 * @returns {Promise<void>}
 * @throws {RangeError} if a newer message came in, or it was decided already
 */
export async function setAnswerDecision(workerEnvironment, { contributionIdInteger, lastMessageAtString, isApproved, answerString }) {
  const updateResult = await workerEnvironment.DB.prepare("UPDATE contribution_answer SET status = ?, draft = ? WHERE contribution_id = ? AND last_message_at = ? AND status = 'drafted'")
    .bind(isApproved ? "approved" : "dismissed", answerString, contributionIdInteger, lastMessageAtString).run();
  if (!updateResult.meta.changes) throw new RangeError("Newer messages came in, or it was decided already. Reload the page.");
}

async function addAnswerDraft(workerEnvironment, answerRow) {
  const { answerString, isCodeChangeAskedBoolean, usage } = await getDraftDict(workerEnvironment, answerRow);
  await addClaudeCost(workerEnvironment, usage);
  // Newer messages may have come in meanwhile; they get their own draft.
  await workerEnvironment.DB.prepare("UPDATE contribution_answer SET draft = ?, is_code_change_asked = ?, status = 'drafted' WHERE contribution_id = ? AND last_message_at = ? AND status = 'new'")
    .bind(answerString.trim(), isCodeChangeAskedBoolean ? 1 : 0, answerRow.contribution_id, answerRow.last_message_at).run();
}
