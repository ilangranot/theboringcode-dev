// The open source contributions from /cp to a decision: who may do what, the limits of contributions.json, and the way to Claude, with stand-ins for GitHub's signature and Amazon Bedrock.
import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
mock.module("theboringcode-mcp/src/agent/torah_source.js", { namedExports: { getTorahMarkdownString: async () => "# The Torah", getMatchingRuleString: async () => "" } });
mock.module("../src/account/github_app.js", { namedExports: { ...await import("../src/account/github_app.js"), getUserAccessTokenString: async () => githubTokenString } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");
const { getRunnerResponse } = await import("../src/contributions/runner_routes.js");
const { addAnswerDrafts } = await import("../src/contributions/answer_draft.js");
const { startAutoPickedContributions } = await import("../src/contributions/auto_pick.js");
const { getControlPanelPageResponse } = await import("../src/contributions/control_panel_page.js");
const { getContributionSettingDict } = await import("../src/contributions/contribution_settings.js");

let githubTokenString = "owner-token";
const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const AGENT_CALL_PATH_STRING = "/api/runner/bedrock/model/global.anthropic.claude-sonnet-5-6/invoke-with-response-stream";
const REPOSITORY_DICT = { fullNameString: "acme/shop", imageString: "node:24", setupCommandString: "npm ci", testCommandString: "npm test", policyUrlString: "https://github.com/acme/shop/blob/main/CONTRIBUTING.md", isAiWelcome: true };
const AGENT_ANSWER_DICT = { id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-6", stop_reason: "tool_use", stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 200 },
  content: [{ type: "thinking", thinking: "Hm.", signature: "c2ln" }, { type: "text", text: "I’ll fix it ✓" }, { type: "tool_use", id: "tool_1", name: "Edit", input: { file_path: "cart.js" } }] };
const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
// As the live databases have it, without a default.
testDatabase.exec("CREATE TABLE contribution_control (id INTEGER PRIMARY KEY CHECK (id = 1), is_paused INTEGER NOT NULL, is_auto_approve_on INTEGER NOT NULL DEFAULT 0, suggestion_instruction TEXT)");
const testWorkerEnvironment = { DB: testDatabaseBinding, OWNER_USER_ID: "1", SITE_ORIGIN: SITE_ORIGIN_STRING, MCP_ORIGIN: "https://mcp.theboringcode.dev", BEDROCK_API_KEY: "real-key", STATS_API_TOKEN: "grafana-token",
  ASSETS: { fetch: async (request) => new Response(new URL(request.url).pathname) } };
const settingDict = getContributionSettingDict();
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const publicKeyDict = { ...await crypto.subtle.exportKey("jwk", publicKey), kid: "test-key" };
const bedrockRequestDictList = [];
const LESSON_DICT = { principleString: "standards", labelString: "Test the edge", ruleString: "Test the empty case.", problemString: "No test for an empty list" };
const FREE_ISSUE_DICT = { number: 50, title: "Total is off by one", bodyText: "It is.", createdAt: "2027-01-01T00:00:00Z", labels: { nodes: [{ name: "bug" }] }, comments: { nodes: [] }, state: "OPEN", assignees: { totalCount: 0 }, closedByPullRequestsReferences: { nodes: [] }, timelineItems: { nodes: [] } };
const TAKEN_ISSUE_DICT = { ...FREE_ISSUE_DICT, number: 51, timelineItems: { nodes: [{ source: {} }, { source: { url: "https://github.com/acme/shop/pull/52", state: "OPEN", author: { login: "somebody" } } }] } };
const ASSESSMENT_DICT = { isAiWelcomeBoolean: true, isHumanReviewRequiredBoolean: false, policySummaryString: "AI help is fine.", policyPathString: "CONTRIBUTING.md", issueInteger: 50, reasonString: "A clear bug.", imageString: "maven:3-eclipse-temurin-21",
  setupCommandString: "mvn -q install", testCommandString: "mvn -q test", baseBranchString: "dev" };
let assessmentByNameDict = {};
let isIssueTaken = false;
let pickedNameList = [];
let verdictDict = { reasonString: "ALPHA is smaller than BETA.", alphaScoreInteger: 8, betaScoreInteger: 5, preferredString: "ALPHA", criterionDictList: [{ criterionString: "Tested", alphaString: "ALPHA has a test.", betaString: "No test.", betterString: "ALPHA" }] };
mock.method(globalThis, "fetch", getStandInResponse);
after(() => mock.restoreAll());

const ownerCookieString = await getSignedUpCookieString("panel_owner");
const userCookieString = await getSignedUpCookieString("panel_user");

test("only admins open the panel and its API", async () => {
  assert.equal((await getPanelResponse("GET", "", null, "")).status, 401);
  assert.equal((await getPanelResponse("GET", "", null, userCookieString)).status, 403);
  assert.equal((await getPanelResponse("GET", "", null, ownerCookieString)).status, 200);
  const getPagePathString = async (cookieString) => (await getControlPanelPageResponse(new Request(`${SITE_ORIGIN_STRING}/cp`, { headers: { Cookie: cookieString } }), testWorkerEnvironment)).text();
  assert.equal(await getPagePathString(ownerCookieString), "/cp");
  assert.equal(await getPagePathString(userCookieString), "/not-found");
  assert.equal((await getControlPanelPageResponse(new Request(`${SITE_ORIGIN_STRING}/cp`), testWorkerEnvironment)).headers.get("location"), "/account");
});

test("a repo needs its AI policy checked, and commands and an image that make sense", async () => {
  for (const wrongDict of [{ isAiWelcome: false }, { policyUrlString: "" }, { fullNameString: "acme" }, { imageString: "node:24 --privileged" }, { testCommandString: " " }]) {
    assert.equal((await getPanelResponse("POST", "/repository", { ...REPOSITORY_DICT, ...wrongDict })).status, 400, JSON.stringify(wrongDict));
  }
  assert.equal((await getPanelResponse("POST", "/repository", REPOSITORY_DICT)).status, 204);
});

test("only our own workflow claims a session", async () => {
  await getStartedIdInteger(1);
  for (const wrongClaimDict of [{ repository: "acme/shop" }, { ref: "refs/heads/develop" }, { aud: "https://staging.theboringcode.dev" }, { exp: 1 }, { job_workflow_ref: "ilangranot/theboringcode-dev/.github/workflows/test.yml@refs/heads/main" }]) {
    assert.equal((await getClaimResponse(wrongClaimDict)).status, 401, JSON.stringify(wrongClaimDict));
  }
  const [headerString, claimString] = (await getGithubTokenString()).split(".");
  assert.equal((await getRunnerApiResponse("/api/runner/claim", `${headerString}.${claimString}.${btoa("made up")}`)).status, 401);
  setEverythingStopped();
});

test("an issue runs with and without TBC, its model calls are counted, and a blind judge compares the two", async () => {
  const contributionIdInteger = await getStartedIdInteger(2);
  const withTbcDict = await getClaimedSessionDict();
  const withoutTbcDict = await getClaimedSessionDict();
  assert.equal(withTbcDict.tbcMcpUrlString, "https://mcp.theboringcode.dev/mcp?notrack");
  assert.equal(withoutTbcDict.tbcMcpUrlString, null);

  assert.equal((await getAgentCallResponse(withTbcDict.modelTokenString)).status, 200);
  assert.equal(bedrockRequestDictList.at(-1).authorizationString, "Bearer real-key");
  const sessionRow = testDatabase.prepare("SELECT microdollar, token_count, call_count FROM contribution_session WHERE id = ?").get(withTbcDict.idInteger);
  assert.deepEqual({ ...sessionRow }, { microdollar: 1000 * 2 + 200 * 10, token_count: 1200, call_count: 1 });

  await getFinishResponse(withTbcDict, "diff with");
  assert.equal(getStatusString(contributionIdInteger), "running");
  await getFinishResponse(withoutTbcDict, "diff without");
  const contributionRow = testDatabase.prepare("SELECT * FROM contribution WHERE id = ?").get(contributionIdInteger);
  assert.equal(contributionRow.status, "ready");
  const { bodyString: judgeBodyString } = bedrockRequestDictList.at(-2);
  const isTbcAlpha = judgeBodyString.indexOf("diff without") > judgeBodyString.indexOf("diff with\\n");
  assert.equal(contributionRow.preferred_arm, isTbcAlpha ? "with_tbc" : "without_tbc");
  assert.equal(contributionRow.judge_score_with_tbc, isTbcAlpha ? 8 : 5);
  assert.doesNotMatch(contributionRow.judge_reason, /ALPHA|BETA/);
  assert.doesNotMatch(judgeBodyString, /TBC|theboringcode/i);
  assert.equal(contributionRow.judge_microdollar, 2 * (1000 * 4 + 200 * 20), "the verdict and the lesson");
  const betterArmString = isTbcAlpha ? "with_tbc" : "without_tbc";
  const [criterionDict] = JSON.parse(contributionRow.criterion_json);
  assert.deepEqual([criterionDict.betterArmString, criterionDict.textByArmDict[betterArmString]], [betterArmString, `${isTbcAlpha ? "[with TBC]" : "[without TBC]"} has a test.`]);
});

test("the agent gets a stream though our AWS user may only make plain calls", async () => {
  await getStartedIdInteger(6);
  const { modelTokenString } = await getClaimedSessionDict();
  const streamResponse = await getAgentCallResponse(modelTokenString);
  assert.ok(bedrockRequestDictList.at(-1).urlString.endsWith("/invoke"));
  const eventDictList = getStreamedEventDictList(Buffer.from(await streamResponse.arrayBuffer()));
  assert.deepEqual([eventDictList[0].type, eventDictList.at(-2).delta.stop_reason, eventDictList.at(-1).type], ["message_start", "tool_use", "message_stop"]);
  assert.deepEqual(eventDictList.filter(({ type }) => type === "content_block_delta").map(({ delta }) => delta.thinking ?? delta.signature ?? delta.text ?? JSON.parse(delta.partial_json)), ["Hm.", "c2ln", "I’ll fix it ✓", { file_path: "cart.js" }]);
  assert.deepEqual(await (await getAgentCallResponse(modelTokenString, AGENT_CALL_PATH_STRING.replace("-with-response-stream", ""))).json(), AGENT_ANSWER_DICT);
  testDatabase.exec("UPDATE contribution_session SET status = 'stopped' WHERE status IN ('queued', 'running'); UPDATE contribution SET status = 'stopped' WHERE issue_number = 6");
});

test("only the owner decides, once, and a repo gets no more open pull requests than allowed", async () => {
  const contributionIdInteger = testDatabase.prepare("SELECT id FROM contribution WHERE status = 'ready'").get().id;
  testDatabase.exec("UPDATE users SET is_admin = 1 WHERE id = 2");
  assert.equal((await getPanelResponse("POST", "/decision", { contributionIdInteger, isApproved: true }, userCookieString)).status, 403);
  assert.equal((await getPanelResponse("POST", "/decision", { contributionIdInteger, isApproved: true })).status, 204);
  assert.equal((await getPanelResponse("POST", "/decision", { contributionIdInteger, isApproved: true })).status, 409);
  testDatabase.exec(`INSERT INTO contribution (id, repository_id, issue_number, issue_title, base_sha, status, created_at) VALUES (900, 1, 9, 'x', '', 'ready', '')`);
  testDatabase.exec("INSERT INTO contribution_session (contribution_id, arm, status, created_at, diff) VALUES (900, 'with_tbc', 'finished', '', 'd')");
  assert.equal((await getPanelResponse("POST", "/decision", { contributionIdInteger: 900, isApproved: true })).status, 409);
  assert.equal((await getPanelResponse("POST", "/decision", { contributionIdInteger: 900, isApproved: false })).status, 204);
});

test("a session can't call another model, nor go on once it is stopped or its money is gone", async () => {
  const contributionIdInteger = await getStartedIdInteger(3);
  const { modelTokenString, runnerTokenString, idInteger } = await getClaimedSessionDict();
  assert.equal((await getAgentCallResponse(modelTokenString, AGENT_CALL_PATH_STRING.replace("sonnet-5-6", "opus-5-5"))).status, 403);
  assert.equal((await getAgentCallResponse(runnerTokenString)).status, 401);
  for (const limitDict of [{ sqlString: `UPDATE contribution_session SET microdollar = ${settingDict.maxSessionDollarNumber * 1e6} WHERE id = ${idInteger}`, reasonRegex: /session's budget/ },
    { sqlString: `UPDATE contribution_session SET microdollar = 0 WHERE id = ${idInteger}; UPDATE contribution SET judge_microdollar = ${settingDict.maxDailyDollarNumber * 1e6} WHERE id = 1`, reasonRegex: /Today's budget/ },
    { sqlString: `UPDATE contribution SET judge_microdollar = ${settingDict.maxTotalDollarNumber * 1e6} WHERE id = 1`, reasonRegex: /whole budget/ }]) {
    testDatabase.exec(limitDict.sqlString);
    const refusedResponse = await getAgentCallResponse(modelTokenString);
    assert.equal(refusedResponse.status, 403);
    assert.match(await refusedResponse.text(), limitDict.reasonRegex);
  }
  testDatabase.exec("UPDATE contribution SET judge_microdollar = 0");
  await getPanelResponse("PUT", "/pause", { isPaused: true });
  assert.match(await (await getAgentCallResponse(modelTokenString)).text(), /Paused/);
  assert.match((await (await getClaimResponse()).json()).reasonString, /Paused/);
  await getPanelResponse("PUT", "/pause", { isPaused: false });
  assert.equal((await getAgentCallResponse(modelTokenString)).status, 200);
  assert.equal((await getRunnerApiResponse("/api/runner/progress", runnerTokenString, { activityString: "Edit: cart.js" })).status, 200);

  assert.equal((await getPanelResponse("POST", "/stop", { contributionIdInteger })).status, 204);
  assert.equal((await getAgentCallResponse(modelTokenString)).status, 403);
  assert.equal((await getRunnerApiResponse("/api/runner/progress", runnerTokenString, {})).status, 401);
  assert.equal((await getFinishResponse({ runnerTokenString }, "late")).status, 401);
  assert.equal(getStatusString(contributionIdInteger), "stopped");
});

test("a runner that went silent fails its session, and a failed session is never compared", async () => {
  const contributionIdInteger = await getStartedIdInteger(4);
  const { idInteger } = await getClaimedSessionDict();
  await getFinishResponse(await getClaimedSessionDict(), "diff");
  testDatabase.exec(`UPDATE contribution_session SET seen_at = '2020-01-01' WHERE id = ${idInteger}`);
  await getClaimResponse();
  assert.equal(getStatusString(contributionIdInteger), "failed");
});

test("switched on, auto approval takes only a tested change that the judge didn't turn down, in a project that doesn't ask for a person", async () => {
  const getStatusAfterRunString = async (issueInteger, testAfterString) => {
    const contributionIdInteger = await getStartedIdInteger(issueInteger);
    for (const sessionDict of [await getClaimedSessionDict(), await getClaimedSessionDict()]) await getFinishResponse(sessionDict, "diff", testAfterString);
    return getStatusString(contributionIdInteger);
  };
  testDatabase.exec("UPDATE contribution SET status = 'merged' WHERE status IN ('approved', 'ready'); UPDATE contribution_repository SET is_human_review_required = 0; DELETE FROM contribution_session");
  verdictDict.preferredString = "tie";
  assert.equal(await getStatusAfterRunString(20), "ready", "off");
  assert.equal((await getPanelResponse("PUT", "/auto-approval", { isAutoApproveOn: true }, userCookieString)).status, 403);
  assert.equal((await getPanelResponse("PUT", "/auto-approval", { isAutoApproveOn: true })).status, 204);
  assert.equal(await getStatusAfterRunString(21, "failed"), "ready");
  testDatabase.exec("UPDATE contribution_repository SET is_human_review_required = 1");
  assert.equal(await getStatusAfterRunString(22), "ready");
  testDatabase.exec("UPDATE contribution_repository SET is_human_review_required = 0; DELETE FROM contribution_session");
  assert.equal(await getStatusAfterRunString(23), "approved");
  assert.equal(testDatabase.prepare("SELECT is_auto_approved FROM contribution WHERE issue_number = 23").get().is_auto_approved, 1);
  assert.equal(await getStatusAfterRunString(24), "ready", "one open pull request a repo");
  await getPanelResponse("PUT", "/auto-approval", { isAutoApproveOn: false });
  testDatabase.exec("DELETE FROM contribution_session WHERE contribution_id IN (SELECT id FROM contribution WHERE issue_number BETWEEN 20 AND 23); UPDATE contribution SET status = 'rejected' WHERE issue_number BETWEEN 20 AND 24");
});

test("an issue that somebody works on, or that we had already, doesn't start; nor does anything on staging", async () => {
  const getStartResponse = (workerEnvironment) => getPanelResponse("POST", "/contribution", { repositoryIdInteger: 1, issueInteger: 30, issueTitleString: "x" }, ownerCookieString, workerEnvironment);
  isIssueTaken = true;
  assert.match(await (await getStartResponse()).text(), /already has a pull request.*pull\/52/);
  isIssueTaken = false;
  githubTokenString = null;
  assert.match(await (await getStartResponse()).text(), /Connect GitHub/);
  githubTokenString = "owner-token";
  assert.match(await (await getStartResponse({ ...testWorkerEnvironment, ENVIRONMENT_NAME: "staging" })).text(), /production only/);
  assert.equal((await getPanelResponse("POST", "/suggestions", {}, ownerCookieString, { ...testWorkerEnvironment, ENVIRONMENT_NAME: "staging" })).status, 409);
  assert.equal((await getStartResponse()).status, 201);
  assert.match(await (await getStartResponse()).text(), /already worked/);
  setEverythingStopped();
});

test("the search suggests a free issue of a project that takes AI's work, and starting it uses its own commands and branch", async () => {
  assessmentByNameDict = { "big/one": ASSESSMENT_DICT, "big/no-ai": { ...ASSESSMENT_DICT, isAiWelcomeBoolean: false }, "big/taken": { ...ASSESSMENT_DICT, issueInteger: 51 } };
  assert.deepEqual(await (await getPanelResponse("POST", "/suggestions", {})).json(), { checkedInteger: 3, foundInteger: 1 });
  assert.ok(testDatabase.prepare("SELECT SUM(microdollar) AS microdollar FROM contribution_search_cost").get().microdollar > 0);
  const { suggestionRowList: [suggestionRow] } = await (await getPanelResponse("GET", "")).json();
  assert.deepEqual([suggestionRow.full_name, suggestionRow.issue_number, suggestionRow.policy_url], ["big/one", 50, "https://github.com/big/one/blob/main/CONTRIBUTING.md"]);
  assert.deepEqual(await (await getPanelResponse("POST", "/suggestions", {})).json(), { checkedInteger: 1, foundInteger: 0 }, "only the one that may have a free issue by now");
  assert.equal((await getPanelResponse("POST", "/suggestion", { suggestionIdInteger: suggestionRow.id, isStarted: true })).status, 204);
  assert.equal((await getPanelResponse("POST", "/suggestion", { suggestionIdInteger: suggestionRow.id, isStarted: false })).status, 409);
  const sessionDict = await getClaimedSessionDict();
  assert.deepEqual([sessionDict.fullNameString, sessionDict.testCommandString, sessionDict.baseShaString], ["big/one", "mvn -q test", "d".repeat(40)]);
  setEverythingStopped();
});

test("saved instructions choose the projects and reach the assessment, and names GitHub doesn't know are dropped", async () => {
  assert.equal((await getPanelResponse("PUT", "/instruction", { instructionString: 1 })).status, 400);
  assert.equal((await getPanelResponse("PUT", "/instruction", { instructionString: "x".repeat(10001) })).status, 400);
  assert.equal((await getPanelResponse("PUT", "/instruction", { instructionString: "Linters with strict tests. " })).status, 204);
  assert.equal((await (await getPanelResponse("GET", "")).json()).instructionString, "Linters with strict tests.");
  assessmentByNameDict = { "lint/tool": ASSESSMENT_DICT, "big/unasked": ASSESSMENT_DICT };
  pickedNameList = ["Lint/Tool", "made/up", "not a name"];
  bedrockRequestDictList.length = 0;
  assert.deepEqual(await (await getPanelResponse("POST", "/suggestions", {})).json(), { checkedInteger: 1, foundInteger: 1 });
  assert.match(bedrockRequestDictList[0].bodyString, /Leave out: [^"]*big\/no-ai/);
  assert.match(bedrockRequestDictList[1].bodyString, /owner_instructions>\\nLinters with strict tests/);
  assert.deepEqual(await (await getPanelResponse("POST", "/suggestions", {})).json(), { checkedInteger: 0, foundInteger: 0 }, "it has an open suggestion now");
});

test("a repo that is switched on gets one issue at a time, rests after a failure, and never gets an old issue again", async () => {
  const { id: repositoryIdInteger } = testDatabase.prepare("INSERT INTO contribution_repository (full_name, image, setup_command, test_command, policy_url, created_at) VALUES ('lint/tool', 'node:24', 'x', 'x', 'x', 'x') RETURNING id").get();
  const getStatusList = () => testDatabase.prepare("SELECT status FROM contribution WHERE repository_id = ? ORDER BY id").all(repositoryIdInteger).map(({ status }) => status);
  const setStatus = (statusString) => testDatabase.prepare("UPDATE contribution SET status = ? WHERE repository_id = ?").run(statusString, repositoryIdInteger);
  await startAutoPickedContributions(testWorkerEnvironment);
  assert.deepEqual(getStatusList(), [], "off at first");
  assert.equal((await getPanelResponse("PUT", "/auto-pick", { repositoryIdInteger, isOn: "yes" })).status, 400);
  assert.equal((await getPanelResponse("PUT", "/auto-pick", { repositoryIdInteger: 999, isOn: true })).status, 404);
  assert.equal((await getPanelResponse("PUT", "/auto-pick", { repositoryIdInteger, isOn: true })).status, 204);
  await startAutoPickedContributions({ ...testWorkerEnvironment, ENVIRONMENT_NAME: "staging" });
  assert.deepEqual(getStatusList(), [], "never on staging");
  githubTokenString = null;
  await startAutoPickedContributions(testWorkerEnvironment);
  githubTokenString = "owner-token";
  assert.deepEqual(getStatusList(), [], "GitHub was away, and the suggestion is still there");
  testDatabase.prepare("UPDATE contribution_repository SET auto_pick_empty_at = '2026-01-01' WHERE id = ?").run(repositoryIdInteger);
  for (let runInteger = 0; runInteger < 2; runInteger += 1) await startAutoPickedContributions(testWorkerEnvironment);
  assert.deepEqual(getStatusList(), ["queued"], "the open suggestion, once");
  const getEmptyAtString = () => testDatabase.prepare("SELECT auto_pick_empty_at FROM contribution_repository WHERE id = ?").get(repositoryIdInteger).auto_pick_empty_at;
  assert.equal(getEmptyAtString(), null, "a pick ends the note that nothing fits");
  for (const restingStatusString of ["ready", "submitted", "failed", "closed"]) {
    setStatus(restingStatusString);
    bedrockRequestDictList.length = 0;
    await startAutoPickedContributions(testWorkerEnvironment);
    assert.equal(bedrockRequestDictList.length, 0, restingStatusString);
  }
  setStatus("merged");
  await startAutoPickedContributions(testWorkerEnvironment);
  assert.deepEqual(getStatusList(), ["merged"], "its only free issue was ours already");
  assert.ok(getEmptyAtString());
  testDatabase.prepare("UPDATE contribution_repository SET auto_pick_empty_at = NULL WHERE id = ?").run(repositoryIdInteger);
  testDatabase.exec("UPDATE contribution_check SET is_ai_welcome = 0 WHERE full_name = 'lint/tool'");
  await startAutoPickedContributions(testWorkerEnvironment);
  assert.equal(getEmptyAtString(), null, "a project that turned AI away isn't read again");
  await getPanelResponse("PUT", "/auto-pick", { repositoryIdInteger, isOn: false });
  setEverythingStopped();
});

test("the owner edits the rule a comparison taught and adds it to the Torah, once", async () => {
  const { contribution_id: contributionIdInteger } = testDatabase.prepare("SELECT contribution_id FROM contribution_lesson LIMIT 1").get();
  const lessonDict = { contributionIdInteger, ...LESSON_DICT, ruleString: "Always test the empty case." };
  assert.equal((await getPanelResponse("POST", "/lesson", lessonDict, userCookieString)).status, 403);
  for (const wrongDict of [{ principleString: "work_to_completion" }, { ruleString: " " }, { labelString: "42" }, { problemString: "x".repeat(200) }]) assert.equal((await getPanelResponse("POST", "/lesson", { ...lessonDict, ...wrongDict })).status, 400);
  assert.equal((await getPanelResponse("POST", "/lesson", lessonDict)).status, 204);
  assert.equal((await getPanelResponse("POST", "/lesson", lessonDict)).status, 409);
  const lessonRow = testDatabase.prepare("SELECT rule, status FROM contribution_lesson WHERE contribution_id = ?").get(contributionIdInteger);
  assert.deepEqual({ ...lessonRow }, { rule: "Always test the empty case.", status: "approved" });
});

test("messages on a pull request get a drafted answer, which only the owner sends, and only for the messages they saw", async () => {
  const contributionIdInteger = testDatabase.prepare("SELECT contribution_id FROM contribution_session WHERE arm = 'with_tbc' ORDER BY id LIMIT 1").get().contribution_id;
  const sendAnswer = (changeDict, cookieString) => getPanelResponse("POST", "/answer", { contributionIdInteger, lastMessageAtString: "2027-01-01T03:00:00Z", isApproved: true, answerString: " Edited. ", ...changeDict }, cookieString);
  const getAnswerRow = async () => (await (await getPanelResponse("GET", "")).json()).contributionList.find(({ id }) => id === contributionIdInteger).answerRow;
  testDatabase.prepare("UPDATE contribution_control SET is_auto_approve_on = 1").run();
  testDatabase.prepare("INSERT INTO contribution_answer (contribution_id, message_json, last_message_at, status) VALUES (?, ?, '2027-01-01T03:00:00Z', 'new')").run(contributionIdInteger, JSON.stringify([{ authorString: "maintainer", textString: "Why?" }]));
  await addAnswerDrafts({ ...testWorkerEnvironment, ENVIRONMENT_NAME: "staging" });
  assert.equal((await getAnswerRow()).status, "new", "staging drafts nothing");
  const costRowCountInteger = testDatabase.prepare("SELECT COUNT(*) AS cost_count FROM contribution_search_cost").get().cost_count;
  await addAnswerDrafts(testWorkerEnvironment);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS cost_count FROM contribution_search_cost").get().cost_count, costRowCountInteger + 1);
  const { status, draft, is_code_change_asked, messageDictList } = await getAnswerRow();
  assert.deepEqual([status, draft, is_code_change_asked, messageDictList[0].textString], ["drafted", "The loop ended one early.", 1, "Why?"]);
  assert.equal((await sendAnswer({}, userCookieString)).status, 403);
  assert.equal((await sendAnswer({ answerString: " " })).status, 400);
  assert.equal((await sendAnswer({ isApproved: "yes" })).status, 400);
  assert.equal((await sendAnswer({ lastMessageAtString: "2027-01-01T02:00:00Z" })).status, 409);
  assert.equal((await sendAnswer({})).status, 204);
  assert.equal((await sendAnswer({ isApproved: false })).status, 409);
  const answerRow = await getAnswerRow();
  assert.deepEqual([answerRow.status, answerRow.draft], ["approved", "Edited."]);
  testDatabase.prepare("UPDATE contribution_control SET is_auto_approve_on = 0").run();
});

test("a comparison without a rubric can be made again, and only then", async () => {
  const { id: contributionIdInteger } = testDatabase.prepare("SELECT contribution.id FROM contribution JOIN contribution_session ON contribution_id = contribution.id AND arm = 'without_tbc' AND diff IS NOT NULL WHERE issue_number = 24").get();
  assert.equal((await getPanelResponse("POST", "/comparison", { contributionIdInteger })).status, 409);
  testDatabase.exec(`UPDATE contribution SET status = 'rejected', criterion_json = NULL, judge_reason = 'old' WHERE id = ${contributionIdInteger}`);
  assert.equal((await getPanelResponse("POST", "/comparison", { contributionIdInteger })).status, 204);
  const contributionRow = testDatabase.prepare("SELECT status, criterion_json, judge_reason FROM contribution WHERE id = ?").get(contributionIdInteger);
  assert.equal(contributionRow.status, "rejected");
  assert.ok(contributionRow.criterion_json && contributionRow.judge_reason !== "old");
});

test("the judge failing leaves the contribution to the owner", async () => {
  verdictDict = null;
  const contributionIdInteger = await getStartedIdInteger(5);
  for (const sessionDict of [await getClaimedSessionDict(), await getClaimedSessionDict()]) await getFinishResponse(sessionDict, "diff");
  assert.equal(getStatusString(contributionIdInteger), "ready");
  assert.match(testDatabase.prepare("SELECT judge_reason FROM contribution WHERE id = ?").get(contributionIdInteger).judge_reason, /didn't answer/);
});

test("Grafana reads the contributions' tokens by day, stream and model, with its token only", async () => {
  const getUsageResponse = (tokenString) => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}/api/stats/token-usage?days=1`, { headers: { Authorization: `Bearer ${tokenString}` } }), testWorkerEnvironment, {});
  assert.equal((await getUsageResponse("wrong")).status, 401);
  const { rows: usageRowList } = await (await getUsageResponse("grafana-token")).json();
  assert.deepEqual(usageRowList.map(({ stream, model }) => [stream, model]), [["contributions", "claude-opus-5-5"], ["contributions", "claude-sonnet-5-6"]]);
  assert.equal(usageRowList[1].output_tokens, 200 * usageRowList[1].call_count);
});

function getPanelResponse(methodString, pathString, bodyDict, cookieString = ownerCookieString, workerEnvironment = testWorkerEnvironment) {
  return getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}/api/cp${pathString}`, { method: methodString, headers: { Origin: SITE_ORIGIN_STRING, Cookie: cookieString }, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), workerEnvironment, {});
}

async function getSignedUpCookieString(usernameString) {
  const signupResponse = await getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}/api/signup`, { method: "POST", headers: { Origin: SITE_ORIGIN_STRING }, body: JSON.stringify({ username: usernameString, password: "correct horse battery staple" }) }), testWorkerEnvironment, {});
  return signupResponse.headers.get("set-cookie").split(";")[0];
}

async function getStartedIdInteger(issueInteger) {
  const startResponse = await getPanelResponse("POST", "/contribution", { repositoryIdInteger: 1, issueInteger, issueTitleString: "Cart total is wrong" });
  return (await startResponse.json()).idInteger;
}

async function getRunnerApiResponse(pathString, tokenString, bodyDict = {}) {
  const waitList = [];
  const runnerResponse = await getRunnerResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, { method: "POST", headers: { Authorization: `Bearer ${tokenString}` }, body: JSON.stringify(bodyDict) }), testWorkerEnvironment, { waitUntil: (waitPromise) => waitList.push(waitPromise) });
  await Promise.all(waitList);
  return runnerResponse;
}

function getAgentCallResponse(tokenString, pathString = AGENT_CALL_PATH_STRING) {
  return getRunnerApiResponse(pathString, tokenString, { messages: [] });
}

async function getClaimResponse(claimDict) {
  return getRunnerApiResponse("/api/runner/claim", await getGithubTokenString(claimDict));
}

async function getClaimedSessionDict() {
  return (await (await getClaimResponse()).json()).sessionDict;
}

function getFinishResponse({ runnerTokenString }, diffString, testAfterString = "passed") {
  return getRunnerApiResponse("/api/runner/finish", runnerTokenString, { isFinished: true, testBeforeString: "passed", testAfterString, diffString, summaryString: "Fixed.", tbcCallInteger: 1, addedLineInteger: 2, removedLineInteger: 1 });
}

function getStatusString(contributionIdInteger) {
  return testDatabase.prepare("SELECT status FROM contribution WHERE id = ?").get(contributionIdInteger).status;
}

function setEverythingStopped() {
  testDatabase.exec("UPDATE contribution_session SET status = 'stopped'; UPDATE contribution SET status = 'stopped'");
}

async function getGithubTokenString(claimDict = {}) {
  const secondInteger = Math.floor(Date.now() / 1000);
  const expectedClaimDict = { iss: "https://token.actions.githubusercontent.com", aud: SITE_ORIGIN_STRING, exp: secondInteger + 300, nbf: secondInteger, repository: "ilangranot/theboringcode-dev", ref: "refs/heads/main",
    job_workflow_ref: "ilangranot/theboringcode-dev/.github/workflows/contribute.yml@refs/heads/main" };
  const signedPartList = [{ alg: "RS256", kid: "test-key" }, { ...expectedClaimDict, ...claimDict }].map((partDict) => Buffer.from(JSON.stringify(partDict)).toString("base64url"));
  const signedString = signedPartList.join(".");
  return `${signedString}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(signedString))).toString("base64url")}`;
}

async function getStandInResponse(requestUrl, requestDict) {
  const urlString = String(requestUrl);
  if (urlString.endsWith("/.well-known/jwks")) return Response.json({ keys: [publicKeyDict] });
  if (urlString === "https://api.github.com/graphql") return Response.json({ data: getGraphDict(JSON.parse(requestDict.body)) });
  if (!urlString.startsWith("https://bedrock-runtime.")) return new Response("no such stand-in", { status: 500 });
  const bodyString = await new Response(requestDict.body).text();
  bedrockRequestDictList.push({ urlString, authorizationString: requestDict.headers.Authorization, bodyString });
  if (bodyString.includes("You draft the answer")) return getTextResponse("claude-opus-5-5", { answerString: "The loop ended one early.", isCodeChangeAskedBoolean: true });
  if (bodyString.includes("You name open source projects")) return getTextResponse("claude-sonnet-5-6", { fullNameStringList: pickedNameList });
  if (bodyString.includes("You choose open source issues")) return getTextResponse("claude-sonnet-5-6", assessmentByNameDict[bodyString.match(/project name=\\"([^\\]+)/)[1]]);
  if (urlString.includes("claude-sonnet-5-6")) return Response.json(AGENT_ANSWER_DICT);
  if (!verdictDict) return new Response("busy", { status: 503 });
  return getTextResponse("claude-opus-5-5", bodyString.includes("<torah>") ? LESSON_DICT : verdictDict);
}

function getTextResponse(modelString, answerDict) {
  return Response.json({ model: modelString, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answerDict) }], usage: AGENT_ANSWER_DICT.usage });
}

function getGraphDict({ query: queryString, variables: variableDict }) {
  if (queryString.includes("search(")) return { search: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: Object.keys(assessmentByNameDict).filter((fullNameString) => !variableDict.searchString.includes("repo:") || variableDict.searchString.toLowerCase().includes(`repo:${fullNameString} `)).map((nameWithOwner) => ({ nameWithOwner })) } };
  const branchDict = { name: "main", target: { oid: "a".repeat(40) } };
  if (queryString.includes("issue(number")) return { repository: { isPrivate: false, ref: { target: { oid: "d".repeat(40) } }, defaultBranchRef: branchDict, issue: isIssueTaken ? TAKEN_ISSUE_DICT : FREE_ISSUE_DICT } };
  return { repository: { nameWithOwner: `${variableDict.ownerString}/${variableDict.nameString}`, stargazerCount: 9000, description: "", defaultBranchRef: branchDict, rootTree: { entries: [{ name: "pom.xml" }] }, file0: { text: "AI help is fine." }, issues: { nodes: [FREE_ISSUE_DICT, TAKEN_ISSUE_DICT] } } };
}

// Reads AWS's event stream the way its SDK does: lengths first, both checksums checked, Claude's event in base64 inside.
function getStreamedEventDictList(streamBuffer) {
  const eventDictList = [];
  for (let offsetInteger = 0; offsetInteger < streamBuffer.length;) {
    const lengthInteger = streamBuffer.readUInt32BE(offsetInteger);
    const eventBuffer = streamBuffer.subarray(offsetInteger, offsetInteger + lengthInteger);
    assert.equal(eventBuffer.readUInt32BE(8), crc32(eventBuffer.subarray(0, 8)));
    assert.equal(eventBuffer.readUInt32BE(lengthInteger - 4), crc32(eventBuffer.subarray(0, lengthInteger - 4)));
    const contentString = eventBuffer.subarray(12 + eventBuffer.readUInt32BE(4), lengthInteger - 4).toString();
    eventDictList.push(JSON.parse(Buffer.from(JSON.parse(contentString).bytes, "base64").toString()));
    offsetInteger += lengthInteger;
  }
  return eventDictList;
}
