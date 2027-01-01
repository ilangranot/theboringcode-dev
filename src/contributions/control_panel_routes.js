// The API behind /cp, for admins only: the repos we contribute to, the contributions and their sessions, and the switches. Approving one, which opens a pull request from the owner's GitHub account, is the owner's alone, by hand or automatically.
import { getJsonResponse } from "../account/http_response.js";
import { isOwnerRow } from "../account/user_role.js";
import { ANSWER_ROUTE_HANDLER_DICT } from "./answer_routes.js";
import { COMPARISON_ROUTE_HANDLER_DICT } from "./comparison_routes.js";
import { isImageName } from "./container_image.js";
import { getApprovalRefusalString } from "./contribution_approval.js";
import { getSpendDict, getStartRefusalString } from "./contribution_budget.js";
import { getContributionSettingDict } from "./contribution_settings.js";
import { getStartedContributionDict } from "./contribution_start.js";
import { isFullName } from "./full_name.js";
import { getAdminHandler, getBodyDict, getErrorResponse, getOwnerHandler } from "./panel_request.js";
import { getInstructionString } from "./suggestion_instruction.js";
import { SUGGESTION_ROUTE_HANDLER_DICT } from "./suggestion_routes.js";

const POLICY_URL_REGEX = /^https:\/\/\S+$/;
const MAX_CONTRIBUTION_INTEGER = 100;
const SESSION_COLUMN_STRING = "id, contribution_id, arm, status, model, created_at, started_at, seen_at, finished_at, activity, call_count, token_count, microdollar, test_before, test_after, tbc_call_count, added_line_count, removed_line_count, summary";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow).
export const CONTROL_PANEL_ROUTE_HANDLER_DICT = {
  "GET /api/cp": getAdminHandler(getOverviewResponse),
  "GET /api/cp/diffs": getAdminHandler(getDiffsResponse),
  "POST /api/cp/repository": getAdminHandler(postRepositoryResponse),
  "POST /api/cp/contribution": getAdminHandler(postContributionResponse),
  "POST /api/cp/stop": getAdminHandler(postStopResponse),
  "PUT /api/cp/pause": getAdminHandler(putPauseResponse),
  "PUT /api/cp/auto-approval": getOwnerHandler(putAutoApprovalResponse),
  "POST /api/cp/decision": getOwnerHandler(postDecisionResponse),
  ...SUGGESTION_ROUTE_HANDLER_DICT,
  ...COMPARISON_ROUTE_HANDLER_DICT,
  ...ANSWER_ROUTE_HANDLER_DICT,
};

