// What the runner (scripts/contributions/run_session.mjs, in GitHub Actions) asks of the site: a session to run, news of it, its result, and the way to Claude (bedrock_gateway.js).
// A session has two tokens: the agent's container holds only the one for Claude, so code from someone else's repo can't report a result.
import { getNewSessionTokenString, getTokenHashString } from "../account/account_crypto.js";
import { getJsonResponse } from "../account/http_response.js";
import { getBearerTokenString } from "../stats/stats_request.js";
import { GATEWAY_PATH_STRING, getBedrockGatewayResponse } from "./bedrock_gateway.js";
import { getSpendDict, getStartRefusalString } from "./contribution_budget.js";
import { setContributionOutcome } from "./contribution_outcome.js";
import { setContributionSchema } from "./contribution_schema.js";
import { getContributionSettingDict } from "./contribution_settings.js";
import { isContributeWorkflow } from "./runner_identity.js";

export const RUNNER_PATH_PREFIX_STRING = "/api/runner/";
const SILENT_MINUTE_INTEGER = 15;
const MAX_DIFF_CHARACTER_INTEGER = 500000;
const TEST_RESULT_LIST = ["passed", "failed", "not_run"];
const CLAIM_STRING = "UPDATE contribution_session SET status = 'running', model = ?, model_token_hash = ?, runner_token_hash = ?, started_at = ?, seen_at = ?, activity = 'Starting' "
  + "WHERE id = (SELECT id FROM contribution_session WHERE status = 'queued' ORDER BY id LIMIT 1) AND status = 'queued' RETURNING id, contribution_id, arm";
const RUNNER_ROUTE_HANDLER_DICT = {
  "POST /api/runner/claim": postClaimResponse,
  "POST /api/runner/progress": postProgressResponse,
  "POST /api/runner/finish": postFinishResponse,
};

/**
 * Answers the runner.
 *
 * @param {Request} request the HTTP request, with a bearer token: GitHub's for a claim, the session's own after it
 * @param {object} workerEnvironment Worker env with DB, BEDROCK_API_KEY, SITE_ORIGIN, MCP_ORIGIN and ASSETS
 * @param {object} executionContext the Worker's context
 * @returns {Promise<Response>} JSON, or a model's answer; 401 for a stranger
 */
export async function getRunnerResponse(request, workerEnvironment, executionContext) {
  const pathString = new URL(request.url).pathname;
  if (pathString.startsWith(`${GATEWAY_PATH_STRING}/`)) return getBedrockGatewayResponse(request, workerEnvironment, executionContext);
  const routeHandler = RUNNER_ROUTE_HANDLER_DICT[`${request.method} ${pathString}`];
  if (!routeHandler) return getJsonResponse({ errorString: "Not found." }, 404);
  await setContributionSchema(workerEnvironment);
  return routeHandler(request, workerEnvironment);
}

