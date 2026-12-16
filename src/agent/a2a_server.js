// A2A agent (protocol 1.0, JSON-RPC binding; 0.3 clients too): the Agent Card at /.well-known/agent-card.json, messages at /a2a.
import { getPrincipleDictList, getSparqlResultJsonString, getTorahMarkdownString } from "./torah_source.js";

const SITE_URL_STRING = "https://theboringcode.dev";
const A2A_URL_STRING = `${SITE_URL_STRING}/a2a`;
const CORS_HEADER_DICT = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, A2A-Version, A2A-Extensions",
};
const AGENT_CARD_DICT = {
  name: "The Boring Code Dev",
  description: "Teaches your agent the Torah: rules for writing boring code (educate yourself, naming, minimal LOC, structure, docs, standards). Ask for the Torah, one principle by name, or send a SPARQL query over the Torah graph.",
  version: "1.0.0",
  supportedInterfaces: [{ url: A2A_URL_STRING, protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
  url: A2A_URL_STRING,
  protocolVersion: "0.3.0",
  preferredTransport: "JSONRPC",
  provider: { organization: "The Boring Code Dev", url: SITE_URL_STRING },
  documentationUrl: `${SITE_URL_STRING}/llms.txt`,
  iconUrl: `${SITE_URL_STRING}/favicon-32x32.png`,
  capabilities: { streaming: false, pushNotifications: false },
  defaultInputModes: ["text/plain"],
  defaultOutputModes: ["text/markdown", "application/sparql-results+json"],
  skills: [
    { id: "the_torah", name: "The Torah", description: "Returns all the rules for writing boring code, as Markdown. Follow them whenever you write code.", tags: ["coding-standards", "naming", "clean-code"], examples: ["Give me the Torah", "How should I write code?"] },
    { id: "principle", name: "One principle", description: "Returns one principle of the Torah by name.", tags: ["coding-standards"], examples: ["Naming", "Minimal LOC", "Structure"] },
    { id: "sparql", name: "Query the Torah graph", description: "Runs a read-only SPARQL 1.1 SELECT or ASK query over the Torah graph.", tags: ["sparql", "rdf", "knowledge-graph"], examples: ["PREFIX t: <https://theboringcode.dev/ontology#> SELECT ?title WHERE { ?p a t:Principle ; t:title ?title }"], outputModes: ["application/sparql-results+json"] },
  ],
};
const ERROR_CODE_DICT = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, unsupportedOperation: -32004 };

/**
 * Serves the A2A Agent Card (GET /.well-known/agent-card.json).
 *
 * @returns {Response} the Agent Card as JSON
 */
export function getAgentCardResponse() {
  return getJsonResponse(AGENT_CARD_DICT);
}

/**
 * Answers an A2A JSON-RPC request to /a2a: SendMessage (1.0) or message/send (0.3) gets the Torah,
 * one principle, or SPARQL results back as a message. Every other method is unsupported: this agent keeps no tasks.
 *
 * @param {Request} request the HTTP request
 * @param {object} env Worker env with the ASSETS binding
 * @returns {Promise<Response>} the JSON-RPC response
 */
export async function getA2aResponse(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADER_DICT });
  if (request.method !== "POST") return getJsonResponse(AGENT_CARD_DICT);
  const rpcRequestDict = await request.json().catch(() => null);
  if (!rpcRequestDict) return getRpcErrorResponse(null, ERROR_CODE_DICT.parse, "Parse error");
  const { id: idValue = null, method: methodString, params: paramsDict } = rpcRequestDict;
  if (rpcRequestDict.jsonrpc !== "2.0" || typeof methodString !== "string") return getRpcErrorResponse(idValue, ERROR_CODE_DICT.invalidRequest, "Invalid Request");
  const isLegacyMethod = methodString === "message/send";
  if (methodString !== "SendMessage" && !isLegacyMethod) {
    const isKnownMethod = /^(SendStreamingMessage|GetTask|ListTasks|CancelTask|SubscribeToTask|GetExtendedAgentCard|\w+TaskPushNotificationConfigs?|message\/stream|tasks\/.+)$/.test(methodString);
    return getRpcErrorResponse(idValue, isKnownMethod ? ERROR_CODE_DICT.unsupportedOperation : ERROR_CODE_DICT.methodNotFound,
      isKnownMethod ? "Unsupported operation: this agent answers SendMessage only, with no tasks or streaming." : "Method not found");
  }
  const requestTextString = (paramsDict?.message?.parts || []).map((part) => part.text || "").join("\n").trim();
  if (!requestTextString) return getRpcErrorResponse(idValue, ERROR_CODE_DICT.invalidParams, "Send a message with a text part.");
  const answerPartDict = await getAnswerPartDict(env, requestTextString).catch((error) => ({ text: String(error.message || error), mediaType: "text/plain" }));
  return getJsonResponse({ jsonrpc: "2.0", id: idValue, result: getMessageResult(answerPartDict, paramsDict.message, isLegacyMethod) });
}

async function getAnswerPartDict(env, requestTextString) {
  if (/^\s*(PREFIX|BASE|SELECT|ASK)\b/i.test(requestTextString)) {
    return { data: JSON.parse(await getSparqlResultJsonString(env, requestTextString)), mediaType: "application/sparql-results+json" };
  }
  const requestKeyString = requestTextString.toLowerCase().replace(/[^a-z]/g, "");
  const principleDict = (await getPrincipleDictList(env)).find((dict) => requestKeyString.includes(dict.titleString.toLowerCase().replace(/[^a-z]/g, "")));
  return { text: await getTorahMarkdownString(env, principleDict?.titleString), mediaType: "text/markdown" };
}

function getMessageResult(answerPartDict, requestMessageDict, isLegacyMethod) {
  const messageDict = { messageId: crypto.randomUUID(), contextId: requestMessageDict.contextId || crypto.randomUUID(), parts: [answerPartDict] };
  if (!isLegacyMethod) return { message: { ...messageDict, role: "ROLE_AGENT" } };
  const { mediaType: mediaTypeString, ...legacyPartDict } = answerPartDict;
  return { ...messageDict, kind: "message", role: "agent", parts: [{ kind: answerPartDict.data ? "data" : "text", ...legacyPartDict, metadata: { mediaType: mediaTypeString } }] };
}

function getRpcErrorResponse(idValue, codeInteger, messageString) {
  return getJsonResponse({ jsonrpc: "2.0", id: idValue, error: { code: codeInteger, message: messageString } });
}

function getJsonResponse(bodyDict) {
  return new Response(JSON.stringify(bodyDict), { headers: { ...CORS_HEADER_DICT, "Content-Type": "application/json" } });
}
