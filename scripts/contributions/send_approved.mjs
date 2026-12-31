// Turns the contributions the owner approved in /cp into pull requests from their GitHub account (gh's sign-in on this Mac), and brings back whether the maintainers merged the earlier ones.
// Usage: node scripts/contributions/send_approved.mjs [production|staging]. Only an approved row is ever sent, and running it again never sends one twice. It runs every hour (npm run jobs:hourly).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getRowList, getSqlString, runStatements } from "../shared/d1_query.mjs";
import { getCommandOutputString } from "../shared/shell_command.mjs";

const environmentString = process.argv[2] ?? "production";
const STATUS_BY_PULL_REQUEST_STATE_DICT = { MERGED: "merged", CLOSED: "closed" };
const APPROVED_QUERY_STRING = "SELECT contribution.id, full_name, issue_number, issue_title, base_sha, summary, diff FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id "
  + "JOIN contribution_session ON contribution_id = contribution.id AND arm = 'with_tbc' WHERE contribution.status = 'approved'";

for (const contributionRow of await getRowList(environmentString, APPROVED_QUERY_STRING)) await sendContribution(contributionRow).catch(setFailure);
for (const { id, pull_request_url: pullRequestUrlString } of await getRowList(environmentString, "SELECT id, pull_request_url FROM contribution WHERE status = 'submitted'")) await setPullRequestStatus(id, pullRequestUrlString).catch(setFailure);

async function sendContribution(contributionRow) {
  const { id: accountIdInteger, login: loginString } = JSON.parse(await getCommandOutputString("gh", ["api", "user"]));
  const branchString = `theboringcode-issue-${contributionRow.issue_number}`;
  // An earlier run may have opened it and stopped before saving its address.
  if (!await getOpenedPullRequestUrlString(contributionRow.full_name, loginString, branchString)) await openPullRequest(contributionRow, accountIdInteger, loginString, branchString);
  const pullRequestUrlString = await getOpenedPullRequestUrlString(contributionRow.full_name, loginString, branchString);
  if (!pullRequestUrlString) throw new Error(`GitHub doesn't list the pull request of ${contributionRow.full_name} ${branchString} yet; the next run saves it.`);
  await runStatements(environmentString, [`UPDATE contribution SET status = 'submitted', pull_request_url = ${getSqlString(pullRequestUrlString)} WHERE id = ${contributionRow.id}`]);
  console.log(`sent: ${pullRequestUrlString}`);
}

async function getOpenedPullRequestUrlString(fullNameString, loginString, branchString) {
  return (await getCommandOutputString("gh", ["pr", "list", "--repo", fullNameString, "--author", loginString, "--head", branchString, "--state", "all", "--json", "url", "--jq", ".[0].url // empty"])).trim();
}

async function openPullRequest({ full_name: fullNameString, issue_number: issueInteger, issue_title: issueTitleString, base_sha: baseShaString, summary: summaryString, diff: diffString }, accountIdInteger, loginString, branchString) {
  const directoryString = await mkdtemp(join(tmpdir(), "contribution-"));
  const gitDirectoryArgumentList = ["-C", directoryString];
  try {
    await getCommandOutputString("gh", ["repo", "fork", fullNameString, "--clone=false"]);
    await getCommandOutputString("gh", ["repo", "clone", fullNameString, directoryString]);
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "checkout", "-q", "-b", branchString, baseShaString]);
    // The project's own hooks are someone else's code, so they don't run on this Mac. The commit carries GitHub's private address, not the owner's email.
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "apply", "--index", "-"], { inputString: diffString });
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "-c", "core.hooksPath=/dev/null", "-c", `user.email=${accountIdInteger}+${loginString}@users.noreply.github.com`, "commit", "-qm", `${issueTitleString} (#${issueInteger})`]);
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "-c", "core.hooksPath=/dev/null", "push", "-q", "--force", `https://github.com/${loginString}/${fullNameString.split("/")[1]}.git`, branchString]);
    await getCommandOutputString("gh", ["pr", "create", "--repo", fullNameString, "--head", `${loginString}:${branchString}`, "--title", issueTitleString, "--body", getPullRequestBodyString(issueInteger, summaryString)]);
  } finally {
    await rm(directoryString, { recursive: true, force: true });
  }
}

async function setPullRequestStatus(contributionIdInteger, pullRequestUrlString) {
  const { state: stateString } = JSON.parse(await getCommandOutputString("gh", ["pr", "view", pullRequestUrlString, "--json", "state"]));
  const statusString = STATUS_BY_PULL_REQUEST_STATE_DICT[stateString];
  if (!statusString) return;
  await runStatements(environmentString, [`UPDATE contribution SET status = '${statusString}' WHERE id = ${contributionIdInteger}`]);
  console.log(`${statusString}: ${pullRequestUrlString}`);
}

function setFailure(sendError) {
  console.error(sendError.message);
  process.exitCode = 1;
}

function getPullRequestBodyString(issueInteger, summaryString) {
  return `Fixes #${issueInteger}\n\n${summaryString}\n\n---\nWritten by an AI agent (Claude Code, following the rules of https://theboringcode.dev). A person read and approved the change before it was sent.`;
}
