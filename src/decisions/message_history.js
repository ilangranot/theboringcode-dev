// The History tab of /decisions: what callers wrote to TBC and what it answered, a page at a time. Both are there for 30 days (src/session_log/received_prompt.js in theboringcode-mcp).
import { getReceivedPromptSchemaReadyPromise } from "theboringcode-mcp/src/session_log/received_prompt.js";
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";
import { TOOL_COLUMN_STRING } from "./prompt_call.js";

const PAGE_EXCHANGE_INTEGER = 50;
// A customer writes in the chat on our site; an agent calls over MCP or from the review hook.
export const CALLER_KIND_LIST = ["all", "customer", "agent"];
const EXCHANGE_QUERY_STRING = `SELECT id AS idInteger, session_log.created_at AS createdAtString, duration_ms AS durationMillisecondInteger, ${TOOL_COLUMN_STRING}, `
  + "COALESCE(visitor_key, 'unknown') AS visitorKeyString, COALESCE(mcp_client_name, '') AS clientNameString, prompt AS promptString, answer AS answerString "
  + "FROM received_prompt JOIN session_log ON id = session_log_id "
  + "WHERE session_log_id < ? AND received_prompt.created_at >= ? AND (? IS NULL OR received_prompt.user_id = ?) AND (? = 1 OR is_notrack IS NOT 1) "
  + "AND (? = 'all' OR (path IS '/api/chat') = (? = 'customer')) AND (? = 1 OR session_type NOT IN ('mcp', 'mcp_account')) ORDER BY session_log_id DESC LIMIT ?";

/**
 * Gets a page of exchanges: a message and TBC's answer to it.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {{userIdInteger: number|null, startString: string, isNotrackIncluded: boolean}} filterDict whose exchanges (null for everyone's), since when (ISO time), and whether our own test calls count
 * @param {{callerKindString: string, isMcpIncluded: boolean, beforeIdInteger: number}} pageFilterDict who wrote (one of CALLER_KIND_LIST), whether calls over MCP count, and the id that all of the page's exchanges are below
 * @returns {Promise<{exchangeRowList: object[], isMoreLeft: boolean}>} the newest first; answerString is null when no answer was kept, "" for a review without findings
 */
export async function getExchangePageDict(workerEnvironment, { userIdInteger, startString, isNotrackIncluded }, { callerKindString, isMcpIncluded, beforeIdInteger }) {
  await Promise.all([getSchemaReadyPromise(workerEnvironment), getReceivedPromptSchemaReadyPromise(workerEnvironment)]);
  const { results: exchangeRowList } = await workerEnvironment.DB.prepare(EXCHANGE_QUERY_STRING)
    .bind(beforeIdInteger, startString, userIdInteger, userIdInteger, isNotrackIncluded ? 1 : 0, callerKindString, callerKindString, isMcpIncluded ? 1 : 0, PAGE_EXCHANGE_INTEGER + 1).all();
  return { exchangeRowList: exchangeRowList.slice(0, PAGE_EXCHANGE_INTEGER), isMoreLeft: exchangeRowList.length > PAGE_EXCHANGE_INTEGER };
}
