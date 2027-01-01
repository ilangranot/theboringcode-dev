// Turns the contributions approved in /cp (by the owner, or by their auto-approve switch) into pull requests from their GitHub account (gh's sign-in on this Mac), brings back how far the earlier ones have come, and sends the answers the owner approved.
// Usage: node scripts/contributions/send_approved.mjs [production|staging]. Only an approved row is ever sent, never twice, and never when somebody else has a pull request for the issue. It runs every hour (npm run jobs:hourly).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WORK_FIELD_STRING, getTakenReasonString } from "../../src/contributions/issue_availability.js";
import { getRowList, getSqlString, runStatements } from "../shared/d1_query.mjs";
import { getCommandOutputString } from "../shared/shell_command.mjs";
import { setAnswerProgress } from "./maintainer_answer.mjs";
import { getMessageDictList } from "./pull_request_message.mjs";
import { PROGRESS_FIELD_STRING, getProgressDict } from "./pull_request_progress.mjs";
import { addSignedCommit } from "./signed_commit.mjs";

const environmentString = process.argv[2] ?? "production";
const STATUS_BY_PULL_REQUEST_STATE_DICT = { MERGED: "merged", CLOSED: "closed" };
const WAITING_QUERY_STRING = "SELECT contribution.id, contribution.status, full_name, base_branch, issue_number, issue_title, base_sha, is_auto_approved, model, summary, diff FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id "
  + "JOIN contribution_session ON contribution_id = contribution.id AND arm = 'with_tbc' WHERE contribution.status IN ('approved', 'ready')";
const SENT_QUERY_STRING = "SELECT contribution.id, pull_request_url, contribution_answer.status AS answer_status, last_message_at, draft FROM contribution LEFT JOIN contribution_answer ON contribution_id = contribution.id WHERE contribution.status = 'submitted' OR contribution_answer.status = 'approved'";
const ISSUE_QUERY_STRING = `query($ownerString: String!, $nameString: String!, $issueInteger: Int!) { repository(owner: $ownerString, name: $nameString) { issue(number: $issueInteger) { ${WORK_FIELD_STRING} } } }`;

for (const contributionRow of await getRowList(environmentString, WAITING_QUERY_STRING)) await settleContribution(contributionRow).catch(setFailure);
for (const contributionRow of await getRowList(environmentString, SENT_QUERY_STRING)) await setSentProgress(contributionRow).catch(setFailure);

async function settleContribution(contributionRow) {
  const loginString = await getLoginString();
  const branchString = `theboringcode-issue-${contributionRow.issue_number}`;
  // An earlier run may have opened it and stopped before saving its address.
  const isOpened = contributionRow.status === "approved" && Boolean(await getOpenedPullRequestUrlString(contributionRow.full_name, loginString, branchString));
  const takenReasonString = isOpened ? "" : await getIssueTakenReasonString(contributionRow, loginString);
  if (takenReasonString) return setContributionTaken(contributionRow, takenReasonString);
  if (contributionRow.status !== "approved") return;
  if (!isOpened) await openPullRequest(contributionRow, loginString, branchString);
  const pullRequestUrlString = await getOpenedPullRequestUrlString(contributionRow.full_name, loginString, branchString);
  if (!pullRequestUrlString) throw new Error(`GitHub doesn't list the pull request of ${contributionRow.full_name} ${branchString} yet; the next run saves it.`);
  await runStatements(environmentString, [`UPDATE contribution SET status = 'submitted', pull_request_url = ${getSqlString(pullRequestUrlString)} WHERE id = ${contributionRow.id}`]);
  console.log(`sent: ${pullRequestUrlString}`);
}

async function setSentProgress(contributionRow) {
  const messageDictList = await getMessageDictList(contributionRow.pull_request_url, await getLoginString());
  await setPullRequestStatusAndProgress(contributionRow, messageDictList);
  await setAnswerProgress(environmentString, contributionRow, messageDictList);
}

async function getLoginString() {
  return JSON.parse(await getCommandOutputString("gh", ["api", "user"])).login;
}

