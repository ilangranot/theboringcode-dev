// Integration tests: boots the real Worker locally (wrangler's unstable_startWorker) and fetches its routes.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { unstable_startWorker } from "wrangler";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const SITE_URL_STRING = "https://theboringcode.dev";
const PREFIX_STRING = "PREFIX t: <https://theboringcode.dev/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> ";
let worker;

before(async () => {
  worker = await getStartedWorkerByOrigin("theboringcode.dev", true);
});
after(() => worker?.dispose());

test("SELECT returns SPARQL JSON results with CORS", async () => {
  const response = await getSparqlResponseByQuery(`${PREFIX_STRING}SELECT ?title WHERE { ?p a t:Principle ; t:title ?title ; t:order ?o } ORDER BY ?o`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^application\/sparql-results\+json/);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  const titleList = (await response.json()).results.bindings.map((binding) => binding.title.value);
  assert.deepEqual(titleList, ["Educate yourself", "Naming", "Minimal LOC", "Structure", "Docs", "Standards"]);
});

test("CONSTRUCT on one line after PREFIX returns Turtle", async () => {
  const response = await getSparqlResponseByQuery(`${PREFIX_STRING}CONSTRUCT { ?r rdfs:label ?l } WHERE { ?r t:partOf t:naming ; rdfs:label ?l }`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/turtle/);
  assert.match(await response.text(), /Booleans: isSomeBoolean/);
});

test("DESCRIBE returns Turtle", async () => {
  const response = await getSparqlResponseByQuery("DESCRIBE <https://theboringcode.dev/ontology#standards>");
  assert.match(response.headers.get("content-type"), /^text\/turtle/);
  assert.match(await response.text(), /05_standards\.md/);
});

test("POST application/sparql-query and POST form both work", async () => {
  const queryString = `${PREFIX_STRING}ASK { t:naming a t:Principle }`;
  const directResponse = await worker.fetch(`${SITE_URL_STRING}/sparql`, { method: "POST", headers: { "Content-Type": "application/sparql-query" }, body: queryString });
  const formResponse = await worker.fetch(`${SITE_URL_STRING}/sparql`, { method: "POST", body: new URLSearchParams({ query: queryString }) });
  assert.equal((await directResponse.json()).boolean, true);
  assert.equal((await formResponse.json()).boolean, true);
});

test("bad or missing query is a 400; OPTIONS preflight is a 204", async () => {
  assert.equal((await getSparqlResponseByQuery("SELEC nope")).status, 400);
  assert.equal((await worker.fetch(`${SITE_URL_STRING}/sparql`)).status, 400);
  const preflightResponse = await worker.fetch(`${SITE_URL_STRING}/sparql`, { method: "OPTIONS" });
  assert.equal(preflightResponse.status, 204);
  assert.match(preflightResponse.headers.get("access-control-allow-methods"), /POST/);
});

test("/graph is HTML with a Markdown twin in the Link header", async () => {
  const response = await worker.fetch(`${SITE_URL_STRING}/graph`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/html/);
  assert.match(response.headers.get("link"), /<\/graph\.md>; rel="alternate"/);
  assert.match(await response.text(), /yasgui/);
});

test("Accept: text/markdown gets the Markdown twin of / and /graph", async () => {
  for (const [pathString, headingString] of [["/", "# The Boring Code Dev"], ["/graph", "# The Torah as a graph"]]) {
    const response = await worker.fetch(`${SITE_URL_STRING}${pathString}`, { headers: { Accept: "text/markdown" } });
    assert.match(response.headers.get("content-type"), /^text\/markdown/);
    assert.match(await response.text(), new RegExp(`^${headingString}$`, "m"));
  }
});

