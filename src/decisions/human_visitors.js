// The people behind the page views, for the Visitors tab of /decisions: a visitor counts as a person once their browser ran our pages' own script (its call to /api/me), which crawlers rarely do.
// The owner's own visits are left out: their account, and signed-out visits from an address their account was used from. No IP address leaves the database.
import { getSchemaReadyPromise } from "theboringcode-mcp/src/session_log/session_log.js";
import { getVisitorKindDict } from "../../public/visitor_kind.mjs";

const PAGE_PATH_LIST = ["/", "/account", "/claude-md-ignored", "/decisions", "/graph", "/privacy"];
const SCRIPT_PATH_STRING = "/api/me";
const MAX_PAGE_VIEW_INTEGER = 20000;
const OWNER_CONDITION_STRING = "visitor_key <> ?2 AND (ip IS NULL OR ip NOT IN (SELECT ip FROM session_log WHERE visitor_key = ?2 AND ip IS NOT NULL))";
const PAGE_VIEW_QUERY_STRING = "SELECT visitor_key AS visitorKeyString, created_at AS createdAtString, path AS pathString, referer AS refererString, country AS countryString, city AS cityString, "
  + "user_agent AS userAgentString, as_organization AS organizationString, '' AS clientNameString, 0 AS isNotrackInteger FROM session_log "
  + `WHERE path IN (${PAGE_PATH_LIST.map((pathString) => `'${pathString}'`).join(", ")}) AND created_at >= ?1 AND is_notrack IS NOT 1 AND ${OWNER_CONDITION_STRING} `
  + `AND visitor_key IN (SELECT visitor_key FROM session_log WHERE path = '${SCRIPT_PATH_STRING}' AND created_at >= ?1) ORDER BY created_at DESC LIMIT ${MAX_PAGE_VIEW_INTEGER}`;
const ACCOUNT_QUERY_STRING = "SELECT COUNT(DISTINCT CASE WHEN session_type IN ('mcp', 'mcp_account') THEN visitor_key END) AS connectedInteger, COUNT(DISTINCT CASE WHEN mcp_tool = 'review_code_changes' THEN visitor_key END) AS reviewedInteger "
  + "FROM session_log WHERE visitor_key >= 'user:' AND visitor_key < 'user;' AND visitor_key <> ?2 AND created_at >= ?1 AND is_notrack IS NOT 1";

/**
 * Gets the people who visited the website, and how far accounts got.
 *
 * @param {object} workerEnvironment Worker env with DB, OWNER_USER_ID and SITE_ORIGIN
 * @param {string} startString the start of the period (ISO time)
 * @returns {Promise<{personList: Array<{visitorKeyString: string, firstAtString: string, lastAtString: string, dayInteger: number, sourceString: string, countryString: string, cityString: string, pathStringList: string[]}>, signedUpInteger: number, connectedInteger: number, reviewedInteger: number}>}
 *   the people, the latest first, with the site they came from ("" when unknown) and the pages they opened in order; the accounts created in the period; and the accounts whose agent connected, and asked for a review, in it
 */
export async function getHumanVisitorDict(workerEnvironment, startString) {
  await getSchemaReadyPromise(workerEnvironment);
  const { DB: database, OWNER_USER_ID: ownerIdString, SITE_ORIGIN: siteOriginString } = workerEnvironment;
  const [{ results: pageViewRowList }, accountRow, signUpRow] = await Promise.all([
    database.prepare(PAGE_VIEW_QUERY_STRING).bind(startString, `user:${ownerIdString}`).all(),
    database.prepare(ACCOUNT_QUERY_STRING).bind(startString, `user:${ownerIdString}`).first(),
    database.prepare("SELECT COUNT(*) AS signedUpInteger FROM users WHERE created_at >= ? AND id <> ?").bind(startString, Number(ownerIdString)).first(),
  ]);
  const personPageViewRowList = pageViewRowList.filter((pageViewRow) => !getVisitorKindDict(pageViewRow).isBot);
  const pageViewRowListByVisitorMap = Map.groupBy(personPageViewRowList, ({ visitorKeyString }) => visitorKeyString);
  return { personList: Array.from(pageViewRowListByVisitorMap.values(), (visitorRowList) => getPersonDict(visitorRowList.toReversed(), siteOriginString)), ...signUpRow, ...accountRow };
}

function getPersonDict(pageViewRowList, siteOriginString) {
  const { visitorKeyString, createdAtString: firstAtString, countryString, cityString } = pageViewRowList[0];
  const siteHostString = getHostString(siteOriginString);
  return {
    visitorKeyString, firstAtString, lastAtString: pageViewRowList.at(-1).createdAtString, countryString: countryString ?? "", cityString: cityString ?? "",
    dayInteger: new Set(pageViewRowList.map(({ createdAtString }) => createdAtString.slice(0, 10))).size,
    sourceString: pageViewRowList.map(({ refererString }) => getHostString(refererString)).find((hostString) => hostString && !hostString.endsWith(siteHostString)) ?? "",
    pathStringList: pageViewRowList.map(({ pathString }) => pathString),
  };
}

function getHostString(urlString) {
  return URL.canParse(urlString) ? new URL(urlString).hostname.replace(/^www\./, "") : "";
}
