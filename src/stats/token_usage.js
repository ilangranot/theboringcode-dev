// Tokens by stream, in D1's token_usage: one row per hour, stream and model. The open source contributions are added here as they are used;
// TBC's development and the AutoConference papers run on Ilan's Mac, and scripts/token_usage/report_token_usage.mjs adds them from Claude Code's logs.
// GET /api/stats/token-usage is Grafana's private read; 404 until STATS_API_TOKEN is set.
import { getJsonResponse } from "../account/http_response.js";
import { TOKEN_USAGE_SCHEMA_STRING } from "./token_usage_schema.js";
import { getStatsRequestDict } from "./stats_request.js";

const ADD_STRING = "INSERT INTO token_usage (hour, stream, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, microdollar, call_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1) "
  + "ON CONFLICT (hour, stream, model) DO UPDATE SET input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens, "
  + "cache_read_tokens = cache_read_tokens + excluded.cache_read_tokens, cache_write_tokens = cache_write_tokens + excluded.cache_write_tokens, "
  + "microdollar = microdollar + excluded.microdollar, call_count = call_count + 1";
const DAILY_QUERY_STRING = "SELECT substr(hour, 1, 10) AS day, stream, model, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens, SUM(cache_read_tokens) AS cache_read_tokens, "
  + "SUM(cache_write_tokens) AS cache_write_tokens, SUM(microdollar) / 1000000.0 AS dollars, SUM(call_count) AS call_count FROM token_usage WHERE hour >= ? GROUP BY day, stream, model ORDER BY day";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow).
export const TOKEN_USAGE_ROUTE_HANDLER_DICT = {
  "GET /api/stats/token-usage": getTokenUsageResponse,
};

/**
 * Adds one answer's tokens to its stream.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {string} streamString the stream, e.g. "contributions"
 * @param {string} modelString the model that answered
 * @param {object} claudeUsageDict the answer's usage, with its cost_microdollar
 * @returns {Promise<void>}
 */
export async function addTokenUsage(workerEnvironment, streamString, modelString, claudeUsageDict) {
  await workerEnvironment.DB.batch([workerEnvironment.DB.prepare(TOKEN_USAGE_SCHEMA_STRING),
    workerEnvironment.DB.prepare(ADD_STRING).bind(`${new Date().toISOString().slice(0, 13)}:00:00Z`, streamString, modelString, claudeUsageDict.input_tokens || 0, claudeUsageDict.output_tokens || 0,
      claudeUsageDict.cache_read_input_tokens || 0, claudeUsageDict.cache_creation_input_tokens || 0, claudeUsageDict.cost_microdollar)]);
}

async function getTokenUsageResponse(request, workerEnvironment) {
  const { refusedResponse, startString } = await getStatsRequestDict(request, workerEnvironment);
  if (refusedResponse) return refusedResponse;
  await workerEnvironment.DB.prepare(TOKEN_USAGE_SCHEMA_STRING).run();
  const { results: rowList } = await workerEnvironment.DB.prepare(DAILY_QUERY_STRING).bind(startString).all();
  return getJsonResponse({ rows: rowList });
}
