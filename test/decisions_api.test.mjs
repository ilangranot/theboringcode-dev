// /api/decisions: a user sees and deletes only their own calls and gaps; only the owner sees everyone's.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { getValidTorahStore } from "theboringcode-mcp/scripts/ontology/torah_graph.mjs";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

const torahStore = await getValidTorahStore();
mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => torahStore } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");
const { getSchemaReadyPromise } = await import("theboringcode-mcp/src/session_log/session_log.js");
const { addDecisionGapRowList } = await import("theboringcode-mcp/src/decisions/decision_gap.js");
const { addReceivedPromptRow } = await import("theboringcode-mcp/src/session_log/received_prompt.js");

const PASSWORD_STRING = "correct horse battery staple";
const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
const testWorkerEnvironment = { DB: testDatabaseBinding, GRAPH_WALK: "on", OWNER_USER_ID: "1", SITE_ORIGIN: SITE_ORIGIN_STRING, KEY_ENCRYPTION_SECRET: "x".repeat(44) };
const getApiResponse = (pathString, methodString, bodyDict, cookieString = "") => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, {
  method: methodString, headers: { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString }, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), testWorkerEnvironment, {});
// The first account is the owner's.
const { cookieString: ownerCookieString, userIdInteger: ownerUserIdInteger } = await getSignedUpDict("gap_owner");

test("a user sees only their own calls and gaps, even with a reused id; only the owner sees everyone's; deleting the account deletes the gaps", async () => {
  const getDecisionsResponse = (queryString, cookieString) => getApiResponse(`/api/decisions${queryString}`, "GET", null, cookieString);
  assert.equal((await getDecisionsResponse("")).status, 401);
  const { cookieString, userIdInteger } = await getSignedUpDict("gap_user");
  assert.equal(String(ownerUserIdInteger), testWorkerEnvironment.OWNER_USER_ID);
  await addDecisionGapRowList(testWorkerEnvironment, { toolString: "review_code_changes", gapStringList: ["rare", "often", "often"], userIdInteger });
  await addDecisionGapRowList(testWorkerEnvironment, { toolString: "review_code_changes", gapStringList: ["someone else's"], userIdInteger: 999 });
  await getSchemaReadyPromise(testWorkerEnvironment);
  const insertCall = (createdAtString, callUserIdInteger, isNotrackInteger, decisionPathString) => testDatabase.prepare("INSERT INTO session_log (created_at, session_type, mcp_tool, user_id, is_notrack, graph_coverage, decision_path) VALUES (?, 'mcp', 'review_code_changes', ?, ?, 'covered', ?)")
    .run(createdAtString, callUserIdInteger, isNotrackInteger, decisionPathString);
  insertCall(new Date(Date.now() - 86400000).toISOString(), userIdInteger, 0, "before the sign-up");
  insertCall(new Date().toISOString(), userIdInteger, 1, "mine");
  insertCall(new Date().toISOString(), 999, 0, "someone else's");
  await addReceivedPromptRow(testWorkerEnvironment, { sessionLogIdInteger: testDatabase.prepare("SELECT id FROM session_log WHERE decision_path = 'mine'").get().id, createdAtString: new Date().toISOString(), userIdInteger, promptString: "my prompt" });
  const getPathList = ({ callRowList }) => callRowList.map(({ decisionPathString }) => decisionPathString);
  const mineDict = await (await getDecisionsResponse("", cookieString)).json();
  assert.deepEqual(mineDict.gapRowList.map(({ decisionString, callInteger }) => [decisionString, callInteger]), [["often", 2], ["rare", 1]]);
  assert.deepEqual([getPathList(mineDict), mineDict.isAdmin], [["mine"], false]);
  assert.equal(mineDict.callRowList[0].promptString, "my prompt");
  assert.ok(mineDict.treeDictList.length && mineDict.nodeDictList.some(({ idString }) => idString === "list_name"));
  assert.equal((await getDecisionsResponse("?scope=everyone", cookieString)).status, 403);
  assert.equal((await getDecisionsResponse("?days=9999", cookieString)).status, 400);
  assert.deepEqual(getPathList(await (await getDecisionsResponse("?scope=everyone", ownerCookieString)).json()), ["someone else's", "before the sign-up"]);
  assert.deepEqual(getPathList(await (await getDecisionsResponse("?scope=everyone&tests=1", ownerCookieString)).json()), ["someone else's", "mine", "before the sign-up"]);
  assert.equal((await getApiResponse("/api/account", "DELETE", null, cookieString)).status, 200);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM decision_gap WHERE user_id = ?").get(userIdInteger).rowCount, 0);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM decision_gap WHERE user_id = 999").get().rowCount, 1);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM received_prompt").get().rowCount, 0);
});

