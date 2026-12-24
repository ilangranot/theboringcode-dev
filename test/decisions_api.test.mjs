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

const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const { testDatabase, DB } = getSqliteD1Dict();
const env = { DB, GRAPH_WALK: "on", OWNER_USER_ID: "1", KEY_ENCRYPTION_SECRET: "x".repeat(44) };
const getApiResponse = (pathString, methodString, bodyDict, cookieString = "") => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, {
  method: methodString, headers: { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString }, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), env, {});

test("a user sees only their own calls and gaps, even with a reused id; only the owner sees everyone's; deleting the account deletes the gaps", async () => {
  const getDecisionsResponse = (queryString, cookieString) => getApiResponse(`/api/decisions${queryString}`, "GET", null, cookieString);
  assert.equal((await getDecisionsResponse("")).status, 401);
  const getSignedUpCookieString = async (usernameString) => (await getApiResponse("/api/signup", "POST", { username: usernameString, password: "correct horse battery staple" })).headers.get("set-cookie").split(";")[0];
  const ownerCookieString = await getSignedUpCookieString("gap_owner");
  const cookieString = await getSignedUpCookieString("gap_user");
  const getUserIdInteger = (usernameString) => testDatabase.prepare("SELECT id FROM users WHERE username = ?").get(usernameString).id;
  const userIdInteger = getUserIdInteger("gap_user");
  assert.equal(String(getUserIdInteger("gap_owner")), env.OWNER_USER_ID);
  await addDecisionGapRowList(env, { toolString: "review_code_changes", gapStringList: ["rare", "often", "often"], userIdInteger });
  await addDecisionGapRowList(env, { toolString: "review_code_changes", gapStringList: ["someone else's"], userIdInteger: 999 });
  await getSchemaReadyPromise(env);
  const insertCall = (createdAtString, callUserIdInteger, isNotrackInteger, decisionPathString) => testDatabase.prepare("INSERT INTO session_log (created_at, session_type, mcp_tool, user_id, is_notrack, graph_coverage, decision_path) VALUES (?, 'mcp', 'review_code_changes', ?, ?, 'covered', ?)")
    .run(createdAtString, callUserIdInteger, isNotrackInteger, decisionPathString);
  insertCall(new Date(Date.now() - 86400000).toISOString(), userIdInteger, 0, "before the sign-up");
  insertCall(new Date().toISOString(), userIdInteger, 1, "mine");
  insertCall(new Date().toISOString(), 999, 0, "someone else's");
  await addReceivedPromptRow(env, { sessionLogIdInteger: testDatabase.prepare("SELECT id FROM session_log WHERE decision_path = 'mine'").get().id, createdAtString: new Date().toISOString(), userIdInteger, promptString: "my prompt" });
  const getPathList = ({ callRowList }) => callRowList.map(({ decisionPathString }) => decisionPathString);
  const mineDict = await (await getDecisionsResponse("", cookieString)).json();
  assert.deepEqual(mineDict.gapRowList.map(({ decisionString, callInteger }) => [decisionString, callInteger]), [["often", 2], ["rare", 1]]);
  assert.deepEqual([getPathList(mineDict), mineDict.isOwner], [["mine"], false]);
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

test("deleting the memory deletes the gaps", async () => {
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: "gap_user_2", password: "correct horse battery staple" });
  const cookieString = signupResponse.headers.get("set-cookie").split(";")[0];
  const userIdInteger = testDatabase.prepare("SELECT id FROM users WHERE username = 'gap_user_2'").get().id;
  const getUserGapList = () => testDatabase.prepare("SELECT decision FROM decision_gap WHERE user_id = ? ORDER BY id").all(userIdInteger).map(({ decision }) => decision);
  await addDecisionGapRowList(env, { toolString: "review_code_changes", gapStringList: ["new"], userIdInteger });
  assert.deepEqual(getUserGapList(), ["new"]);
  assert.equal((await getApiResponse("/api/memory", "DELETE", null, cookieString)).status, 204);
  assert.deepEqual(getUserGapList(), []);
});
