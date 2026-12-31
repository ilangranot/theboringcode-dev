// Turns the contributions the owner approved in /cp into pull requests from their GitHub account (gh's sign-in on this Mac), and brings back whether the maintainers merged the earlier ones.
// Usage: node scripts/contributions/send_approved.mjs [production|staging]. Only an approved row is ever sent.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getRowList, getSqlString, runStatements } from "../shared/d1_query.mjs";
import { getCommandOutputString } from "../shared/shell_command.mjs";

const environmentString = process.argv[2] ?? "production";
const STATUS_BY_PULL_REQUEST_STATE_DICT = { MERGED: "merged", CLOSED: "closed" };
const APPROVED_QUERY_STRING = "SELECT contribution.id, full_name, issue_number, issue_title, base_sha, summary, diff FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id "
  + "JOIN contribution_session ON contribution_id = contribution.id AND arm = 'with_tbc' WHERE contribution.status = 'approved'";

for (const contributionRow of await getRowList(environmentString, APPROVED_QUERY_STRING)) await sendPullRequest(contributionRow);
for (const { id, pull_request_url: pullRequestUrlString } of await getRowList(environmentString, "SELECT id, pull_request_url FROM contribution WHERE status = 'submitted'")) await setPullRequestStatus(id, pullRequestUrlString);

async function sendPullRequest({ id: contributionIdInteger, full_name: fullNameString, issue_number: issueInteger, issue_title: issueTitleString, base_sha: baseShaString, summary: summaryString, diff: diffString }) {
  const directoryString = await mkdtemp(join(tmpdir(), "contribution-"));
  const branchString = `fix-issue-${issueInteger}`;
  const gitDirectoryArgumentList = ["-C", directoryString];
  try {
    const loginString = (await getCommandOutputString("gh", ["api", "user", "--jq", ".login"])).trim();
    await getCommandOutputString("gh", ["repo", "fork", fullNameString, "--clone=false"]);
    await getCommandOutputString("gh", ["repo", "clone", fullNameString, directoryString]);
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "checkout", "-q", "-b", branchString, baseShaString]);
    // The project's own hooks are someone else's code, so they don't run on this Mac.
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "apply", "--index", "-"], { inputString: diffString });
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "-c", "core.hooksPath=/dev/null", "commit", "-qm", `${issueTitleString} (#${issueInteger})`]);
    await getCommandOutputString("git", [...gitDirectoryArgumentList, "-c", "core.hooksPath=/dev/null", "push", "-q", `https://github.com/${loginString}/${fullNameString.split("/")[1]}.git`, branchString]);
    const pullRequestUrlString = (await getCommandOutputString("gh", ["pr", "create", "--repo", fullNameString, "--head", `${loginString}:${branchString}`, "--title", issueTitleString, "--body", getPullRequestBodyString(issueInteger, summaryString)])).trim().split("\n").at(-1);
    await runStatements(environmentString, [`UPDATE contribution SET status = 'submitted', pull_request_url = ${getSqlString(pullRequestUrlString)} WHERE id = ${contributionIdInteger}`]);
    console.log(`sent: ${pullRequestUrlString}`);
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

function getPullRequestBodyString(issueInteger, summaryString) {
  return `Fixes #${issueInteger}\n\n${summaryString}\n\n---\nWritten by an AI agent (Claude Code, following the rules of https://theboringcode.dev). A person read and approved the change before it was sent.`;
}