async function getIssueTakenReasonString({ full_name: fullNameString, issue_number: issueInteger }, loginString) {
  const [ownerString, nameString] = fullNameString.split("/");
  const answerString = await getCommandOutputString("gh", ["api", "graphql", "-f", `query=${ISSUE_QUERY_STRING}`, "-f", `ownerString=${ownerString}`, "-f", `nameString=${nameString}`, "-F", `issueInteger=${issueInteger}`]);
  return getTakenReasonString(JSON.parse(answerString).data.repository.issue, loginString);
}

async function setContributionTaken({ id: contributionIdInteger, full_name: fullNameString, issue_number: issueInteger }, takenReasonString) {
  await runStatements(environmentString, [`UPDATE contribution SET status = 'taken', taken_reason = ${getSqlString(takenReasonString)} WHERE id = ${contributionIdInteger} AND status IN ('approved', 'ready')`]);
  console.log(`not sent: ${fullNameString}#${issueInteger}: ${takenReasonString}`);
}

async function getOpenedPullRequestUrlString(fullNameString, loginString, branchString) {
  return (await getCommandOutputString("gh", ["pr", "list", "--repo", fullNameString, "--author", loginString, "--head", branchString, "--state", "all", "--json", "url", "--jq", ".[0].url // empty"])).trim();
}

async function openPullRequest(contributionRow, loginString, branchString) {
  const { full_name: fullNameString, base_branch: baseBranchString, issue_number: issueInteger, issue_title: issueTitleString, base_sha: baseShaString, diff: diffString } = contributionRow;
  const directoryString = await mkdtemp(join(tmpdir(), "contribution-"));
  try {
    await getCommandOutputString("gh", ["repo", "fork", fullNameString, "--clone=false"]);
    await getCommandOutputString("gh", ["repo", "clone", fullNameString, directoryString]);
    await getCommandOutputString("git", ["-C", directoryString, "-c", "core.hooksPath=/dev/null", "checkout", "-q", "--detach", baseShaString]);
    await addSignedCommit({ directoryString, forkFullNameString: `${loginString}/${fullNameString.split("/")[1]}`, branchString, baseShaString, diffString, messageString: `${issueTitleString} (#${issueInteger})` });
    await getCommandOutputString("gh", ["pr", "create", "--repo", fullNameString, "--head", `${loginString}:${branchString}`, "--title", issueTitleString, "--body", getPullRequestBodyString(contributionRow),
      ...(baseBranchString ? ["--base", baseBranchString] : [])]);
  } finally {
    await rm(directoryString, { recursive: true, force: true });
  }
}

async function setPullRequestStatusAndProgress({ id: contributionIdInteger, pull_request_url: pullRequestUrlString }, messageDictList) {
  const pullRequestDict = JSON.parse(await getCommandOutputString("gh", ["pr", "view", pullRequestUrlString, "--json", PROGRESS_FIELD_STRING]));
  const statusString = STATUS_BY_PULL_REQUEST_STATE_DICT[pullRequestDict.state] ?? "submitted";
  await runStatements(environmentString, [`UPDATE contribution SET status = '${statusString}', progress_json = ${getSqlString(JSON.stringify(getProgressDict(pullRequestDict, messageDictList)))}, progress_at = '${new Date().toISOString()}' WHERE id = ${contributionIdInteger}`]);
  console.log(`${statusString}: ${pullRequestUrlString}`);
}

function setFailure(sendError) {
  console.error(sendError.message);
  process.exitCode = 1;
}

function getPullRequestBodyString({ issue_number: issueInteger, summary: summaryString, model: modelString, is_auto_approved: autoApprovedInteger }) {
  const approvalString = autoApprovedInteger ? "It was sent automatically: no person reviewed it first." : "A person approved it before it was sent.";
  return `Fixes #${issueInteger}\n\n${summaryString}\n\n---\nWritten by an AI agent (Claude Code with ${modelString}, following the rules of https://theboringcode.dev). ${approvalString}`;
}
