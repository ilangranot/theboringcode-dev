// The API behind /cp, for admins only: the repos we contribute to, the contributions and their sessions, and the switches. Approving one, which opens a pull request from the owner's GitHub account, is the owner's alone.
import { getJsonResponse } from "../account/http_response.js";
import { isAdminRow, isOwnerRow } from "../account/user_role.js";
import { getSpendDict, getStartRefusalString } from "./contribution_budget.js";
import { setContributionSchema } from "./contribution_schema.js";
import { getContributionSettingDict } from "./contribution_settings.js";

const FULL_NAME_REGEX = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;
const IMAGE_REGEX = /^[a-z0-9][a-z0-9./_-]*(?::[\w.-]+)?$/;
const SHA_REGEX = /^[0-9a-f]{40}$/;
const POLICY_URL_REGEX = /^https:\/\/\S+$/;
const MAX_CONTRIBUTION_INTEGER = 100;
const ARM_LIST = ["with_tbc", "without_tbc"];
const SESSION_COLUMN_STRING = "id, contribution_id, arm, status, model, created_at, started_at, seen_at, finished_at, activity, call_count, token_count, microdollar, test_before, test_after, tbc_call_count, added_line_count, removed_line_count, summary";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow).
export const CONTROL_PANEL_ROUTE_HANDLER_DICT = {
  "GET /api/cp": getAdminHandler(getOverviewResponse),
  "GET /api/cp/diffs": getAdminHandler(getDiffsResponse),
  "POST /api/cp/repository": getAdminHandler(postRepositoryResponse),
  "POST /api/cp/contribution": getAdminHandler(postContributionResponse),
  "POST /api/cp/stop": getAdminHandler(postStopResponse),
  "PUT /api/cp/pause": getAdminHandler(putPauseResponse),
  "POST /api/cp/decision": getAdminHandler(postDecisionResponse),
};

function getAdminHandler(routeHandler) {
  return async (request, workerEnvironment, userRow) => {
    if (!userRow) return getErrorResponse("Not signed in.", 401);
    if (!isAdminRow(workerEnvironment, userRow)) return getErrorResponse("Only admins use the control panel.", 403);
    await setContributionSchema(workerEnvironment);
    return routeHandler(request, workerEnvironment, userRow);
  };
}

async function getOverviewResponse(_request, workerEnvironment, userRow) {
  const { results: repositoryRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution_repository ORDER BY full_name").all();
  const { results: contributionRowList } = await workerEnvironment.DB.prepare("SELECT * FROM contribution ORDER BY id DESC LIMIT ?").bind(MAX_CONTRIBUTION_INTEGER).all();
  const { results: sessionRowList } = await workerEnvironment.DB.prepare(`SELECT ${SESSION_COLUMN_STRING} FROM contribution_session WHERE contribution_id >= ? ORDER BY id`).bind(contributionRowList.at(-1)?.id ?? 0).all();
  const spendDict = await getSpendDict(workerEnvironment);
  return getJsonResponse({ isOwner: isOwnerRow(workerEnvironment, userRow), usernameString: userRow.username, settingDict: getContributionSettingDict(), spendDict, startRefusalString: getStartRefusalString(spendDict), repositoryRowList,
    contributionList: contributionRowList.map((contributionRow) => ({ ...contributionRow, sessionList: sessionRowList.filter((sessionRow) => sessionRow.contribution_id === contributionRow.id) })) });
}

async function getDiffsResponse(request, workerEnvironment) {
  const contributionIdInteger = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(contributionIdInteger) || contributionIdInteger < 1) return getErrorResponse("id: a contribution's id.");
  const { results: diffRowList } = await workerEnvironment.DB.prepare("SELECT arm, diff FROM contribution_session WHERE contribution_id = ?").bind(contributionIdInteger).all();
  return getJsonResponse({ diffByArmDict: Object.fromEntries(diffRowList.map(({ arm, diff }) => [arm, diff ?? ""])) });
}

