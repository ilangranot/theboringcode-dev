// GET /api/stats/review-sessions: a private read for Grafana, with review sessions per day, the owner's left out; 404 until STATS_API_TOKEN is set.
import { getJsonResponse } from "../account/http_response.js";
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";
import { getStatsRequestDict } from "./stats_request.js";

const REVIEW_SESSION_QUERY_STRING = "SELECT date(started_at) AS day, COUNT(*) AS session_count, "
  + "SUM(CASE WHEN is_last_review_clean = 1 THEN 1 ELSE 0 END) AS clean_session_count, ROUND(AVG(review_round_count), 2) AS average_round_count "
  + "FROM visitor_session WHERE review_round_count > 0 AND started_at >= ? AND visitor_key <> ? GROUP BY date(started_at) ORDER BY day";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow).
export const STATS_ROUTE_HANDLER_DICT = {
  "GET /api/stats/review-sessions": getReviewSessionResponse,
};

async function getReviewSessionResponse(request, workerEnvironment) {
  const { refusedResponse, startString } = await getStatsRequestDict(request, workerEnvironment);
  if (refusedResponse) return refusedResponse;
  await getSchemaReadyPromise(workerEnvironment);
  const { results: rowList } = await workerEnvironment.DB.prepare(REVIEW_SESSION_QUERY_STRING).bind(startString, `user:${workerEnvironment.OWNER_USER_ID}`).all();
  return getJsonResponse({ rows: rowList });
}
