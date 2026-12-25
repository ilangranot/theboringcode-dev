// Reads one Jira story for the agent as plain text, with the token and sites of the connection a user made on /account (the way github_pull_request.js reads a pull request).
import { ISSUE_KEY_REGEX } from "theboringcode-mcp/src/agent/issue_key.js";
import { getAccessTokenString } from "../account/jira_oauth.js";

const DESCRIPTION_LENGTH_INTEGER = 6000;
const COMMENT_LENGTH_INTEGER = 1000;
const COMMENT_COUNT_INTEGER = 5;
const BLOCK_NODE_TYPE_LIST = ["paragraph", "heading", "listItem", "codeBlock", "blockquote", "tableRow", "rule"];

/**
 * Reads one Jira story for a connected user, refreshing their tokens when needed (Atlassian rotates the refresh token on every use).
 * A dead connection (the refresh token was revoked or expired) is deleted.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET, ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET
 * @param {number} userIdInteger the signed-in user
 * @param {string} issueKeyString e.g. IC-26; with several sites, each is tried until one has it
 * @returns {Promise<string>} the key, summary, status, description (6,000 characters at most) and last 5 comments (1,000 each) as plain text; empty when the key is invalid, the user is not connected or the story is unreadable
 */
export async function getJiraIssueString(workerEnvironment, userIdInteger, issueKeyString) {
  if (!ISSUE_KEY_REGEX.test(issueKeyString)) return "";
  try {
    const connectionRow = await workerEnvironment.DB.prepare("SELECT * FROM jira_connection WHERE user_id = ?").bind(userIdInteger).first();
    const accessTokenString = connectionRow && await getAccessTokenString(workerEnvironment, userIdInteger, connectionRow);
    if (!accessTokenString) return "";
    for (const siteDict of JSON.parse(connectionRow.site_list_json)) {
      const jiraIssueResponse = await fetch(`https://api.atlassian.com/ex/jira/${siteDict.id}/rest/api/3/issue/${issueKeyString}?fields=summary,description,status,comment`, { headers: { Authorization: `Bearer ${accessTokenString}`, Accept: "application/json" } });
      if (jiraIssueResponse.ok) return getIssueString(issueKeyString, (await jiraIssueResponse.json()).fields);
    }
  } catch {
    // unreadable: the review goes on without the story
  }
  return "";
}

function getIssueString(issueKeyString, fieldDict) {
  const commentStringList = (fieldDict.comment?.comments ?? []).slice(-COMMENT_COUNT_INTEGER)
    .map((commentDict) => `- ${commentDict.author?.displayName ?? "unknown"}: ${getAdfString(commentDict.body, COMMENT_LENGTH_INTEGER)}`);
  return [`${issueKeyString}: ${fieldDict.summary}`, `Status: ${fieldDict.status?.name ?? "unknown"}`, `Description:\n${getAdfString(fieldDict.description, DESCRIPTION_LENGTH_INTEGER)}`,
    ...(commentStringList.length ? [`Last comments:\n${commentStringList.join("\n")}`] : [])].join("\n");
}

function getAdfString(nodeDict, lengthInteger) {
  return getAdfNodeString(nodeDict).trim().slice(0, lengthInteger);
}

function getAdfNodeString(nodeDict) {
  if (!nodeDict) return "";
  if (nodeDict.type === "text") return nodeDict.text;
  if (nodeDict.type === "hardBreak") return "\n";
  const childString = (nodeDict.content ?? []).map(getAdfNodeString).join("");
  return BLOCK_NODE_TYPE_LIST.includes(nodeDict.type) ? `${childString}\n` : childString;
}
