import assert from "node:assert/strict";
import { mock, test } from "node:test";

const CONTRIBUTION_ROW = { full_name: "maker/project", issue_number: 7, issue_title: "Fix it", base_sha: "abc", summary: "Fixed.", diff: "a diff" };
const CREATED_URL_STRING = "https://github.com/maker/project/pull/9";
let approvedRowList = [];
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
  assert.match(getCreateCommandList()[0], /--repo maker\/project --head owner:theboringcode-issue-7 .*Written by an AI agent/s);
  assert.ok(commandStringList.some((commandString) => commandString.includes("user.email=5+owner@users.noreply.github.com commit")), "the owner's email stays private");
  assert.deepEqual(statementStringList, [`UPDATE contribution SET status = 'submitted', pull_request_url = '${CREATED_URL_STRING}' WHERE id = 1`]);
});

test("one that an earlier run opened is not opened again, only saved", async () => {
  await runSender([{ id: 1, ...CONTRIBUTION_ROW }], { openedPullRequestUrlString: "https://github.com/maker/project/pull/8" });
  assert.equal(getCreateCommandList().length, 0);
  assert.match(statementStringList[0], /pull\/8/);
});

test("one that fails stays approved and doesn't stop the next", async () => {
  await runSender([{ id: 1, ...CONTRIBUTION_ROW, full_name: "gone/project" }, { id: 2, ...CONTRIBUTION_ROW }], { failingFullNameString: "gone/project" });
  assert.equal(process.exitCode, 1);
  process.exitCode = 0;
  assert.deepEqual(statementStringList.map((statementString) => statementString.at(-1)), ["2"]);
});

async function runSender(rowList, { openedPullRequestUrlString = "", failingFullNameString = "" } = {}) {
  [approvedRowList, openedUrlString, failingRepositoryFullNameString, commandStringList, statementStringList] = [rowList, openedPullRequestUrlString, failingFullNameString, [], []];
  await import(`../scripts/contributions/send_approved.mjs?run=${Math.random()}`);
}

function getCreateCommandList() {
  return commandStringList.filter((commandString) => commandString.startsWith("gh pr create"));
}