async function postRepositoryResponse(request, workerEnvironment) {
  const { fullNameString = "", imageString = "", setupCommandString = "", testCommandString = "", policyUrlString = "", isAiWelcome } = await getBodyDict(request);
  if (!FULL_NAME_REGEX.test(fullNameString)) return getErrorResponse("Repo: owner/name, as on GitHub.");
  if (!IMAGE_REGEX.test(imageString)) return getErrorResponse("Docker image: e.g. node:24 or python:3.14.");
  if (!setupCommandString.trim() || !testCommandString.trim()) return getErrorResponse("Give the commands that install and test the repo.");
  if (isAiWelcome !== true || !POLICY_URL_REGEX.test(policyUrlString)) return getErrorResponse("Read the repo's contributing guide, link it, and confirm it accepts AI-assisted contributions.");
  await workerEnvironment.DB.prepare("INSERT INTO contribution_repository (full_name, image, setup_command, test_command, policy_url, created_at) VALUES (?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT (full_name) DO UPDATE SET image = excluded.image, setup_command = excluded.setup_command, test_command = excluded.test_command, policy_url = excluded.policy_url")
    .bind(fullNameString, imageString, setupCommandString.trim(), testCommandString.trim(), policyUrlString, new Date().toISOString()).run();
  return new Response(null, { status: 204 });
}

async function postContributionResponse(request, workerEnvironment) {
  const { repositoryIdInteger, issueInteger, issueTitleString = "", baseShaString = "" } = await getBodyDict(request);
  if (!Number.isInteger(issueInteger) || !issueTitleString.trim() || !SHA_REGEX.test(baseShaString)) return getErrorResponse("Pick an issue of the repo.");
  const nowString = new Date().toISOString();
  const contributionRow = await workerEnvironment.DB.prepare("INSERT INTO contribution (repository_id, issue_number, issue_title, base_sha, status, created_at) SELECT id, ?, ?, ?, 'queued', ? FROM contribution_repository WHERE id = ? RETURNING id")
    .bind(issueInteger, issueTitleString.trim().slice(0, 300), baseShaString, nowString, repositoryIdInteger ?? 0).first();
  if (!contributionRow) return getErrorResponse("No such repo.", 404);
  await workerEnvironment.DB.batch(ARM_LIST.map((armString) => workerEnvironment.DB.prepare("INSERT INTO contribution_session (contribution_id, arm, status, created_at) VALUES (?, ?, 'queued', ?)").bind(contributionRow.id, armString, nowString)));
  return getJsonResponse({ idInteger: contributionRow.id }, 201);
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

async function postDecisionResponse(request, workerEnvironment, userRow) {
  const { contributionIdInteger, isApproved } = await getBodyDict(request);
  if (typeof isApproved !== "boolean") return getErrorResponse("isApproved: true or false.");
  if (!isOwnerRow(workerEnvironment, userRow)) return getErrorResponse("Only the owner decides: the pull request comes from their GitHub account.", 403);
  const contributionRow = await workerEnvironment.DB.prepare("SELECT repository_id, (SELECT diff FROM contribution_session WHERE contribution_id = contribution.id AND arm = 'with_tbc') AS diff FROM contribution WHERE id = ? AND status = 'ready'").bind(contributionIdInteger ?? 0).first();
  if (!contributionRow) return getErrorResponse("It isn't waiting for a decision.", 409);
  if (isApproved && !contributionRow.diff) return getErrorResponse("The session with TBC changed nothing, so there is nothing to send.", 409);
  if (isApproved && await isRepositoryFull(workerEnvironment, contributionRow.repository_id)) return getErrorResponse("This repo already has as many open pull requests from us as contributions.json allows.", 409);
  await workerEnvironment.DB.prepare("UPDATE contribution SET status = ?, decided_at = ? WHERE id = ? AND status = 'ready'").bind(isApproved ? "approved" : "rejected", new Date().toISOString(), contributionIdInteger).run();
  return new Response(null, { status: 204 });
}

async function isRepositoryFull(workerEnvironment, repositoryIdInteger) {
  const { open_count: openInteger } = await workerEnvironment.DB.prepare("SELECT COUNT(*) AS open_count FROM contribution WHERE repository_id = ? AND status IN ('approved', 'submitted')").bind(repositoryIdInteger).first();
  return openInteger >= getContributionSettingDict().maxOpenPullRequestInteger;
}

function getBodyDict(request) {
  return request.json().catch(() => ({}));
}

function getErrorResponse(errorString, statusInteger = 400) {
  return getJsonResponse({ errorString }, statusInteger);
}