async function postClaimResponse(request, workerEnvironment) {
  if (!(await isContributeWorkflow(workerEnvironment, getBearerTokenString(request)))) return getJsonResponse({ errorString: "Only our own workflow may claim a session." }, 401);
  await setSilentSessionsFailed(workerEnvironment);
  const refusalString = getStartRefusalString(await getSpendDict(workerEnvironment));
  if (refusalString) return getJsonResponse({ sessionDict: null, reasonString: refusalString });
  const modelTokenString = getNewSessionTokenString();
  const runnerTokenString = getNewSessionTokenString();
  const settingDict = getContributionSettingDict();
  const nowString = new Date().toISOString();
  const sessionRow = await workerEnvironment.DB.prepare(CLAIM_STRING).bind(settingDict.agentModelString, await getTokenHashString(modelTokenString), await getTokenHashString(runnerTokenString), nowString, nowString).first();
  if (!sessionRow) return getJsonResponse({ sessionDict: null, reasonString: "Nothing is queued." });
  await workerEnvironment.DB.prepare("UPDATE contribution SET status = 'running' WHERE id = ? AND status = 'queued'").bind(sessionRow.contribution_id).run();
  const jobRow = await workerEnvironment.DB.prepare("SELECT full_name, image, COALESCE(contribution.setup_command, contribution_repository.setup_command) AS setup_command, COALESCE(contribution.test_command, contribution_repository.test_command) AS test_command, issue_number, base_sha FROM contribution JOIN contribution_repository ON contribution_repository.id = repository_id WHERE contribution.id = ?")
    .bind(sessionRow.contribution_id).first();
  return getJsonResponse({ sessionDict: { idInteger: sessionRow.id, modelTokenString, runnerTokenString, tbcMcpUrlString: sessionRow.arm === "with_tbc" ? `${workerEnvironment.MCP_ORIGIN}/mcp?notrack` : null,
    gatewayUrlString: `${workerEnvironment.SITE_ORIGIN}${GATEWAY_PATH_STRING}`, fullNameString: jobRow.full_name, imageString: jobRow.image, setupCommandString: jobRow.setup_command, testCommandString: jobRow.test_command,
    issueInteger: jobRow.issue_number, baseShaString: jobRow.base_sha, settingDict } });
}

async function postProgressResponse(request, workerEnvironment) {
  const { activityString = "" } = await request.json().catch(() => ({}));
  const updateResult = await workerEnvironment.DB.prepare("UPDATE contribution_session SET activity = ?, seen_at = ? WHERE runner_token_hash = ? AND status = 'running'")
    .bind(String(activityString).slice(0, 300), new Date().toISOString(), await getTokenHashString(getBearerTokenString(request))).run();
  return updateResult.meta.changes ? getJsonResponse({ isStopped: false }) : getJsonResponse({ isStopped: true }, 401);
}

async function postFinishResponse(request, workerEnvironment) {
  const resultDict = await request.json().catch(() => ({}));
  const isFinished = resultDict.isFinished === true && String(resultDict.diffString ?? "").length <= MAX_DIFF_CHARACTER_INTEGER;
  const sessionRow = await workerEnvironment.DB.prepare("UPDATE contribution_session SET status = ?, finished_at = ?, activity = NULL, test_before = ?, test_after = ?, tbc_call_count = ?, added_line_count = ?, removed_line_count = ?, summary = ?, diff = ? "
    + "WHERE runner_token_hash = ? AND status = 'running' RETURNING contribution_id")
    .bind(isFinished ? "finished" : "failed", new Date().toISOString(), getTestResultString(resultDict.testBeforeString), getTestResultString(resultDict.testAfterString), Number(resultDict.tbcCallInteger) || 0,
      Number(resultDict.addedLineInteger) || 0, Number(resultDict.removedLineInteger) || 0, String(resultDict.summaryString ?? "").slice(0, 4000), isFinished ? String(resultDict.diffString ?? "") : null,
      await getTokenHashString(getBearerTokenString(request))).first();
  if (!sessionRow) return getJsonResponse({ errorString: "No such running session." }, 401);
  await setContributionOutcome(workerEnvironment, sessionRow.contribution_id);
  return getJsonResponse({ isSaved: true });
}

async function setSilentSessionsFailed(workerEnvironment) {
  const oldestSeenString = new Date(Date.now() - SILENT_MINUTE_INTEGER * 60000).toISOString();
  const { results: silentRowList } = await workerEnvironment.DB.prepare("UPDATE contribution_session SET status = 'failed', finished_at = ?, activity = NULL, summary = 'The runner went silent.' WHERE status = 'running' AND seen_at < ? RETURNING contribution_id")
    .bind(new Date().toISOString(), oldestSeenString).all();
  for (const { contribution_id: contributionIdInteger } of silentRowList) await setContributionOutcome(workerEnvironment, contributionIdInteger);
}

function getTestResultString(resultString) {
  return TEST_RESULT_LIST.includes(resultString) ? resultString : "not_run";
}