test("a user reads the answers to their own prompts only; the owner reads everyone's; deleting the memory deletes them", async () => {
  const getAnswerResponse = (idString, cookieString) => getApiResponse(`/api/decisions/answer?id=${idString}`, "GET", null, cookieString);
  const getAnswer = async (idString, cookieString) => (await (await getAnswerResponse(idString, cookieString)).json()).answerString;
  const { cookieString, userIdInteger } = await getSignedUpDict("answer_user");
  const addAnswer = (sessionLogIdInteger, promptUserIdInteger, answerString) => addReceivedPromptRow(testWorkerEnvironment, { sessionLogIdInteger, createdAtString: new Date().toISOString(), userIdInteger: promptUserIdInteger, promptString: "a prompt", answerString });
  await addAnswer(9001, userIdInteger, "my answer");
  await addAnswer(9002, null, "an anonymous caller's answer");
  await addAnswer(9003, userIdInteger, "");
  assert.deepEqual([(await getAnswerResponse("9001")).status, (await getAnswerResponse("1 OR 1", cookieString)).status], [401, 400]);
  assert.deepEqual(await Promise.all(["9001", "9002", "9003", "9999"].map((idString) => getAnswer(idString, cookieString))), ["my answer", null, "", null]);
  assert.equal(await getAnswer("9002", ownerCookieString), "an anonymous caller's answer");
  assert.equal((await getApiResponse("/api/memory", "DELETE", null, cookieString)).status, 204);
  assert.equal(await getAnswer("9001", ownerCookieString), null);
});

test("only the owner appoints admins; an admin sees everyone's calls but appoints nobody; taking it back works at once", async () => {
  const { cookieString: adminCookieString, userIdInteger: adminUserIdInteger } = await getSignedUpDict("new_admin");
  const { cookieString: userCookieString, userIdInteger } = await getSignedUpDict("plain_user");
  const getStatus = async (pathString, cookieString, methodString = "GET", bodyDict = null) => (await getApiResponse(pathString, methodString, bodyDict, cookieString)).status;
  const setAdmin = (cookieString, bodyDict) => getStatus("/api/admin", cookieString, "PUT", bodyDict);
  const getEveryoneStatusList = (cookieString) => Promise.all(["/api/decisions?scope=everyone", "/api/decisions/history?scope=everyone", "/api/decisions/visitor?key=anon:ffffffffffffffff"].map((pathString) => getStatus(pathString, cookieString)));
  const getRoleDict = async (cookieString) => { const { isAdmin, isOwner } = await (await getApiResponse("/api/me", "GET", null, cookieString)).json(); return { isAdmin, isOwner }; };
  assert.deepEqual([await setAdmin("", { userIdInteger, isAdmin: true }), await setAdmin(userCookieString, { userIdInteger, isAdmin: true })], [401, 403]);
  assert.deepEqual([await getEveryoneStatusList(adminCookieString), await getRoleDict(adminCookieString)], [[403, 403, 403], { isAdmin: false, isOwner: false }]);
  assert.equal(await setAdmin(ownerCookieString, { userIdInteger: adminUserIdInteger, isAdmin: true }), 204);
  assert.deepEqual([await getEveryoneStatusList(adminCookieString), await getRoleDict(adminCookieString)], [[200, 200, 404], { isAdmin: true, isOwner: false }]);
  assert.deepEqual([await setAdmin(adminCookieString, { userIdInteger, isAdmin: true }), await getStatus("/api/accounts", adminCookieString), await getStatus("/api/accounts")], [403, 403, 401]);
  const { accountList } = await (await getApiResponse("/api/accounts", "GET", null, ownerCookieString)).json();
  assert.deepEqual(accountList.slice(0, 2).map(({ usernameString, isOwner, isAdmin }) => [usernameString, isOwner, isAdmin]), [["gap_owner", true, true], ["new_admin", false, true]]);
  assert.equal(await setAdmin(ownerCookieString, { userIdInteger: adminUserIdInteger, isAdmin: false }), 204);
  assert.deepEqual([await getEveryoneStatusList(adminCookieString), await getEveryoneStatusList(userCookieString)], [[403, 403, 403], [403, 403, 403]]);
  assert.deepEqual([await setAdmin(ownerCookieString, { userIdInteger: ownerUserIdInteger, isAdmin: false }), await setAdmin(ownerCookieString, { userIdInteger: 9999, isAdmin: true }), await setAdmin(ownerCookieString, { userIdInteger: "2", isAdmin: true })], [400, 404, 400]);
});

