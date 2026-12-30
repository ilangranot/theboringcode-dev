// GET /api/stats/review-sessions: a private read for Grafana, with review sessions per day, the owner's left out; 404 until STATS_API_TOKEN is set.
import { getJsonResponse } from "../account/http_response.js";
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";

const DEFAULT_DAY_INTEGER = 30;
const MAX_DAY_INTEGER = 365;
const DAY_MILLISECOND_INTEGER = 24 * 60 * 60 * 1000;
const BEARER_PREFIX_STRING = "Bearer ";
const REVIEW_SESSION_QUERY_STRING = "SELECT date(started_at) AS day, COUNT(*) AS session_count, "
  + "SUM(CASE WHEN is_last_review_clean = 1 THEN 1 ELSE 0 END) AS clean_session_count, ROUND(AVG(review_round_count), 2) AS average_round_count "
  + "FROM visitor_session WHERE review_round_count > 0 AND started_at >= ? AND visitor_key <> ? GROUP BY date(started_at) ORDER BY day";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow).
export const STATS_ROUTE_HANDLER_DICT = {
  "GET /api/stats/review-sessions": getReviewSessionResponse,
};

async function getReviewSessionResponse(request, workerEnvironment) {
  if (!workerEnvironment.STATS_API_TOKEN) return getJsonResponse({ errorString: "Not found." }, 404);
  if (!(await isTokenMatching(request, workerEnvironment.STATS_API_TOKEN))) return getJsonResponse({ errorString: "Unauthorized." }, 401);
  const dayInteger = getDayIntegerFrom(new URL(request.url).searchParams.get("days"));
  if (dayInteger === null) return getJsonResponse({ errorString: `days: a whole number from 1 to ${MAX_DAY_INTEGER}.` }, 400);
  await getSchemaReadyPromise(workerEnvironment);
  const startString = new Date(Date.now() - dayInteger * DAY_MILLISECOND_INTEGER).toISOString();
  const { results: rowList } = await workerEnvironment.DB.prepare(REVIEW_SESSION_QUERY_STRING).bind(startString, `user:${workerEnvironment.OWNER_USER_ID}`).all();
  return getJsonResponse({ rows: rowList });
}

async function isTokenMatching(request, expectedTokenString) {
  const headerString = request.headers.get("authorization") || "";
  const tokenString = headerString.startsWith(BEARER_PREFIX_STRING) ? headerString.slice(BEARER_PREFIX_STRING.length) : "";
  const givenHashByteArray = await getHashByteArray(tokenString);
  const expectedHashByteArray = await getHashByteArray(expectedTokenString);
  let differenceInteger = 0;
  for (let indexInteger = 0; indexInteger < expectedHashByteArray.length; indexInteger++) {
    differenceInteger |= givenHashByteArray[indexInteger] ^ expectedHashByteArray[indexInteger];
  }
  return differenceInteger === 0;
}

async function getHashByteArray(textString) {
  const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(textString));
  return new Uint8Array(hashBuffer);
}

function getDayIntegerFrom(dayString) {
  if (dayString === null) return DEFAULT_DAY_INTEGER;
  if (!/^\d+$/.test(dayString)) return null;
  const dayInteger = Number(dayString);
  if (dayInteger < 1 || dayInteger > MAX_DAY_INTEGER) return null;
  return dayInteger;
}
