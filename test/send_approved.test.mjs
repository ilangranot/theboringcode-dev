import assert from "node:assert/strict";
import { mock, test } from "node:test";

const CONTRIBUTION_ROW = { status: "approved", model: "claude-sonnet-5-6", is_auto_approved: 0, base_branch: null, full_name: "maker/project", issue_number: 7, issue_title: "Fix it", base_sha: "abc", summary: "Fixed.", diff: "a diff" };
const CREATED_URL_STRING = "https://github.com/maker/project/pull/9";
const OTHER_URL_STRING = "https://github.com/maker/project/pull/3";
const FINISHED_CHECK_DICT = { name: "build", status: "COMPLETED", conclusion: "SUCCESS" };
const PULL_REQUEST_DICT = { state: "OPEN", mergeable: "MERGEABLE", latestReviews: [], statusCheckRollup: [] };
let approvedRowList = [];
let submittedRowList = [];
let viewedPullRequestDict = PULL_REQUEST_DICT;
let pullRequestDictList = [];
let commentDictList = [];
let answerRowDict = {};
let openedUrlString = "";
let failingRepositoryFullNameString = "";
let commandStringList = [];
let sentTextStringList = [];
let statementStringList = [];
let signedCommitDictList = [];

mock.module("../scripts/shared/d1_query.mjs", { namedExports: {
  getRowList: async (environmentString, sqlString) => (sqlString.includes("IN ('approved'") ? approvedRowList : submittedRowList),
  getSqlString: (textString) => `'${textString}'`,
  runStatements: async (environmentString, sqlStringList) => { statementStringList.push(...sqlStringList); },
} });
mock.module("../scripts/contributions/signed_commit.mjs", { namedExports: { addSignedCommit: async (commitDict) => { signedCommitDictList.push(commitDict); } } });
mock.module("../scripts/shared/shell_command.mjs", { namedExports: { getCommandOutputString: async (programString, argumentList, { inputString } = {}) => {
  const commandString = `${programString} ${argumentList.join(" ")}`;
  commandStringList.push(commandString);
  if (inputString) sentTextStringList.push(inputString);
  if (failingRepositoryFullNameString && commandString.startsWith(`gh repo fork ${failingRepositoryFullNameString}`)) throw new Error("no such repo");
  if (commandString.startsWith("gh api user")) return JSON.stringify({ id: 5, login: "owner" });
  if (commandString.startsWith("gh api graphql")) return JSON.stringify({ data: { repository: { issue: { state: "OPEN", assignees: { totalCount: 0 }, closedByPullRequestsReferences: { nodes: [] }, timelineItems: { nodes: pullRequestDictList.map(({ isCrossRepository = false, ...source }) => ({ isCrossRepository, source })) } } } } });
  if (commandString.startsWith("gh api --paginate")) return JSON.stringify([commandString.includes("/issues/") ? commentDictList : []]);
  if (commandString.startsWith("gh pr view")) return JSON.stringify(viewedPullRequestDict);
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
  const [{ directoryString, ...commitDict }] = signedCommitDictList;
  assert.deepEqual(commitDict, { forkFullNameString: "owner/project", branchString: "theboringcode-issue-7", baseShaString: "abc", diffString: "a diff", messageString: "Fix it (#7)" });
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

test("a closed pull request, our own and another repo's leave it free, and one that nobody approved yet is not sent", async () => {
  const otherPullRequestDictList = [{ url: OTHER_URL_STRING, state: "CLOSED", author: { login: "somebody" } }, { url: CREATED_URL_STRING, state: "OPEN", author: { login: "owner" } }, { url: "https://github.com/other/tool/pull/140", state: "OPEN", author: { login: "somebody" }, isCrossRepository: true }, {}];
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

test("an open pull request's reviews, checks and replies are saved, and only maintainers count", async () => {
  const strangerAuthorDict = { authorAssociation: "NONE", author: { login: "stranger" } };
  const maintainerAuthorDict = { authorAssociation: "MEMBER", author: { login: "maintainer" } };
  commentDictList = [getCommentDict("stranger", "+1", "NONE"), getCommentDict("maintainer", "Thanks, looking.")];
  await runSenderOnSubmittedPullRequest({ latestReviews: [{ ...strangerAuthorDict, state: "APPROVED", body: "Nice" }], statusCheckRollup: [FINISHED_CHECK_DICT, { name: "slow", status: "IN_PROGRESS", conclusion: "" }, { context: "Vercel", state: "FAILURE" }] });
  assert.deepEqual(getSavedProgressDict(), { reviewString: "waiting", passedCheckInteger: 1, pendingCheckInteger: 1, failedCheckNameStringList: ["Vercel"], isConflicting: false, replyInteger: 1, lastReplyDict: { authorString: "maintainer", textString: "Thanks, looking." } });
  assert.match(statementStringList[0], /^UPDATE contribution SET status = 'submitted'/);
  const approvalDict = { ...maintainerAuthorDict, state: "APPROVED", body: "", submittedAt: "2027-01-01T02:00:00Z" };
  await runSenderOnSubmittedPullRequest({ latestReviews: [approvalDict] });
  assert.equal(getSavedProgressDict().reviewString, "approved");
  await runSenderOnSubmittedPullRequest({ latestReviews: [approvalDict, { ...approvalDict, state: "CHANGES_REQUESTED" }] });
  assert.equal(getSavedProgressDict().reviewString, "changes_requested");
  await runSenderOnSubmittedPullRequest({ state: "MERGED" });
  assert.match(statementStringList[0], /status = 'merged'/);
});

test("new messages of the project go to /cp, without bots and strangers, and wait there", async () => {
  commentDictList = [getCommentDict("maintainer", "Old", "MEMBER", 1), getCommentDict("owner", "Answered", "NONE", 2), getCommentDict("maintainer", "Why's that?", "CONTRIBUTOR", 3), getCommentDict("robot", "Checks failed", "MEMBER", 4, "Bot"), getCommentDict("stranger", "+1", "NONE", 5)];
  await runSenderOnSubmittedPullRequest({});
  assert.match(statementStringList[1], /^INSERT INTO contribution_answer .*VALUES \(1, '\[\{"authorString":"maintainer","textString":"Why's that\?".*'2027-01-01T03:00:00Z', 'new'\)/);
  assert.doesNotMatch(statementStringList[1], /Old|Checks failed|\+1/);
  for (const statusString of ["new", "drafted", "dismissed", "sent"]) {
    answerRowDict = { answer_status: statusString, last_message_at: "2027-01-01T03:00:00Z", draft: "Because." };
    await runSenderOnSubmittedPullRequest({});
    assert.deepEqual([statementStringList.length, sentTextStringList], [1, []], statusString);
  }
});

test("an approved answer goes out once, and never when a newer message came in", async () => {
  commentDictList = [getCommentDict("maintainer", "Why?", "MEMBER", 3)];
  answerRowDict = { answer_status: "approved", last_message_at: "2027-01-01T03:00:00Z", draft: "Because." };
  await runSenderOnSubmittedPullRequest({});
  assert.deepEqual(commandStringList.filter((commandString) => commandString.startsWith("gh pr comment")), [`gh pr comment ${CREATED_URL_STRING} --body-file -`]);
  assert.match(sentTextStringList[0], /^Because\.\n\n---\nDrafted by an AI agent .* A person approved it/);
  assert.match(statementStringList[1], /SET status = 'sent' WHERE contribution_id = 1$/);
  commentDictList.push(getCommentDict("owner", "Because.", "NONE", 4));
  await runSenderOnSubmittedPullRequest({});
  assert.deepEqual([sentTextStringList, statementStringList[1]], [[], "UPDATE contribution_answer SET status = 'sent' WHERE contribution_id = 1"]);
  commentDictList = [getCommentDict("maintainer", "Why?", "MEMBER", 3), getCommentDict("maintainer", "Never mind.", "MEMBER", 5)];
  await runSenderOnSubmittedPullRequest({});
  assert.deepEqual(sentTextStringList, []);
  assert.match(statementStringList[1], /Never mind.*'new'/);
});

function getCommentDict(loginString, bodyString, associationString = "MEMBER", hourInteger = 1, typeString = "User") {
  return { user: { login: loginString, type: typeString }, author_association: associationString, body: bodyString, created_at: `2027-01-01T0${hourInteger}:00:00Z` };
}

async function runSenderOnSubmittedPullRequest(pullRequestDict) {
  [submittedRowList, viewedPullRequestDict] = [[{ id: 1, pull_request_url: CREATED_URL_STRING, ...answerRowDict }], { ...PULL_REQUEST_DICT, ...pullRequestDict }];
  await runSender([]);
  submittedRowList = [];
}

function getSavedProgressDict() {
  return JSON.parse(statementStringList[0].match(/progress_json = '(.*)', progress_at/)[1]);
}

async function runSender(rowList, { openedPullRequestUrlString = "", failingFullNameString = "", otherPullRequestDictList = [] } = {}) {
  [approvedRowList, openedUrlString, failingRepositoryFullNameString, pullRequestDictList, commandStringList, statementStringList, signedCommitDictList, sentTextStringList] = [rowList, openedPullRequestUrlString, failingFullNameString, otherPullRequestDictList, [], [], [], []];
  await import(`../scripts/contributions/send_approved.mjs?run=${Math.random()}`);
}

function getCreateCommandList() {
  return commandStringList.filter((commandString) => commandString.startsWith("gh pr create"));
}
