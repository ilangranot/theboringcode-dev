// What Claude costs outside the sessions and comparisons: searches and drafted answers. It counts toward the limits, and Grafana shows its tokens.
import { addTokenUsage } from "../stats/token_usage.js";
import { CONTRIBUTION_STREAM_STRING } from "./bedrock_gateway.js";

/**
 * Counts one answer of Claude.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {object} usage the answer's usage, with model and cost_microdollar
 * @returns {Promise<void>}
 */
export async function addClaudeCost(workerEnvironment, usage) {
  await workerEnvironment.DB.prepare("INSERT INTO contribution_search_cost (created_at, microdollar) VALUES (?, ?)").bind(new Date().toISOString(), usage.cost_microdollar).run();
  await addTokenUsage(workerEnvironment, CONTRIBUTION_STREAM_STRING, usage.model, usage);
}