test("a deleted account's id never goes to a new account", async () => {
  const { cookieString, userIdInteger } = await getSignedUpDict("leaving_user");
  assert.equal(testDatabase.prepare("SELECT MAX(id) AS maxIdInteger FROM users").get().maxIdInteger, userIdInteger);
  assert.equal((await getApiResponse("/api/account", "DELETE", null, cookieString)).status, 200);
  assert.equal((await getSignedUpDict("next_user")).userIdInteger, userIdInteger + 1);
});

test("the history has a user's own messages and answers only, a page at a time; an admin gets everyone's", async () => {
  const insertRow = getRowInserter();
  const { cookieString, userIdInteger } = await getSignedUpDict("history_user");
  const addExchange = async (exchangeUserIdInteger, promptString, columnDict = {}) => {
    insertRow({ mcp_tool: "talk_to_theboringcode", user_id: exchangeUserIdInteger, ...columnDict });
    const { idInteger, createdAtString } = testDatabase.prepare("SELECT id AS idInteger, created_at AS createdAtString FROM session_log ORDER BY id DESC LIMIT 1").get();
    await addReceivedPromptRow(testWorkerEnvironment, { sessionLogIdInteger: idInteger, createdAtString, userIdInteger: exchangeUserIdInteger, promptString, answerString: `answer to ${promptString}` });
  };
  const getHistoryDict = async (queryString, historyCookieString = cookieString) => (await getApiResponse(`/api/decisions/history${queryString}`, "GET", null, historyCookieString)).json();
  await addExchange(userIdInteger, "before the sign-up", { created_at: new Date(Date.now() - 86400000).toISOString() });
  await addExchange(null, "an anonymous message");
  await addExchange(null, "our own test", { is_notrack: 1 });
  for (let messageInteger = 0; messageInteger < 51; messageInteger++) await addExchange(userIdInteger, `message ${messageInteger}`);
  const newestDict = await getHistoryDict("");
  assert.deepEqual([newestDict.exchangeRowList.length, newestDict.isMoreLeft, newestDict.exchangeRowList[0].promptString, newestDict.exchangeRowList[0].answerString], [50, true, "message 50", "answer to message 50"]);
  const oldestDict = await getHistoryDict(`?before=${newestDict.exchangeRowList.at(-1).idInteger}`);
  assert.deepEqual([oldestDict.exchangeRowList.map(({ promptString }) => promptString), oldestDict.isMoreLeft], [["message 0"], false]);
  const getEveryonePromptList = async (queryString) => (await getHistoryDict(`?scope=everyone&before=${oldestDict.exchangeRowList[0].idInteger}${queryString}`, ownerCookieString)).exchangeRowList.slice(0, 2).map(({ promptString }) => promptString);
  assert.deepEqual([await getEveryonePromptList(""), await getEveryonePromptList("&tests=1")], [["an anonymous message", "before the sign-up"], ["our own test", "an anonymous message"]]);
  await addExchange(userIdInteger, "a chat", { session_type: "account_api", path: "/api/chat", mcp_tool: null });
  await addExchange(userIdInteger, "a hook's review", { session_type: "review", path: "/review", mcp_tool: null });
  const getNewestPromptList = async (queryString) => (await getHistoryDict(queryString)).exchangeRowList.slice(0, 2).map(({ promptString }) => promptString);
  assert.deepEqual(await Promise.all(["?from=customer", "?from=agent", "?mcp=0", "?from=agent&mcp=0"].map(getNewestPromptList)), [["a chat"], ["a hook's review", "message 50"], ["a hook's review", "a chat"], ["a hook's review"]]);
  const getStatus = async (queryString, historyCookieString = cookieString) => (await getApiResponse(`/api/decisions/history${queryString}`, "GET", null, historyCookieString)).status;
  assert.deepEqual([await getStatus("", ""), await getStatus("?scope=everyone"), await getStatus("?before=x"), await getStatus("?days=1"), await getStatus("?from=x")], [401, 403, 400, 400, 400]);
});

test("deleting the memory deletes the gaps", async () => {
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: "gap_user_2", password: "correct horse battery staple" });
  const cookieString = signupResponse.headers.get("set-cookie").split(";")[0];
  const userIdInteger = testDatabase.prepare("SELECT id FROM users WHERE username = 'gap_user_2'").get().id;
  const getUserGapList = () => testDatabase.prepare("SELECT decision FROM decision_gap WHERE user_id = ? ORDER BY id").all(userIdInteger).map(({ decision: decisionString }) => decisionString);
  await addDecisionGapRowList(testWorkerEnvironment, { toolString: "review_code_changes", gapStringList: ["new"], userIdInteger });
  assert.deepEqual(getUserGapList(), ["new"]);
  assert.equal((await getApiResponse("/api/memory", "DELETE", null, cookieString)).status, 204);
  assert.deepEqual(getUserGapList(), []);
});

