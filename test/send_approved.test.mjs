import assert from "node:assert/strict";
import { mock, test } from "node:test";

const CONTRIBUTION_ROW = { status: "approved", model: "claude-sonnet-5-6", is_auto_approved: 0, base_branch: null, full_name: "maker/project", issue_number: 7, issue_title: "Fix it", base_sha: "abc", summary: "Fixed.", diff: "a diff" };
const CREATED_URL_STRING = "https://github.com/maker/project/pull/9";
const OTHER_URL_STRING = "https://github.com/maker/project/pull/3";
let approvedRowList = [];
let pullRequestDictList = [];
let openedUrlString = "";
let failingRepositoryFullNameString = "";
let commandStringList = [];
let statementStringList = [];

mock.module("../scripts/shared/d1_query.mjs", { namedExports: {
  getRowList: async (environmentString, sqlString) => (sqlString.includes("'approved'") ? approvedRowList : []),
  getSqlString: (textString) => `'${textString}'`,
  runStatements: async (environmentString, sqlStringList) => { statementStringList.push(...sqlStringList); },
} });
mock.module("../scripts/shared/shell_command.mjs", { namedExports: { getCommandOutputString: async (programString, argumentList) => {
  const commandString = `${programString} ${argumentList.join(" ")}`;
  commandStringList.push(commandString);
  if (failingRepositoryFullNameString && commandString.startsWith(`gh repo fork ${failingRepositoryFullNameString}`)) throw new Error("no such repo");
  if (commandString.startsWith("gh api user")) return JSON.stringify({ id: 5, login: "owner" });
  if (commandString.startsWith("gh api graphql")) return JSON.stringify({ data: { repository: { issue: { state: "OPEN", assignees: { totalCount: 0 }, closedByPullRequestsReferences: { nodes: [] }, timelineItems: { nodes: pullRequestDictList.map((source) => ({ source })) } } } } });
  if (commandString.startsWith("gh pr list")) return openedUrlString;
  if (commandString.startsWith("gh pr create")) openedUrlString = CREATED_URL_STRING;
  return "";
} } });

test("nothing approved: nothing is sent", async () => {
  await runSender([]);
  assert.deepEqual([commandStringList, statementStringList], [[], []]);
});

test("an approved contribution becomes a pull request, and its address is saved", async () => {
  await runSender([{ id: 1, ...CONTRIBUTION_ROW }]);
  assert.equal(getCreateCommandList().length, 1);
  assert.match(getCreateCommandList()[0], /--repo maker\/project --head owner:theboringcode-issue-7 .*Written by an AI agent .*claude-sonnet-5-6.* A person approved it before it was sent\.$/s);
  assert.ok(commandStringList.some((commandString) => commandString.includes("user.email=5+owner@users.noreply.github.com commit")), "the owner's email stays private");
  assert.deepEqual(statementStringList, [`UPDATE contribution SET status = 'submitted', pull_request_url = '${CREATED_URL_STRING}' WHERE id = 1`]);
});

test("one that an earlier run opened is not opened again, only saved", async () => {
  await runSender([{ id: 1, ...CONTRIBUTION_ROW }], { openedPullRequestUrlString: "https://github.com/maker/project/pull/8" });
  assert.equal(getCreateCommandList().length, 0);
  assert.match(statementStringList[0], /pull\/8/);
});

test("one sent automatically says so, and goes to the branch its project takes changes on", async () => {
  await runSender([{ id: 1, ...CONTRIBUTION_ROW, is_auto_approved: 1, base_branch: "dev" }]);
  assert.match(getCreateCommandList()[0], /no person reviewed it first\. --base dev$/);
});

test("an issue that somebody else has a pull request for is never sent, approved or not", async () => {
  for (const statusString of ["approved", "ready"]) {
    await runSender([{ id: 1, ...CONTRIBUTION_ROW, status: statusString }], { otherPullRequestDictList: [{ url: OTHER_URL_STRING, state: "OPEN", author: { login: "somebody" } }] });
    assert.equal(getCreateCommandList().length, 0);
    assert.match(statementStringList[0], /status = 'taken', taken_reason = '.*pull\/3'/);
  }
});

test("a closed pull request and our own leave it free, and one that nobody approved yet is not sent", async () => {
  const otherPullRequestDictList = [{ url: OTHER_URL_STRING, state: "CLOSED", author: { login: "somebody" } }, { url: CREATED_URL_STRING, state: "OPEN", author: { login: "owner" } }, {}];
  await runSender([{ id: 1, ...CONTRIBUTION_ROW }, { id: 2, ...CONTRIBUTION_ROW, status: "ready" }], { otherPullRequestDictList });
  assert.equal(getCreateCommandList().length, 1);
  assert.equal(statementStringList.length, 1);
});

test("one that fails stays approved and doesn't stop the next", async () => {
  await runSender([{ id: 1, ...CONTRIBUTION_ROW, full_name: "gone/project" }, { id: 2, ...CONTRIBUTION_ROW }], { failingFullNameString: "gone/project" });
  assert.equal(process.exitCode, 1);
  process.exitCode = 0;
  assert.deepEqual(statementStringList.map((statementString) => statementString.at(-1)), ["2"]);
});

async function runSender(rowList, { openedPullRequestUrlString = "", failingFullNameString = "", otherPullRequestDictList = [] } = {}) {
  [approvedRowList, openedUrlString, failingRepositoryFullNameString, pullRequestDictList, commandStringList, statementStringList] = [rowList, openedPullRequestUrlString, failingFullNameString, otherPullRequestDictList, [], []];
  await import(`../scripts/contributions/send_approved.mjs?run=${Math.random()}`);
}

function getCreateCommandList() {
  return commandStringList.filter((commandString) => commandString.startsWith("gh pr create"));
}
