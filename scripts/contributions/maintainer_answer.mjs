// Our answers on the pull requests we sent: new messages from a project go to /cp, where an answer is drafted, and an answer the owner approved there goes out from their GitHub account.
import { getSqlString, runStatements } from "../shared/d1_query.mjs";
import { getCommandOutputString } from "../shared/shell_command.mjs";
import { getUnansweredMessageDictList } from "./pull_request_message.mjs";

const FOOTER_STRING = "\n\n---\nDrafted by an AI agent (Claude Code). A person approved it before it was sent.";

/**
 * Takes one pull request's conversation a step further: saves new messages, or sends the approved answer. An answer that is older than the project's last message is never sent: that message gets a new draft.
 *
 * @param {string} environmentString "production" or "staging"
 * @param {{id: number, pull_request_url: string, answer_status: string|null, last_message_at: string|null, draft: string|null}} contributionRow the contribution and its answer's row
 * @param {object[]} messageDictList what getMessageDictList returned
 * @returns {Promise<void>}
 * @throws {Error} if GitHub or the database refuses
 */
export async function setAnswerProgress(environmentString, { id: contributionIdInteger, pull_request_url: pullRequestUrlString, answer_status: statusString, last_message_at: lastMessageAtString, draft: draftString }, messageDictList) {
  const unansweredMessageDictList = getUnansweredMessageDictList(messageDictList);
  const newestMessageAtString = unansweredMessageDictList.at(-1)?.sentAtString;
  if (!newestMessageAtString) return setOpenAnswerSent(environmentString, contributionIdInteger, statusString);
  if (newestMessageAtString !== lastMessageAtString) return addMessages(environmentString, contributionIdInteger, unansweredMessageDictList);
  if (statusString !== "approved") return;
  await getCommandOutputString("gh", ["pr", "comment", pullRequestUrlString, "--body-file", "-"], { inputString: `${draftString}${FOOTER_STRING}` });
  await setAnswerSent(environmentString, contributionIdInteger);
  console.log(`answered: ${pullRequestUrlString}`);
}

// We had the last word already: the owner answered on GitHub, or an earlier run stopped right after sending.
async function setOpenAnswerSent(environmentString, contributionIdInteger, statusString) {
  if (["new", "drafted", "approved"].includes(statusString)) await setAnswerSent(environmentString, contributionIdInteger);
}

async function setAnswerSent(environmentString, contributionIdInteger) {
  await runStatements(environmentString, [`UPDATE contribution_answer SET status = 'sent' WHERE contribution_id = ${contributionIdInteger}`]);
}

async function addMessages(environmentString, contributionIdInteger, messageDictList) {
  await runStatements(environmentString, [`INSERT INTO contribution_answer (contribution_id, message_json, last_message_at, status) VALUES (${contributionIdInteger}, ${getSqlString(JSON.stringify(messageDictList))}, ${getSqlString(messageDictList.at(-1).sentAtString)}, 'new') `
    + "ON CONFLICT (contribution_id) DO UPDATE SET message_json = excluded.message_json, last_message_at = excluded.last_message_at, draft = NULL, is_code_change_asked = 0, status = 'new'"]);
}