test("calls without a path are listed too, and the facts say when the graph went live and what is hidden from whom", async () => {
  const insertRow = getRowInserter();
  const { cookieString, userIdInteger } = await getSignedUpDict("fact_user");
  insertRow({ user_id: userIdInteger, mcp_tool: "talk_to_theboringcode", outcome: "fallback_error", graph_coverage: "no_decision", decision_path: null });
  insertRow({ user_id: userIdInteger, path: "/review", http_method: "GET", status: 405 });
  insertRow({ user_id: userIdInteger, mcp_tool: "get_the_torah" });
  const resultDict = await (await getApiResponse("/api/decisions", "GET", null, cookieString)).json();
  assert.deepEqual(resultDict.callRowList.map(({ toolString, coverageString, outcomeString }) => [toolString, coverageString, outcomeString]), [["talk_to_theboringcode", "no_decision", "fallback_error"]]);
  assert.deepEqual([resultDict.factDict.myCallInteger, resultDict.factDict.myCallSinceGraphInteger, "testCallInteger" in resultDict.factDict], [1, 1, false]);
  assert.ok(resultDict.factDict.graphStartString <= resultDict.factDict.myLastCallString);
});

test("a visitor's details never hold an IP address; a user sees their own, only the owner sees others'", async () => {
  const insertRow = getRowInserter();
  const { cookieString, userIdInteger } = await getSignedUpDict("visitor_user");
  const visitorKeyString = "anon:0123456789abcdef";
  insertRow({ visitor_key: visitorKeyString, session_type: "page_view", path: "/graph", referer: "https://news.example/item", ip: "203.0.113.9", city: "Haifa", created_at: "2026-12-01T10:00:00.000Z" });
  insertRow({ visitor_key: visitorKeyString, session_type: "page_view", path: "/", referer: `${SITE_ORIGIN_STRING}/graph`, ip: "203.0.113.9", city: "Haifa", created_at: "2026-12-02T10:00:00.000Z" });
  insertRow({ visitor_key: visitorKeyString, mcp_tool: "review_code_changes", review_finding_count: 0, is_clean_review: 1, input_tokens: 7, ip: "203.0.113.9", city: "Haifa", as_organization: "Example Net", created_at: "2026-12-02T10:05:00.000Z" });
  const getVisitorResponse = (keyString, callerCookieString, queryString = "") => getApiResponse(`/api/decisions/visitor?key=${keyString}${queryString}`, "GET", null, callerCookieString);
  const detailsString = await (await getVisitorResponse(visitorKeyString, ownerCookieString)).text();
  const { totalDict, originDict, refererString, pageRowList, activityRowList, accountDict } = JSON.parse(detailsString);
  assert.ok(!detailsString.includes("203.0.113.9"));
  assert.deepEqual([totalDict.requestInteger, totalDict.dayInteger, totalDict.reviewInteger, totalDict.cleanReviewInteger, totalDict.inputTokenInteger], [3, 2, 1, 1, 7]);
  assert.deepEqual([originDict.organizationString, refererString, pageRowList.length, activityRowList.length, accountDict], ["Example Net", "https://news.example/item", 2, 3, null]);
  const periodDetailsDict = await (await getVisitorResponse(visitorKeyString, ownerCookieString, "&from=2026-12-02T00:00:00.000Z&to=2026-12-02T10:01:00.000Z")).json();
  assert.deepEqual(periodDetailsDict.activityRowList.map(({ pathString }) => pathString), ["/"]);
  insertRow({ visitor_key: `user:${userIdInteger}`, user_id: userIdInteger, created_at: "2026-01-01T00:00:00.000Z" });
  insertRow({ visitor_key: `user:${userIdInteger}`, user_id: userIdInteger });
  const mineDict = await (await getVisitorResponse(`user:${userIdInteger}`, cookieString)).json();
  assert.deepEqual([mineDict.totalDict.requestInteger, mineDict.accountDict.isOwnKeyInteger, mineDict.accountDict.isGithubInteger], [1, 0, 0]);
  assert.equal((await getVisitorResponse(visitorKeyString, cookieString)).status, 403);
  assert.equal((await getVisitorResponse("anon:x", ownerCookieString)).status, 400);
  assert.equal((await getVisitorResponse("anon:ffffffffffffffff", ownerCookieString)).status, 404);
  assert.equal((await getVisitorResponse(visitorKeyString)).status, 401);
});

