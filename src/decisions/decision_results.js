// What the decision graph decided, for the /decisions dashboard: every prompt with its path, or without one, the missing topics, and the graph itself. No diffs or files; an answer is loaded on its own (received_answer.js).
// A prompt's text is there for 30 days (src/session_log/received_prompt.js in theboringcode-mcp).
import { getDecisionGapRowList } from "theboringcode-mcp/src/decisions/decision_gap.js";
import { getDecisionTreeList, getReachableNodeDict } from "theboringcode-mcp/src/decisions/decision_walker.js";
import { getReceivedPromptSchemaReadyPromise } from "theboringcode-mcp/src/session_log/received_prompt.js";
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";
import { getTorahStore } from "theboringcode-mcp/src/sparql/sparql_endpoint.js";
import { PROMPT_CALL_CONDITION_STRING, TOOL_COLUMN_STRING } from "./prompt_call.js";

const MAX_CALL_INTEGER = 500;
const CALL_QUERY_STRING = `SELECT id AS idInteger, session_log.created_at AS createdAtString, ${TOOL_COLUMN_STRING}, `
  + "COALESCE(visitor_key, 'unknown') AS visitorKeyString, COALESCE(mcp_client_name, '') AS clientNameString, COALESCE(mcp_client_version, '') AS clientVersionString, COALESCE(prompt, '') AS promptString, "
  + "status AS statusInteger, duration_ms AS durationMillisecondInteger, COALESCE(outcome, '') AS outcomeString, COALESCE(caller, '') AS callerString, "
  + "input_tokens AS inputTokenInteger, output_tokens AS outputTokenInteger, cache_read_tokens AS cacheReadTokenInteger, cache_write_tokens AS cacheWriteTokenInteger, "
  + "review_finding_count AS findingCountInteger, is_clean_review AS isCleanInteger, is_pull_request_review AS isPullRequestInteger, "
  + "COALESCE(graph_coverage, '') AS coverageString, COALESCE(decision_path, '') AS decisionPathString, is_notrack AS isNotrackInteger, "
  + "COALESCE(user_agent, '') AS userAgentString, COALESCE(as_organization, '') AS organizationString, COALESCE(country, '') AS countryString, COALESCE(city, '') AS cityString "
  + "FROM session_log LEFT JOIN received_prompt ON session_log_id = id "
  + `WHERE ${PROMPT_CALL_CONDITION_STRING} AND session_log.created_at >= ? AND (? IS NULL OR session_log.user_id = ?) AND (? = 1 OR is_notrack IS NOT 1) ORDER BY id DESC LIMIT ?`;

/**
 * Gets the prompts TBC got, the topics the graph was missing, and the graph they ran on.
 *
 * @param {object} workerEnvironment Worker env with DB and ASSETS
 * @param {{userIdInteger: number|null, startString: string, isNotrackIncluded: boolean}} filterDict whose calls (null for everyone's), since when (ISO time), and whether our own test calls count
 * @returns {Promise<{callRowList: object[], maxCallInteger: number, gapRowList: object[], treeDictList: object[], nodeDictList: object[]}>} the newest calls first, at most maxCallInteger
 */
export async function getDecisionResultDict(workerEnvironment, filterDict) {
  await Promise.all([getSchemaReadyPromise(workerEnvironment), getReceivedPromptSchemaReadyPromise(workerEnvironment)]);
  const { userIdInteger, startString, isNotrackIncluded } = filterDict;
  const { results: callRowList } = await workerEnvironment.DB.prepare(CALL_QUERY_STRING).bind(startString, userIdInteger, userIdInteger, isNotrackIncluded ? 1 : 0, MAX_CALL_INTEGER).all();
  const torahStore = await getTorahStore(workerEnvironment);
  const treeDictList = getDecisionTreeList(torahStore);
  const { decisionDictList, leafDictList } = getReachableNodeDict(torahStore, treeDictList);
  return { callRowList, maxCallInteger: MAX_CALL_INTEGER, gapRowList: await getDecisionGapRowList(workerEnvironment, filterDict), treeDictList, nodeDictList: [...decisionDictList, ...leafDictList] };
}
