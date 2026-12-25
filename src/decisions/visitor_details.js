// Everything the log knows about one visitor, for the /decisions details: who, where, how they found us, what they did and how it went. Never their IP address.
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";

const MAX_ACTIVITY_INTEGER = 200;
const MAX_LIST_INTEGER = 10;
const VISITOR_CONDITION_STRING = "visitor_key = ? AND created_at >= ?";
const TOTAL_COLUMN_STRING = "COUNT(*) AS requestInteger, MIN(created_at) AS firstAtString, MAX(created_at) AS lastAtString, COUNT(DISTINCT date(created_at)) AS dayInteger, "
  + "COUNT(DISTINCT city) AS cityInteger, COALESCE(SUM(status >= 400), 0) AS errorInteger, COALESCE(SUM(outcome LIKE 'fallback%'), 0) AS noAiInteger, "
  + "COUNT(review_finding_count) AS reviewInteger, COALESCE(SUM(is_clean_review), 0) AS cleanReviewInteger, "
  + "COALESCE(SUM(input_tokens), 0) AS inputTokenInteger, COALESCE(SUM(output_tokens), 0) AS outputTokenInteger, "
  + "COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokenInteger, COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokenInteger";
const ORIGIN_COLUMN_STRING = "country AS countryString, region AS regionString, city AS cityString, timezone AS timezoneString, as_organization AS organizationString, user_agent AS userAgentString, is_notrack AS isNotrackInteger";
const ACTIVITY_COLUMN_STRING = "id AS idInteger, created_at AS createdAtString, session_type AS sessionTypeString, path AS pathString, mcp_method AS methodString, mcp_tool AS toolString, "
  + "status AS statusInteger, duration_ms AS durationMillisecondInteger";

/**
 * Gets a visitor's profile and what they did.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {{visitorKeyString: string, startString: string, siteOriginString: string}} visitorDict the visitor's key, the time before which nothing is shown (ISO), and our origin, which doesn't count as a referrer
 * @param {{periodStartString: string, periodEndString: string}} periodDict the period to list the activity of (ISO times)
 * @returns {Promise<object|null>} totalDict, originDict, clientDict, languageString, refererString, toolRowList, pageRowList and activityRowList (newest first, at most 200); null when the log has no such visitor
 */
export async function getVisitorDetailsDict(workerEnvironment, { visitorKeyString, startString, siteOriginString }, { periodStartString, periodEndString }) {
  await getSchemaReadyPromise(workerEnvironment);
  const getStatement = (columnString, restString, ...valueList) => workerEnvironment.DB.prepare(`SELECT ${columnString} FROM session_log WHERE ${VISITOR_CONDITION_STRING} ${restString}`).bind(visitorKeyString, startString, ...valueList);
  const totalDict = await getStatement(TOTAL_COLUMN_STRING, "").first();
  if (!totalDict.requestInteger) return null;
  const [originDict, clientDict, languageRow, refererRow, toolResult, pageResult, activityResult] = await Promise.all([
    getStatement(ORIGIN_COLUMN_STRING, "ORDER BY id DESC LIMIT 1").first(),
    getStatement("mcp_client_name AS nameString, mcp_client_version AS versionString", "AND mcp_client_name IS NOT NULL ORDER BY id DESC LIMIT 1").first(),
    getStatement("accept_language AS languageString", "AND accept_language IS NOT NULL ORDER BY id DESC LIMIT 1").first(),
    getStatement("referer AS refererString", "AND referer IS NOT NULL AND referer NOT LIKE ? ORDER BY id LIMIT 1", `${siteOriginString}%`).first(),
    getStatement("mcp_tool AS nameString, COUNT(*) AS callInteger", `AND mcp_tool IS NOT NULL GROUP BY mcp_tool ORDER BY callInteger DESC LIMIT ${MAX_LIST_INTEGER}`).all(),
    getStatement("path AS nameString, COUNT(*) AS callInteger", `AND session_type = 'page_view' GROUP BY path ORDER BY callInteger DESC LIMIT ${MAX_LIST_INTEGER}`).all(),
    getStatement(ACTIVITY_COLUMN_STRING, `AND created_at BETWEEN ? AND ? ORDER BY id DESC LIMIT ${MAX_ACTIVITY_INTEGER}`, periodStartString, periodEndString).all(),
  ]);
  return { totalDict, originDict, clientDict, languageString: languageRow?.languageString ?? "", refererString: refererRow?.refererString ?? "",
    toolRowList: toolResult.results, pageRowList: pageResult.results, activityRowList: activityResult.results };
}

/**
 * Gets what we know about a signed-in visitor's account.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {string} visitorKeyString the visitor's key, e.g. "user:1"
 * @returns {Promise<{signUpString: string, isGoogleInteger: number, isOwnKeyInteger: number, isGithubInteger: number, isJiraInteger: number}|null>} the account, or null when the visitor has none or deleted it
 */
export async function getVisitorAccountDict(workerEnvironment, visitorKeyString) {
  const [kindString, idString] = visitorKeyString.split(":");
  if (kindString !== "user") return null;
  return workerEnvironment.DB.prepare("SELECT created_at AS signUpString, google_sub IS NOT NULL AS isGoogleInteger, anthropic_key_hint IS NOT NULL AS isOwnKeyInteger, "
    + "EXISTS (SELECT 1 FROM github_connection WHERE user_id = users.id) AS isGithubInteger, EXISTS (SELECT 1 FROM jira_connection WHERE user_id = users.id) AS isJiraInteger FROM users WHERE id = ?").bind(Number(idString)).first();
}