test("only admins see the people who visited; crawlers, our own tests and the owner's own visits are left out, and no IP address is shown", async () => {
  const insertRow = getRowInserter();
  const browserDict = { user_agent: "Mozilla/5.0 (Macintosh) Safari/605", as_organization: "Example Net", country: "DE", city: "Berlin", ip: "198.51.100.7", http_method: "GET" };
  const insertVisit = (visitorKeyString, columnDict = {}) => ["/", "/api/me"].forEach((pathString) => insertRow({ ...browserDict, visitor_key: visitorKeyString, session_type: pathString === "/" ? "page_view" : "account_api", path: pathString, ...columnDict }));
  insertVisit("anon:aaaaaaaaaaaaaaa1");
  insertRow({ ...browserDict, visitor_key: "anon:aaaaaaaaaaaaaaa1", session_type: "page_view", path: "/account", referer: "https://www.news.example/item", created_at: new Date(Date.now() + 1000).toISOString() });
  insertRow({ ...browserDict, visitor_key: "anon:aaaaaaaaaaaaaaa2", session_type: "page_view", path: "/" });
  insertVisit("anon:aaaaaaaaaaaaaaa3", { user_agent: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
  insertVisit("anon:aaaaaaaaaaaaaaa4", { is_notrack: 1 });
  insertVisit(`user:${ownerUserIdInteger}`, { ip: "198.51.100.99" });
  insertVisit("anon:aaaaaaaaaaaaaaa5", { ip: "198.51.100.99" });
  const { cookieString, userIdInteger } = await getSignedUpDict("people_user");
  insertRow({ visitor_key: `user:${userIdInteger}`, session_type: "mcp_account", mcp_tool: "review_code_changes" });
  const peopleString = await (await getApiResponse("/api/decisions/people", "GET", null, ownerCookieString)).text();
  const { personList, signedUpInteger, connectedInteger, reviewedInteger } = JSON.parse(peopleString);
  assert.ok(!peopleString.includes("198.51.100"));
  assert.deepEqual(personList.map(({ visitorKeyString, sourceString, cityString, pathStringList }) => [visitorKeyString, sourceString, cityString, pathStringList]), [["anon:aaaaaaaaaaaaaaa1", "news.example", "Berlin", ["/", "/account"]]]);
  assert.ok(signedUpInteger >= 1 && connectedInteger >= 1 && reviewedInteger >= 1);
  assert.equal((await getApiResponse("/api/decisions/people", "GET", null, cookieString)).status, 403);
  assert.equal((await getApiResponse("/api/decisions/people", "GET")).status, 401);
  assert.equal((await getApiResponse("/api/decisions/people?days=5", "GET", null, ownerCookieString)).status, 400);
});

test("a chat on our key gets the Torah's closest rules without calling Claude", async () => {
  const { cookieString } = await getSignedUpDict("chat_user");
  Object.assign(testWorkerEnvironment, { TRIAL_ANTHROPIC_API_KEY: "sk-ant-test-key", OUR_KEY_TOOLS: "review_code_changes" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("Claude was called");
  try {
    const { replyString } = await (await getApiResponse("/api/chat", "POST", { messageList: [{ role: "user", content: "How do I name a list?" }] }, cookieString)).json();
    assert.match(replyString, /someDataTypeList[\s\S]*\(From the Torah's rules, without AI\./);
  } finally {
    globalThis.fetch = originalFetch;
    delete testWorkerEnvironment.TRIAL_ANTHROPIC_API_KEY;
  }
});

function getRowInserter() {
  return (columnDict) => {
    const rowDict = { created_at: new Date().toISOString(), session_type: "mcp", http_method: "POST", path: "/mcp", status: 200, duration_ms: 5, is_notrack: 0, ...columnDict };
    testDatabase.prepare(`INSERT INTO session_log (${Object.keys(rowDict).join(", ")}) VALUES (${Object.keys(rowDict).map(() => "?").join(", ")})`).run(...Object.values(rowDict));
  };
}

async function getSignedUpDict(usernameString) {
  const signUpResponse = await getApiResponse("/api/signup", "POST", { username: usernameString, password: PASSWORD_STRING });
  return { cookieString: signUpResponse.headers.get("set-cookie").split(";")[0], userIdInteger: testDatabase.prepare("SELECT id FROM users WHERE username = ?").get(usernameString).id };
}