test("each principle and the graph files are served with their types", async () => {
  for (const [pathString, typeRegExp] of [["/the_torah/01_naming.md", /^text\/markdown/], ["/the_torah.md", /^text\/markdown/], ["/ontology/torah.ttl", /^text\/turtle/], ["/llms.txt", /^text\/plain/]]) {
    const response = await worker.fetch(`${SITE_URL_STRING}${pathString}`);
    assert.equal(response.status, 200, pathString);
    assert.match(response.headers.get("content-type"), typeRegExp, pathString);
  }
});

test("www and http redirect to https://theboringcode.dev", async () => {
  for (const [hostnameString, isSecure] of [["www.theboringcode.dev", true], ["theboringcode.dev", false]]) {
    const originWorker = await getStartedWorkerByOrigin(hostnameString, isSecure);
    const response = await originWorker.fetch(`${SITE_URL_STRING}/graph`, { redirect: "manual" });
    await originWorker.dispose();
    assert.equal(response.status, 301, hostnameString);
    assert.equal(response.headers.get("location"), `${SITE_URL_STRING}/graph`);
  }
});

async function getStartedWorkerByOrigin(hostnameString, isSecure) {
  const startedWorker = await unstable_startWorker({ config: "wrangler.jsonc", dev: { server: { port: 0 }, inspector: false, origin: { hostname: hostnameString, secure: isSecure } } });
  await startedWorker.ready;
  return startedWorker;
}

test("graph.md's whole-Torah query returns every block of every principle, in order", async () => {
  const graphMarkdownString = await (await worker.fetch(`${SITE_URL_STRING}/graph.md`)).text();
  const wholeTorahQueryString = graphMarkdownString.match(/```sparql\n([\s\S]*?)```/)[1];
  const bindingList = (await (await getSparqlResponseByQuery(wholeTorahQueryString)).json()).results.bindings;
  assert.equal(bindingList.length, await getBlockCountInteger());
  assert.equal(bindingList[0].principle.value, "Educate yourself");
  assert.equal(bindingList.at(-1).principle.value, "Standards");
  bindingList.forEach((binding) => assert.ok(binding.text || binding.code, binding.label.value));
});