async function getOverviewResponse(_request, workerEnvironment, userRow) {
  const { results: repositoryRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution_repository ORDER BY full_name").all();
  const { results: contributionRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution ORDER BY id DESC LIMIT ?").bind(MAX_CONTRIBUTION_INTEGER).all();
  const { results: sessionRowList } = await workerEnvironment.DB.prepare(`SELECT ${SESSION_COLUMN_STRING} FROM contribution_session WHERE contribution_id >= ? ORDER BY id`).bind(contributionRowList.at(-1)?.id ?? 0).all();
  const { results: lessonRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution_lesson").all();
  const { results: answerRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution_answer").all();
  const { results: suggestionRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution_suggestion WHERE status = 'open' ORDER BY star_count DESC").all();
  const spendDict = await getSpendDict(workerEnvironment);
  return getJsonResponse({ isOwner: isOwnerRow(workerEnvironment, userRow), usernameString: userRow.username, settingDict: getContributionSettingDict(), spendDict, startRefusalString: getStartRefusalString(spendDict), repositoryRowList, suggestionRowList, instructionString: await getInstructionString(workerEnvironment),
    contributionList: contributionRowList.map(({ progress_json: progressJsonString, ...contributionRow }) => ({ ...contributionRow, progressDict: JSON.parse(progressJsonString), lessonRow: lessonRowList.find((lessonRow) => lessonRow.contribution_id === contributionRow.id) ?? null,
      answerRow: getAnswerRow(answerRowList, contributionRow.id),
      sessionList: sessionRowList.filter((sessionRow) => sessionRow.contribution_id === contributionRow.id) })) });
}

async function getDiffsResponse(request, workerEnvironment) {
  const contributionIdInteger = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(contributionIdInteger) || contributionIdInteger < 1) return getErrorResponse("id: a contribution's id.");
  const { results: diffRowList } = await workerEnvironment.DB.prepare("SELECT arm, diff FROM contribution_session WHERE contribution_id = ?").bind(contributionIdInteger).all();
  return getJsonResponse({ diffByArmDict: Object.fromEntries(diffRowList.map(({ arm, diff }) => [arm, diff ?? ""])) });
}

async function postRepositoryResponse(request, workerEnvironment) {
  const { fullNameString = "", imageString = "", setupCommandString = "", testCommandString = "", policyUrlString = "", isAiWelcome } = await getBodyDict(request);
  if (!isFullName(fullNameString)) return getErrorResponse("Repo: owner/name, as on GitHub.");
  if (!isImageName(imageString)) return getErrorResponse("Docker image: e.g. node:24 or python:3.14.");
  if (!setupCommandString.trim() || !testCommandString.trim()) return getErrorResponse("Give the commands that install and test the repo.");
  if (isAiWelcome !== true || !POLICY_URL_REGEX.test(policyUrlString)) return getErrorResponse("Read the repo's contributing guide, link it, and confirm it accepts AI-assisted contributions.");
  await workerEnvironment.DB.prepare("INSERT INTO contribution_repository (full_name, image, setup_command, test_command, policy_url, created_at) VALUES (?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT (full_name) DO UPDATE SET image = excluded.image, setup_command = excluded.setup_command, test_command = excluded.test_command, policy_url = excluded.policy_url")
    .bind(fullNameString, imageString, setupCommandString.trim(), testCommandString.trim(), policyUrlString, new Date().toISOString()).run();
  return new Response(null, { status: 204 });
}

async function postContributionResponse(request, workerEnvironment) {
  const { repositoryIdInteger, issueInteger, issueTitleString = "" } = await getBodyDict(request);
  if (!Number.isInteger(issueInteger) || !issueTitleString.trim()) return getErrorResponse("Pick an issue of the repo.");
  const { idInteger, refusalString } = await getStartedContributionDict(workerEnvironment, { repositoryIdInteger, issueInteger, issueTitleString });
  return refusalString ? getErrorResponse(refusalString, 409) : getJsonResponse({ idInteger }, 201);
}

async function postStopResponse(request, workerEnvironment) {
  const { contributionIdInteger } = await getBodyDict(request);
  const updateResult = await workerEnvironment.DB.prepare("UPDATE contribution SET status = 'stopped' WHERE id = ? AND status IN ('queued', 'running')").bind(contributionIdInteger ?? 0).run();
  if (!updateResult.meta.changes) return getErrorResponse("It isn't running.", 409);
  // Its agents are cut off from Claude at once; their runner notices at its next report.
  await workerEnvironment.DB.prepare("UPDATE contribution_session SET status = 'stopped', finished_at = ?, activity = NULL WHERE contribution_id = ? AND status IN ('queued', 'running')").bind(new Date().toISOString(), contributionIdInteger).run();
  return new Response(null, { status: 204 });
}

async function putPauseResponse(request, workerEnvironment) {
  const { isPaused } = await getBodyDict(request);
  if (typeof isPaused !== "boolean") return getErrorResponse("isPaused: true or false.");
  await workerEnvironment.DB.prepare("INSERT INTO contribution_control (id, is_paused) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET is_paused = excluded.is_paused").bind(isPaused ? 1 : 0).run();
  return new Response(null, { status: 204 });
}

async function putAutoApprovalResponse(request, workerEnvironment) {
  const { isAutoApproveOn } = await getBodyDict(request);
  if (typeof isAutoApproveOn !== "boolean") return getErrorResponse("isAutoApproveOn: true or false.");
  await workerEnvironment.DB.prepare("INSERT INTO contribution_control (id, is_paused, is_auto_approve_on) VALUES (1, 0, ?) ON CONFLICT (id) DO UPDATE SET is_auto_approve_on = excluded.is_auto_approve_on").bind(isAutoApproveOn ? 1 : 0).run();
  return new Response(null, { status: 204 });
}

async function postDecisionResponse(request, workerEnvironment) {
  const { contributionIdInteger, isApproved } = await getBodyDict(request);
  if (typeof isApproved !== "boolean") return getErrorResponse("isApproved: true or false.");
  const refusalString = isApproved ? await getApprovalRefusalString(workerEnvironment, contributionIdInteger ?? 0) : "";
  if (refusalString) return getErrorResponse(refusalString, 409);
  const updateResult = await workerEnvironment.DB.prepare("UPDATE contribution SET status = ?, decided_at = ? WHERE id = ? AND status = 'ready'").bind(isApproved ? "approved" : "rejected", new Date().toISOString(), contributionIdInteger ?? 0).run();
  return updateResult.meta.changes ? new Response(null, { status: 204 }) : getErrorResponse("It isn't waiting for a decision.", 409);
}

function getAnswerRow(answerRowList, contributionIdInteger) {
  const answerRow = answerRowList.find((candidateRow) => candidateRow.contribution_id === contributionIdInteger);
  if (!answerRow) return null;
  const { message_json: messageJsonString, ...shownAnswerRow } = answerRow;
  return { ...shownAnswerRow, messageDictList: JSON.parse(messageJsonString) };
}
