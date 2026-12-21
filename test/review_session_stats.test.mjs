// GET /api/stats/review-sessions: the secret gate, the token check, the days check, and the query it sends to D1.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";
// The agent (and its graph, which needs the built site) is not used here.
mock.module("../src/agent/torah_agent.js", { namedExports: { getAgentReplyDict: async () => ({ replyString: "", usage: {} }) } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");

const TOKEN_STRING = "grafana-secret-token";
const ROW_LIST = [{ day: "2026-12-19", session_count: 4, clean_session_count: 3, average_round_count: 2.25 }];

test("without STATS_API_TOKEN the route is 404", async () => {
  const response = await getStatsResponse("/api/stats/review-sessions", `Bearer ${TOKEN_STRING}`, getEnvDict({ STATS_API_TOKEN: undefined }));
  assert.equal(response.status, 404);
});

test("a wrong token is 401", async () => {
  const response = await getStatsResponse("/api/stats/review-sessions", "Bearer wrong-token");
  assert.equal(response.status, 401);
});

test("a missing Authorization header is 401", async () => {
  const response = await getStatsResponse("/api/stats/review-sessions", null);
  assert.equal(response.status, 401);
});

test("days=0 is 400", async () => {
  const response = await getStatsResponse("/api/stats/review-sessions?days=0", `Bearer ${TOKEN_STRING}`);
  assert.equal(response.status, 400);
});

test("days=abc is 400", async () => {
  const response = await getStatsResponse("/api/stats/review-sessions?days=abc", `Bearer ${TOKEN_STRING}`);
  assert.equal(response.status, 400);
});

test("days=366 is 400", async () => {
  const response = await getStatsResponse("/api/stats/review-sessions?days=366", `Bearer ${TOKEN_STRING}`);
  assert.equal(response.status, 400);
});

test("the right token gets the rows from D1 as uncached JSON", async () => {
  const response = await getStatsResponse("/api/stats/review-sessions", `Bearer ${TOKEN_STRING}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { rows: ROW_LIST });
});

test("the query keeps only sessions with review rounds", async () => {
  const env = getEnvDict();
  await getStatsResponse("/api/stats/review-sessions", `Bearer ${TOKEN_STRING}`, env);
  assert.match(env.queryDictList.at(-1).sqlString, /FROM visitor_session WHERE review_round_count > 0/);
});

test("the query binds the start of the day window", async () => {
  const env = getEnvDict();
  const beforeMillisecondInteger = Date.now();
  await getStatsResponse("/api/stats/review-sessions?days=7", `Bearer ${TOKEN_STRING}`, env);
  const [startString] = env.queryDictList.at(-1).boundList;
  const expectedMillisecondInteger = beforeMillisecondInteger - 7 * 24 * 60 * 60 * 1000;
  assert.ok(Math.abs(Date.parse(startString) - expectedMillisecondInteger) < 5000);
});

function getEnvDict(overrideDict = {}) {
  const queryDictList = [];
  const { DB: sqliteDB } = getSqliteD1Dict();
  const getStatement = (sqlString, boundList = []) => ({
    bind: (...nextBoundList) => getStatement(sqlString, nextBoundList),
    run: async () => sqliteDB.prepare(sqlString).run(),
    all: async () => {
      queryDictList.push({ sqlString, boundList });
      return { results: ROW_LIST };
    },
  });
  const DB = { prepare: (sqlString) => (sqlString.startsWith("SELECT date(started_at)") ? getStatement(sqlString) : sqliteDB.prepare(sqlString)), batch: sqliteDB.batch };
  return { DB, STATS_API_TOKEN: TOKEN_STRING, queryDictList, ...overrideDict };
}

function getStatsResponse(pathString, authorizationString, env = getEnvDict()) {
  const headerDict = authorizationString ? { Authorization: authorizationString } : {};
  return getAccountApiResponse(new Request(`https://theboringcode.dev${pathString}`, { headers: headerDict }), env);
}