test("the /graph page's default query gives every block its text as rdfs:comment", async () => {
  const graphHtmlString = await (await worker.fetch(`${SITE_URL_STRING}/graph`)).text();
  const defaultQueryString = graphHtmlString.match(/TORAH_QUERY_STRING = `([\s\S]*?)`;/)[1];
  const turtleString = await (await getSparqlResponseByQuery(defaultQueryString)).text();
  assert.equal(turtleString.match(/rdf-schema#comment>/g).length, await getBlockCountInteger());
});

test("MCP: a client connects to /mcp, finds the tools, gets the Torah and one principle", async () => {
  const mcpClient = new Client({ name: "test", version: "1.0.0" });
  await mcpClient.connect(new StreamableHTTPClientTransport(new URL(`${SITE_URL_STRING}/mcp`), { fetch: (url, init) => worker.fetch(url, init) }));
  assert.match(mcpClient.getInstructions(), /call get_the_torah first/);
  assert.deepEqual((await mcpClient.listTools()).tools.map((tool) => tool.name), ["get_the_torah", "list_principles", "query_the_torah"]);
  const wholeTorahString = (await mcpClient.callTool({ name: "get_the_torah", arguments: {} })).content[0].text;
  assert.equal(wholeTorahString, await (await worker.fetch(`${SITE_URL_STRING}/the_torah.md`)).text());
  assert.match((await mcpClient.callTool({ name: "get_the_torah", arguments: { principle: "naming" } })).content[0].text, /^## Naming\n/);
  assert.equal((await mcpClient.callTool({ name: "get_the_torah", arguments: { principle: "nope" } })).isError, true);
  const sparqlJsonString = (await mcpClient.callTool({ name: "query_the_torah", arguments: { query: `${PREFIX_STRING}SELECT ?t WHERE { ?p a t:Principle ; t:title ?t }` } })).content[0].text;
  assert.equal(JSON.parse(sparqlJsonString).results.bindings.length, 6);
  assert.match((await mcpClient.getPrompt({ name: "educate_yourself" })).messages[0].content.text, /teaches-claude/);
  assert.equal((await mcpClient.readResource({ uri: `${SITE_URL_STRING}/the_torah.md` })).contents[0].text, wholeTorahString);
  await mcpClient.close();
});

test("A2A: the Agent Card is served with its JSON-RPC interface", async () => {
  const agentCardDict = await (await worker.fetch(`${SITE_URL_STRING}/.well-known/agent-card.json`)).json();
  assert.deepEqual(agentCardDict.supportedInterfaces, [{ url: `${SITE_URL_STRING}/a2a`, protocolBinding: "JSONRPC", protocolVersion: "1.0" }]);
  assert.deepEqual(agentCardDict.skills.map((skill) => skill.id), ["the_torah", "principle", "sparql"]);
});

test("A2A: SendMessage (1.0) answers the Torah, one principle, or SPARQL; message/send (0.3) too", async () => {
  const getResultByText = async (textString, methodString = "SendMessage") => (await (await getA2aResponse({ jsonrpc: "2.0", id: 1, method: methodString,
    params: { message: { messageId: "m1", role: "ROLE_USER", parts: [{ text: textString }] } } })).json()).result;
  const wholeTorahResult = await getResultByText("How should I write code?");
  assert.equal(wholeTorahResult.message.role, "ROLE_AGENT");
  assert.equal(wholeTorahResult.message.parts[0].text, await (await worker.fetch(`${SITE_URL_STRING}/the_torah.md`)).text());
  assert.match((await getResultByText("teach me Minimal LOC")).message.parts[0].text, /^## Minimal LOC\n/);
  assert.equal((await getResultByText(`${PREFIX_STRING}SELECT ?t WHERE { ?p a t:Principle ; t:title ?t }`)).message.parts[0].data.results.bindings.length, 6);
  const legacyResult = await getResultByText("Naming", "message/send");
  assert.deepEqual([legacyResult.kind, legacyResult.role, legacyResult.parts[0].kind], ["message", "agent", "text"]);
});

test("A2A: unsupported methods, unknown methods and bad JSON get JSON-RPC errors", async () => {
  assert.equal((await (await getA2aResponse({ jsonrpc: "2.0", id: 1, method: "GetTask", params: {} })).json()).error.code, -32004);
  assert.equal((await (await getA2aResponse({ jsonrpc: "2.0", id: 1, method: "Nope" })).json()).error.code, -32601);
  assert.equal((await (await getA2aResponse({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { parts: [] } } })).json()).error.code, -32602);
  const parseErrorResponse = await worker.fetch(`${SITE_URL_STRING}/a2a`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.equal((await parseErrorResponse.json()).error.code, -32700);
});

function getA2aResponse(rpcRequestDict) {
  return worker.fetch(`${SITE_URL_STRING}/a2a`, { method: "POST", headers: { "Content-Type": "application/json", "A2A-Version": "1.0" }, body: JSON.stringify(rpcRequestDict) });
}

test("the homepage footer carries the build time as a machine-readable last-updated timestamp", async () => {
  const homepageHtmlString = await (await worker.fetch(`${SITE_URL_STRING}/`)).text();
  const updatedIsoString = homepageHtmlString.match(/<time id="updated" datetime="([^"]+)">/)[1];
  assert.match(updatedIsoString, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.ok(Date.now() - Date.parse(updatedIsoString) < 60 * 60 * 1000, "built in the last hour");
});

async function getBlockCountInteger() {
  const countJsonDict = await (await getSparqlResponseByQuery(`${PREFIX_STRING}SELECT (COUNT(?block) AS ?count) WHERE { ?block t:partOf ?principle }`)).json();
  return Number(countJsonDict.results.bindings[0].count.value);
}

function getSparqlResponseByQuery(queryString) {
  return worker.fetch(`${SITE_URL_STRING}/sparql?${new URLSearchParams({ query: queryString })}`);
}
