// GET /api/stats/review-sessions: the secret gate, the token check, the days check, and the real query on one shared in-memory D1 (the schema is made once per module).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";
// The agent (and its graph, which needs the built site) is not used here.
mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");
const { getSchemaReadyPromise } = await import("theboringcode-mcp/src/session_log/session_log.js");

const TOKEN_STRING = "grafana-secret-token";
const MINUTE_MILLISECOND_INTEGER = 60 * 1000;
const NOW_MILLISECOND_INTEGER = Date.now();
const SESSION_DAY_STRING = new Date(NOW_MILLISECOND_INTEGER - 20 * MINUTE_MILLISECOND_INTEGER).toISOString().slice(0, 10);
const SHARED_DB = getSqliteD1Dict().DB;
await getSchemaReadyPromise({ DB: SHARED_DB });
await addSessionLogRow("anon:reviewer", 20, { review_finding_count: 3, is_clean_review: 0 });
await addSessionLogRow("anon:reviewer", 10, { review_finding_count: 0, is_clean_review: 1 });
await addSessionLogRow("anon:reader", 5, {});
await addSessionLogRow("user:1", 5, { review_finding_count: 4, is_clean_review: 0 });
await addSessionLogRow("anon:old-reviewer", 8 * 24 * 60, { review_finding_count: 2, is_clean_review: 0 });

test("without STATS_API_TOKEN the route is 404", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions", `Bearer ${TOKEN_STRING}`, getEnvDict({ STATS_API_TOKEN: undefined }));
  assert.equal(statsResponse.status, 404);
});

test("a wrong token is 401", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions", "Bearer wrong-token");
  assert.equal(statsResponse.status, 401);
});

test("a missing Authorization header is 401", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions", null);
  assert.equal(statsResponse.status, 401);
});

test("days=0 is 400", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions?days=0", `Bearer ${TOKEN_STRING}`);
  assert.equal(statsResponse.status, 400);
});

test("days=abc is 400", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions?days=abc", `Bearer ${TOKEN_STRING}`);
  assert.equal(statsResponse.status, 400);
});

test("days=366 is 400", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions?days=366", `Bearer ${TOKEN_STRING}`);
  assert.equal(statsResponse.status, 400);
});

test("the right token gets uncached JSON", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions", `Bearer ${TOKEN_STRING}`);
  assert.equal(statsResponse.status, 200);
  assert.equal(statsResponse.headers.get("content-type"), "application/json");
  assert.equal(statsResponse.headers.get("cache-control"), "no-store");
});

test("the query counts only sessions with a review, per day, from session_log, without the owner's", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions?days=7", `Bearer ${TOKEN_STRING}`);
  assert.deepEqual(await statsResponse.json(), { rows: [{ day: SESSION_DAY_STRING, session_count: 1, clean_session_count: 1, average_round_count: 2 }] });
});

test("a session older than the days window is left out", async () => {
  const statsResponse = await getStatsResponse("/api/stats/review-sessions?days=30", `Bearer ${TOKEN_STRING}`);
  assert.equal((await statsResponse.json()).rows.length, 2);
});

function getEnvDict(overrideDict = {}) {
  return { DB: SHARED_DB, STATS_API_TOKEN: TOKEN_STRING, OWNER_USER_ID: "1", ...overrideDict };
}

function getStatsResponse(pathString, authorizationString, testWorkerEnvironment = getEnvDict()) {
  const headerDict = authorizationString ? { Authorization: authorizationString } : {};
  return getAccountApiResponse(new Request(`https://theboringcode.dev${pathString}`, { headers: headerDict }), testWorkerEnvironment);
}

async function addSessionLogRow(visitorKeyString, minuteAgoInteger, reviewDict) {
  const rowDict = { created_at: new Date(NOW_MILLISECOND_INTEGER - minuteAgoInteger * MINUTE_MILLISECOND_INTEGER).toISOString(), session_type: "mcp", visitor_key: visitorKeyString, is_notrack: 0, ...reviewDict };
  const columnStringList = Object.keys(rowDict);
  await SHARED_DB.prepare(`INSERT INTO session_log (${columnStringList.join(", ")}) VALUES (${columnStringList.map(() => "?").join(", ")})`).bind(...Object.values(rowDict)).run();
}
