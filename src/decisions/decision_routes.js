// The API behind /decisions. A user sees only their own calls and details; the owner and the admins they appointed (src/account/user_role.js) see everyone's.
import { getJsonResponse } from "../account/http_response.js";
import { isAdminRow } from "../account/user_role.js";
import { getDecisionResultDict } from "./decision_results.js";
import { getHumanVisitorDict } from "./human_visitors.js";
import { CALLER_KIND_LIST, getExchangePageDict } from "./message_history.js";
import { getReceivedAnswerString } from "./received_answer.js";
import { getViewFactDict } from "./view_facts.js";
import { getVisitorAccountDict, getVisitorDetailsDict } from "./visitor_details.js";

const DAY_LIST = [7, 30, 90];
const DAY_MILLISECOND_INTEGER = 86400000;
const VISITOR_KEY_REGEX = /^(user:\d+|anon:[0-9a-f]{16})$/;
const CALL_ID_REGEX = /^\d{1,15}$/;
const EPOCH_STRING = new Date(0).toISOString();

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow).
export const DECISION_ROUTE_HANDLER_DICT = {
  "GET /api/decisions": getDecisionsResponse,
  "GET /api/decisions/answer": getAnswerResponse,
  "GET /api/decisions/history": getHistoryResponse,
  "GET /api/decisions/people": getPeopleResponse,
  "GET /api/decisions/visitor": getVisitorResponse,
};

async function getDecisionsResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getNotSignedInResponse();
  const queryParams = new URL(request.url).searchParams;
  const isAdmin = isAdminRow(workerEnvironment, userRow);
  const refusedResponse = getRefusedFilterResponse(queryParams, isAdmin);
  if (refusedResponse) return refusedResponse;
  const resultDict = await getDecisionResultDict(workerEnvironment, getFilterDict(queryParams, userRow));
  const { testCallInteger, ...factDict } = await getViewFactDict(workerEnvironment, userRow, getWindowStartString(queryParams));
  return getJsonResponse({ ...resultDict, isAdmin, factDict: isAdmin ? { ...factDict, testCallInteger } : factDict });
}

async function getHistoryResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getNotSignedInResponse();
  const queryParams = new URL(request.url).searchParams;
  const refusedResponse = getRefusedFilterResponse(queryParams, isAdminRow(workerEnvironment, userRow));
  if (refusedResponse) return refusedResponse;
  const beforeIdString = queryParams.get("before") ?? String(Number.MAX_SAFE_INTEGER);
  if (!/^\d{1,16}$/.test(beforeIdString)) return getJsonResponse({ errorString: "before: a call's id." }, 400);
  const callerKindString = queryParams.get("from") ?? "all";
  if (!CALLER_KIND_LIST.includes(callerKindString)) return getJsonResponse({ errorString: `from: ${CALLER_KIND_LIST.join(", ")}.` }, 400);
  const pageFilterDict = { callerKindString, isMcpIncluded: queryParams.get("mcp") !== "0", beforeIdInteger: Number(beforeIdString) };
  return getJsonResponse(await getExchangePageDict(workerEnvironment, getFilterDict(queryParams, userRow), pageFilterDict));
}

async function getAnswerResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getNotSignedInResponse();
  const callIdString = new URL(request.url).searchParams.get("id") ?? "";
  if (!CALL_ID_REGEX.test(callIdString)) return getJsonResponse({ errorString: "id: a call's id." }, 400);
  return getJsonResponse({ answerString: await getReceivedAnswerString(workerEnvironment, { sessionLogIdInteger: Number(callIdString), userIdInteger: isAdminRow(workerEnvironment, userRow) ? null : userRow.id }) });
}

async function getPeopleResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getNotSignedInResponse();
  if (!isAdminRow(workerEnvironment, userRow)) return getJsonResponse({ errorString: "Only admins see the visitors." }, 403);
  const queryParams = new URL(request.url).searchParams;
  return getRefusedFilterResponse(queryParams, true) ?? getJsonResponse(await getHumanVisitorDict(workerEnvironment, getWindowStartString(queryParams)));
}

async function getVisitorResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getNotSignedInResponse();
  const queryParams = new URL(request.url).searchParams;
  const visitorKeyString = queryParams.get("key") ?? "";
  const isMine = visitorKeyString === `user:${userRow.id}`;
  if (!VISITOR_KEY_REGEX.test(visitorKeyString)) return getJsonResponse({ errorString: "key: a visitor's key." }, 400);
  if (!isMine && !isAdminRow(workerEnvironment, userRow)) return getJsonResponse({ errorString: "Only admins see other visitors." }, 403);
  const periodDict = { periodStartString: getIsoString(queryParams.get("from"), 0), periodEndString: getIsoString(queryParams.get("to"), Date.now()) };
  // The log outlives a deleted account, and ids were once handed out again, so nothing from before the sign-up is shown.
  const accountDict = await getVisitorAccountDict(workerEnvironment, visitorKeyString);
  const detailsDict = await getVisitorDetailsDict(workerEnvironment, { visitorKeyString, startString: accountDict?.signUpString ?? EPOCH_STRING, siteOriginString: new URL(request.url).origin }, periodDict);
  return detailsDict ? getJsonResponse({ ...detailsDict, accountDict }) : getJsonResponse({ errorString: "Nothing is logged for this visitor." }, 404);
}

function getNotSignedInResponse() {
  return getJsonResponse({ errorString: "Not signed in." }, 401);
}

function getRefusedFilterResponse(queryParams, isAdmin) {
  if (!DAY_LIST.includes(getDayInteger(queryParams))) return getJsonResponse({ errorString: `days: ${DAY_LIST.join(", ")}.` }, 400);
  return isEveryoneAsked(queryParams) && !isAdmin ? getJsonResponse({ errorString: "Only admins see everyone's calls." }, 403) : null;
}

function getFilterDict(queryParams, userRow) {
  const windowStartString = getWindowStartString(queryParams);
  if (isEveryoneAsked(queryParams)) return { userIdInteger: null, startString: windowStartString, isNotrackIncluded: queryParams.get("tests") === "1" };
  return { userIdInteger: userRow.id, startString: windowStartString > userRow.created_at ? windowStartString : userRow.created_at, isNotrackIncluded: true };
}

function getWindowStartString(queryParams) {
  return new Date(Date.now() - getDayInteger(queryParams) * DAY_MILLISECOND_INTEGER).toISOString();
}

function getDayInteger(queryParams) {
  return Number(queryParams.get("days") ?? 30);
}

function isEveryoneAsked(queryParams) {
  return queryParams.get("scope") === "everyone";
}

function getIsoString(timeString, defaultMillisecondInteger) {
  const millisecondInteger = Date.parse(timeString ?? "");
  return new Date(Number.isNaN(millisecondInteger) ? defaultMillisecondInteger : millisecondInteger).toISOString();
}
