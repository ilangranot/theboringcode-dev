// The API behind /decisions. A user sees only their own calls and details; the owner (OWNER_USER_ID) sees everyone's.
import { getJsonResponse } from "../account/http_response.js";
import { getDecisionResultDict } from "./decision_results.js";
import { getReceivedAnswerString } from "./received_answer.js";
import { getViewFactDict } from "./view_facts.js";
import { getVisitorAccountDict, getVisitorDetailsDict } from "./visitor_details.js";

const DAY_LIST = [7, 30, 90];
const DAY_MILLISECOND_INTEGER = 86400000;
const VISITOR_KEY_REGEX = /^(user:\d+|anon:[0-9a-f]{16})$/;
const CALL_ID_REGEX = /^\d{1,15}$/;
const EPOCH_STRING = new Date(0).toISOString();

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, env, userRow).
export const DECISION_ROUTE_HANDLER_DICT = {
  "GET /api/decisions": getDecisionsResponse,
  "GET /api/decisions/answer": getAnswerResponse,
  "GET /api/decisions/visitor": getVisitorResponse,
};

async function getDecisionsResponse(request, env, userRow) {
  if (!userRow) return getNotSignedInResponse();
  const queryParams = new URL(request.url).searchParams;
  const dayInteger = Number(queryParams.get("days") ?? 30);
  if (!DAY_LIST.includes(dayInteger)) return getJsonResponse({ errorString: `days: ${DAY_LIST.join(", ")}.` }, 400);
  const isOwner = isOwnerRow(env, userRow);
  const isEveryone = queryParams.get("scope") === "everyone";
  if (isEveryone && !isOwner) return getJsonResponse({ errorString: "Only the owner sees everyone's calls." }, 403);
  const windowStartString = new Date(Date.now() - dayInteger * DAY_MILLISECOND_INTEGER).toISOString();
  const startString = isEveryone || windowStartString > userRow.created_at ? windowStartString : userRow.created_at;
  const resultDict = await getDecisionResultDict(env, { userIdInteger: isEveryone ? null : userRow.id, startString, isNotrackIncluded: !isEveryone || queryParams.get("tests") === "1" });
  const { testCallInteger, ...factDict } = await getViewFactDict(env, userRow, windowStartString);
  return getJsonResponse({ ...resultDict, isOwner, factDict: isOwner ? { ...factDict, testCallInteger } : factDict });
}

async function getAnswerResponse(request, env, userRow) {
  if (!userRow) return getNotSignedInResponse();
  const callIdString = new URL(request.url).searchParams.get("id") ?? "";
  if (!CALL_ID_REGEX.test(callIdString)) return getJsonResponse({ errorString: "id: a call's id." }, 400);
  return getJsonResponse({ answerString: await getReceivedAnswerString(env, { sessionLogIdInteger: Number(callIdString), userIdInteger: isOwnerRow(env, userRow) ? null : userRow.id }) });
}

async function getVisitorResponse(request, env, userRow) {
  if (!userRow) return getNotSignedInResponse();
  const queryParams = new URL(request.url).searchParams;
  const visitorKeyString = queryParams.get("key") ?? "";
  const isMine = visitorKeyString === `user:${userRow.id}`;
  if (!VISITOR_KEY_REGEX.test(visitorKeyString)) return getJsonResponse({ errorString: "key: a visitor's key." }, 400);
  if (!isMine && !isOwnerRow(env, userRow)) return getJsonResponse({ errorString: "Only the owner sees other visitors." }, 403);
  const periodDict = { periodStartString: getIsoString(queryParams.get("from"), 0), periodEndString: getIsoString(queryParams.get("to"), Date.now()) };
  // The log outlives a deleted account and D1 can give its id to a new one, so nothing from before the sign-up is shown.
  const accountDict = await getVisitorAccountDict(env, visitorKeyString);
  const detailsDict = await getVisitorDetailsDict(env, { visitorKeyString, startString: accountDict?.signUpString ?? EPOCH_STRING, siteOriginString: new URL(request.url).origin }, periodDict);
  return detailsDict ? getJsonResponse({ ...detailsDict, accountDict }) : getJsonResponse({ errorString: "Nothing is logged for this visitor." }, 404);
}

function getNotSignedInResponse() {
  return getJsonResponse({ errorString: "Not signed in." }, 401);
}

function isOwnerRow(env, userRow) {
  return String(userRow.id) === env.OWNER_USER_ID;
}

function getIsoString(timeString, defaultMillisecondInteger) {
  const millisecondInteger = Date.parse(timeString ?? "");
  return new Date(Number.isNaN(millisecondInteger) ? defaultMillisecondInteger : millisecondInteger).toISOString();
}
