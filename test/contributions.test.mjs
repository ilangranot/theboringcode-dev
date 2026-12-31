// The open source contributions from /cp to a decision: who may do what, the limits of contributions.json, and the way to Claude, with stand-ins for GitHub's signature and Amazon Bedrock.
import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");
const { getRunnerResponse } = await import("../src/contributions/runner_routes.js");
const { getControlPanelPageResponse } = await import("../src/contributions/control_panel_page.js");
const { getContributionSettingDict } = await import("../src/contributions/contribution_settings.js");

const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const AGENT_CALL_PATH_STRING = "/api/runner/bedrock/model/global.anthropic.claude-sonnet-5-6/invoke-with-response-stream";
const REPOSITORY_DICT = { fullNameString: "acme/shop", imageString: "node:24", setupCommandString: "npm ci", testCommandString: "npm test", policyUrlString: "https://github.com/acme/shop/blob/main/CONTRIBUTING.md", isAiWelcome: true };
const AGENT_ANSWER_DICT = { id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-6", stop_reason: "tool_use", stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 200 },
  content: [{ type: "thinking", thinking: "Hm.", signature: "c2ln" }, { type: "text", text: "I’ll fix it ✓" }, { type: "tool_use", id: "tool_1", name: "Edit", input: { file_path: "cart.js" } }] };
const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
const testWorkerEnvironment = { DB: testDatabaseBinding, OWNER_USER_ID: "1", SITE_ORIGIN: SITE_ORIGIN_STRING, MCP_ORIGIN: "https://mcp.theboringcode.dev", BEDROCK_API_KEY: "real-key", STATS_API_TOKEN: "grafana-token",
  ASSETS: { fetch: async (request) => new Response(new URL(request.url).pathname) } };
const settingDict = getContributionSettingDict();
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const publicKeyDict = { ...await crypto.subtle.exportKey("jwk", publicKey), kid: "test-key" };
const bedrockRequestDictList = [];
let verdictDict = { reasonString: "ALPHA is smaller than BETA.", alphaScoreInteger: 8, betaScoreInteger: 5, preferredString: "ALPHA" };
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
  const isTbcAlpha = bedrockRequestDictList.at(-1).bodyString.indexOf("diff without") > bedrockRequestDictList.at(-1).bodyString.indexOf("diff with\\n");
  assert.equal(contributionRow.preferred_arm, isTbcAlpha ? "with_tbc" : "without_tbc");
  assert.equal(contributionRow.judge_score_with_tbc, isTbcAlpha ? 8 : 5);
  assert.doesNotMatch(contributionRow.judge_reason, /ALPHA|BETA/);
  assert.doesNotMatch(bedrockRequestDictList.at(-1).bodyString, /TBC|theboringcode/i);
  assert.ok(contributionRow.judge_microdollar > 0);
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

function getPanelResponse(methodString, pathString, bodyDict, cookieString = ownerCookieString) {
  return getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}/api/cp${pathString}`, { method: methodString, headers: { Origin: SITE_ORIGIN_STRING, Cookie: cookieString }, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), testWorkerEnvironment, {});
}

async function getSignedUpCookieString(usernameString) {
  const signupResponse = await getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}/api/signup`, { method: "POST", headers: { Origin: SITE_ORIGIN_STRING }, body: JSON.stringify({ username: usernameString, password: "correct horse battery staple" }) }), testWorkerEnvironment, {});
  return signupResponse.headers.get("set-cookie").split(";")[0];
}

async function getStartedIdInteger(issueInteger) {
  const startResponse = await getPanelResponse("POST", "/contribution", { repositoryIdInteger: 1, issueInteger, issueTitleString: "Cart total is wrong", baseShaString: "a".repeat(40) });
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

function getFinishResponse({ runnerTokenString }, diffString) {
  return getRunnerApiResponse("/api/runner/finish", runnerTokenString, { isFinished: true, testBeforeString: "passed", testAfterString: "passed", diffString, summaryString: "Fixed.", tbcCallInteger: 1, addedLineInteger: 2, removedLineInteger: 1 });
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
  if (!urlString.startsWith("https://bedrock-runtime.")) return new Response("no such stand-in", { status: 500 });
  bedrockRequestDictList.push({ urlString, authorizationString: requestDict.headers.Authorization, bodyString: await new Response(requestDict.body).text() });
  if (urlString.includes("claude-sonnet-5-6")) return Response.json(AGENT_ANSWER_DICT);
  return verdictDict ? Response.json({ model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(verdictDict) }], usage: { input_tokens: 500, output_tokens: 50 } }) : new Response("busy", { status: 503 });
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
