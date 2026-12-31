// The only way a session's agent reaches Claude: Claude Code thinks this is Amazon Bedrock, and its key is the session's own short-lived token.
// Each call is checked against the limits, sent on with our real key, which never leaves this Worker, and its tokens are counted for the session and for Grafana.
import { getCostMicrodollarInteger } from "theboringcode-mcp/src/agent/model_settings.js";
import { getTokenHashString } from "../account/account_crypto.js";
import { getJsonResponse } from "../account/http_response.js";
import { getBearerTokenString } from "../stats/stats_request.js";
import { addTokenUsage } from "../stats/token_usage.js";
import { getEventStreamByteArray } from "./bedrock_stream.js";
import { getCallRefusalString, getSpendDict } from "./contribution_budget.js";
import { setContributionSchema } from "./contribution_schema.js";
import { isAgentModel } from "./contribution_settings.js";

export const GATEWAY_PATH_STRING = "/api/runner/bedrock";
export const CONTRIBUTION_STREAM_STRING = "contributions";
const BEDROCK_URL_STRING = "https://bedrock-runtime.us-east-1.amazonaws.com";
const CALL_PATH_REGEX = /\/model\/(?:global|us)\.anthropic\.([a-z0-9-]+)\/(invoke|invoke-with-response-stream)$/;

/**
 * Passes one model call of a session to Amazon Bedrock.
 *
 * @param {Request} request Claude Code's Bedrock request, with the session's model token as its bearer token
 * @param {object} workerEnvironment Worker env with DB and BEDROCK_API_KEY
 * @param {object} executionContext the Worker's context, which keeps a call going for up to 30 seconds after the agent hangs up
 * @returns {Promise<Response>} Bedrock's answer, whole or as an event stream, as it was asked for; 401 without a valid token, 403 for another model or once a limit is reached
 */
export async function getBedrockGatewayResponse(request, workerEnvironment, executionContext) {
  await setContributionSchema(workerEnvironment);
  const sessionRow = await workerEnvironment.DB.prepare("SELECT id, status, started_at, microdollar FROM contribution_session WHERE model_token_hash = ?").bind(await getTokenHashString(getBearerTokenString(request))).first();
  if (!sessionRow) return getJsonResponse({ message: "Unknown session." }, 401);
  const [, modelString, actionString] = decodeURIComponent(new URL(request.url).pathname).match(CALL_PATH_REGEX) ?? [];
  if (request.method !== "POST" || !modelString || !isAgentModel(modelString)) return getJsonResponse({ message: "Not a model of contributions.json." }, 403);
  const refusalString = getCallRefusalString(await getSpendDict(workerEnvironment), sessionRow);
  if (refusalString) return getJsonResponse({ message: refusalString }, 403);
  const requestBuffer = await request.arrayBuffer();
  const answerPromise = getAnswerDict(workerEnvironment, modelString, requestBuffer).then(async (answerDict) => {
    if (answerDict.messageDict) await addSessionUsage(workerEnvironment, sessionRow.id, modelString, answerDict.messageDict.usage);
    return answerDict;
  });
  executionContext.waitUntil(answerPromise.catch(() => {}));
  const { errorResponse, messageDict } = await answerPromise;
  if (errorResponse) return errorResponse;
  return actionString === "invoke" ? getJsonResponse(messageDict) : new Response(getEventStreamByteArray(messageDict), { headers: { "Content-Type": "application/vnd.amazon.eventstream", "x-amzn-bedrock-content-type": "application/json" } });
}

async function getAnswerDict(workerEnvironment, modelString, requestBuffer) {
  const bedrockResponse = await fetch(`${BEDROCK_URL_STRING}/model/global.anthropic.${modelString}/invoke`, {
    method: "POST", headers: { Authorization: `Bearer ${workerEnvironment.BEDROCK_API_KEY}`, "Content-Type": "application/json" }, body: requestBuffer });
  return bedrockResponse.ok ? { messageDict: await bedrockResponse.json() } : { errorResponse: bedrockResponse };
}

async function addSessionUsage(workerEnvironment, sessionIdInteger, modelString, claudeUsageDict) {
  const microdollarInteger = getCostMicrodollarInteger(claudeUsageDict, modelString);
  await workerEnvironment.DB.prepare("UPDATE contribution_session SET microdollar = microdollar + ?, token_count = token_count + ?, call_count = call_count + 1 WHERE id = ?")
    .bind(microdollarInteger, getTokenCountInteger(claudeUsageDict), sessionIdInteger).run();
  await addTokenUsage(workerEnvironment, CONTRIBUTION_STREAM_STRING, modelString, { ...claudeUsageDict, cost_microdollar: microdollarInteger });
}

function getTokenCountInteger(claudeUsageDict) {
  return (claudeUsageDict.input_tokens || 0) + (claudeUsageDict.output_tokens || 0) + (claudeUsageDict.cache_read_input_tokens || 0) + (claudeUsageDict.cache_creation_input_tokens || 0);
}
