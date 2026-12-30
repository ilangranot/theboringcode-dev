// Integration tests: boots the real Worker locally (wrangler's unstable_startWorker) and fetches its routes.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { unstable_startWorker } from "wrangler";
import { getValidTorahStore } from "theboringcode-mcp/scripts/ontology/torah_graph.mjs";
import { getPrincipleMarkdownList, getWholeTorahMarkdownString } from "theboringcode-mcp/src/agent/torah_markdown.js";

const SITE_URL_STRING = "https://theboringcode.dev";
const PREFIX_STRING = "PREFIX t: <https://theboringcode.dev/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> ";
let siteWorker;

before(async () => {
  siteWorker = await getStartedWorkerByOrigin("theboringcode.dev", true);
});
after(() => siteWorker?.dispose());

test("SELECT returns SPARQL JSON results with CORS", async () => {
  const sparqlResponse = await getSparqlResponseByQuery(`${PREFIX_STRING}SELECT ?title WHERE { ?p a t:Principle ; t:title ?title ; t:order ?o } ORDER BY ?o`);
  assert.equal(sparqlResponse.status, 200);
  assert.match(sparqlResponse.headers.get("content-type"), /^application\/sparql-results\+json/);
  assert.equal(sparqlResponse.headers.get("access-control-allow-origin"), "*");
  const titleList = (await sparqlResponse.json()).results.bindings.map((queryResultBinding) => queryResultBinding.title.value);
  assert.deepEqual(titleList, ["Educate yourself", "Naming", "Minimal LOC", "Structure", "Docs", "Standards", "Work to completion", "Self-explanatory code"]);
});

test("CONSTRUCT on one line after PREFIX returns Turtle", async () => {
  const sparqlResponse = await getSparqlResponseByQuery(`${PREFIX_STRING}CONSTRUCT { ?r rdfs:label ?l } WHERE { ?r t:partOf t:naming ; rdfs:label ?l }`);
  assert.equal(sparqlResponse.status, 200);
  assert.match(sparqlResponse.headers.get("content-type"), /^text\/turtle/);
  assert.match(await sparqlResponse.text(), /Booleans: isSomeBoolean/);
});

test("DESCRIBE returns Turtle", async () => {
  const sparqlResponse = await getSparqlResponseByQuery("DESCRIBE <https://theboringcode.dev/ontology#standards>");
  assert.match(sparqlResponse.headers.get("content-type"), /^text\/turtle/);
  assert.match(await sparqlResponse.text(), /05_standards\.md/);
});

test("POST application/sparql-query and POST form both work", async () => {
  const queryString = `${PREFIX_STRING}ASK { t:naming a t:Principle }`;
  const directResponse = await siteWorker.fetch(`${SITE_URL_STRING}/sparql`, { method: "POST", headers: { "Content-Type": "application/sparql-query" }, body: queryString });
  const formResponse = await siteWorker.fetch(`${SITE_URL_STRING}/sparql`, { method: "POST", body: new URLSearchParams({ query: queryString }) });
  assert.equal((await directResponse.json()).boolean, true);
  assert.equal((await formResponse.json()).boolean, true);
});

test("the ontology namespace IRI redirects (303) to its vocabulary in Turtle", async () => {
  const pageResponse = await siteWorker.fetch(`${SITE_URL_STRING}/ontology`, { redirect: "manual" });
  assert.equal(pageResponse.status, 303);
  assert.equal(pageResponse.headers.get("location"), `${SITE_URL_STRING}/ontology/ontology.ttl`);
  const vocabularyResponse = await siteWorker.fetch(pageResponse.headers.get("location"));
  assert.equal(vocabularyResponse.status, 200);
  assert.match(vocabularyResponse.headers.get("content-type"), /^text\/turtle/);
  assert.match(await vocabularyResponse.text(), /^t:Principle a rdfs:Class/m);
});

test("robots.txt disallows the endpoints that aren't pages", async () => {
  assert.match(await (await siteWorker.fetch(`${SITE_URL_STRING}/robots.txt`)).text(), /^Disallow: \/mcp\nDisallow: \/review\nDisallow: \/sparql\nDisallow: \/api\/$/m);
});

test("llms.txt has no URL ending in a full stop", async () => {
  assert.doesNotMatch(await (await siteWorker.fetch(`${SITE_URL_STRING}/llms.txt`)).text(), /https:\/\/[^\s`()<>"]+\.(\s|\)|$)/m);
});

test("bad or missing query is a 400; OPTIONS preflight is a 204", async () => {
  assert.equal((await getSparqlResponseByQuery("SELEC nope")).status, 400);
  assert.equal((await siteWorker.fetch(`${SITE_URL_STRING}/sparql`)).status, 400);
  const preflightResponse = await siteWorker.fetch(`${SITE_URL_STRING}/sparql`, { method: "OPTIONS" });
  assert.equal(preflightResponse.status, 204);
  assert.match(preflightResponse.headers.get("access-control-allow-methods"), /POST/);
});

test("/claude-md-ignored is HTML with a Markdown twin in the Link header", async () => {
  const pageResponse = await siteWorker.fetch(`${SITE_URL_STRING}/claude-md-ignored`);
  assert.equal(pageResponse.status, 200);
  assert.match(pageResponse.headers.get("content-type"), /^text\/html/);
  assert.match(pageResponse.headers.get("link"), /<\/claude-md-ignored\.md>; rel="alternate"/);
});

test("/graph is HTML with a Markdown twin in the Link header", async () => {
  const pageResponse = await siteWorker.fetch(`${SITE_URL_STRING}/graph`);
  assert.equal(pageResponse.status, 200);
  assert.match(pageResponse.headers.get("content-type"), /^text\/html/);
  assert.match(pageResponse.headers.get("link"), /<\/graph\.md>; rel="alternate"/);
  assert.match(await pageResponse.text(), /yasgui/);
});

test("Accept: text/markdown gets the Markdown twin of /, /graph and /claude-md-ignored", async () => {
  for (const [pathString, headingString] of [["/", "# The Boring Code Dev"], ["/graph", "# The Torah as a graph"], ["/claude-md-ignored", "# Why Claude Code ignores your CLAUDE.md, and how to fix it"]]) {
    const pageResponse = await siteWorker.fetch(`${SITE_URL_STRING}${pathString}`, { headers: { Accept: "text/markdown" } });
    assert.match(pageResponse.headers.get("content-type"), /^text\/markdown/);
    assert.match(await pageResponse.text(), new RegExp(`^${headingString}$`, "m"));
  }
});

test("each principle and the graph files are served with their types", async () => {
  for (const [pathString, typeRegExp] of [["/the_torah/01_naming.md", /^text\/markdown/], ["/the_torah.md", /^text\/markdown/], ["/ontology/torah.ttl", /^text\/turtle/], ["/llms.txt", /^text\/plain/]]) {
    const pageResponse = await siteWorker.fetch(`${SITE_URL_STRING}${pathString}`);
    assert.equal(pageResponse.status, 200, pathString);
    assert.match(pageResponse.headers.get("content-type"), typeRegExp, pathString);
  }
});

test("the Torah's pages are rendered from the graph, and the build writes no file for them", async () => {
  const getPageString = async (pathString) => (await siteWorker.fetch(`${SITE_URL_STRING}${pathString}`)).text();
  const torahStore = await getValidTorahStore();
  const wholeTorahString = getWholeTorahMarkdownString(torahStore);
  assert.equal(await getPageString("/the_torah.md"), wholeTorahString);
  for (const { fileNameString, markdownString } of getPrincipleMarkdownList(torahStore)) assert.equal(await getPageString(`/the_torah/${fileNameString}`), markdownString);
  const llmsFullString = await getPageString("/llms-full.txt");
  ["# The Boring Code Dev", wholeTorahString.split("# The Torah\n")[1], "# The Torah as a graph", "# Why Claude Code ignores your CLAUDE.md"].forEach((partString) => assert.ok(llmsFullString.includes(partString), partString.slice(0, 40)));
  assert.equal((await siteWorker.fetch(`${SITE_URL_STRING}/the_torah/99_nope.md`)).status, 404);
  ["the_torah.md", "the_torah", "llms-full.txt"].forEach((fileNameString) => assert.equal(existsSync(`public/${fileNameString}`), false, fileNameString));
});

test("the home page and its Markdown twin name exactly the MCP server's tools", async () => {
  const mcpServerSourceString = readFileSync("node_modules/theboringcode-mcp/src/agent/mcp_server.js", "utf8");
  const mcpToolNameList = getFirstGroupList(mcpServerSourceString, /registerTool\("(\w+)"/g);
  const homePageResponse = await siteWorker.fetch(`${SITE_URL_STRING}/`);
  const homeMarkdownResponse = await siteWorker.fetch(`${SITE_URL_STRING}/index.md`);
  assert.deepEqual(getFirstGroupList(await homePageResponse.text(), /<dt><code>(\w+)<\/code>/g), mcpToolNameList);
  assert.deepEqual(getFirstGroupList(await homeMarkdownResponse.text(), /^- `(\w+)`/gm), mcpToolNameList);
});

test("www and http redirect to https://theboringcode.dev", async () => {
  for (const [hostnameString, isSecure] of [["www.theboringcode.dev", true], ["theboringcode.dev", false]]) {
    const originWorker = await getStartedWorkerByOrigin(hostnameString, isSecure);
    const pageResponse = await originWorker.fetch(`${SITE_URL_STRING}/graph`, { redirect: "manual" });
    await originWorker.dispose();
    assert.equal(pageResponse.status, 301, hostnameString);
    assert.equal(pageResponse.headers.get("location"), `${SITE_URL_STRING}/graph`);
  }
});

function getFirstGroupList(textString, patternRegExp) {
  return [...textString.matchAll(patternRegExp)].map((patternMatch) => patternMatch[1]).sort();
}

async function getStartedWorkerByOrigin(hostnameString, isSecure) {
  const startedWorker = await unstable_startWorker({ config: "wrangler.jsonc", dev: { server: { port: 0 }, inspector: false, persist: false, origin: { hostname: hostnameString, secure: isSecure } } });
  await startedWorker.ready;
  return startedWorker;
}

test("graph.md's whole-Torah query returns every block of every principle, in order", async () => {
  const graphMarkdownString = await (await siteWorker.fetch(`${SITE_URL_STRING}/graph.md`)).text();
  const wholeTorahQueryString = graphMarkdownString.match(/```sparql\n([\s\S]*?)```/)[1];
  const bindingList = (await (await getSparqlResponseByQuery(wholeTorahQueryString)).json()).results.bindings;
  assert.equal(bindingList.length, await getBlockCountInteger());
  assert.equal(bindingList[0].principle.value, "Educate yourself");
  assert.equal(bindingList.at(-1).principle.value, "Self-explanatory code");
  bindingList.forEach((queryResultBinding) => assert.ok(queryResultBinding.text || queryResultBinding.code, queryResultBinding.label.value));
});

test("the /graph page's default query gives every block its text as rdfs:comment", async () => {
  const graphHtmlString = await (await siteWorker.fetch(`${SITE_URL_STRING}/graph`)).text();
  const defaultQueryString = graphHtmlString.match(/TORAH_QUERY_STRING = `([\s\S]*?)`;/)[1];
  const turtleString = await (await getSparqlResponseByQuery(defaultQueryString)).text();
  assert.equal(turtleString.match(/rdf-schema#comment>/g).length, await getBlockCountInteger());
});

test("the Claude Code hook script is served", async () => {
  assert.match((await (await siteWorker.fetch(`${SITE_URL_STRING}/mcp/.well-known/glama.json`)).json()).claim, /^glama_claim_/);
  assert.match(await (await siteWorker.fetch(`${SITE_URL_STRING}/.well-known/mcp-registry-auth`)).text(), /^v=MCPv1; k=ed25519; p=[A-Za-z0-9+\/]{43}=\n?$/);
  assert.match(await (await siteWorker.fetch(`${SITE_URL_STRING}/hooks/torah_review.sh`)).text(), /^#!\/bin\/sh[\s\S]*theboringcode\.dev\/review/);
});

test("the homepage footer carries the build time as a machine-readable last-updated timestamp", async () => {
  const homepageHtmlString = await (await siteWorker.fetch(`${SITE_URL_STRING}/`)).text();
  const updatedIsoString = homepageHtmlString.match(/<time id="updated" datetime="([^"]+)">/)[1];
  assert.match(updatedIsoString, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.ok(Date.now() - Date.parse(updatedIsoString) < 60 * 60 * 1000, "built in the last hour");
});

async function getBlockCountInteger() {
  const countJsonDict = await (await getSparqlResponseByQuery(`${PREFIX_STRING}SELECT (COUNT(?block) AS ?count) WHERE { ?block t:partOf ?principle }`)).json();
  return Number(countJsonDict.results.bindings[0].count.value);
}

function getSparqlResponseByQuery(queryString) {
  return siteWorker.fetch(`${SITE_URL_STRING}/sparql?${new URLSearchParams({ query: queryString })}`);
}

test("no page loads Google Analytics; ?notrack keeps a browser out of Cloudflare's analytics until ?track", async () => {
  for (const pathString of ["/", "/account", "/graph", "/privacy"]) assert.doesNotMatch(await (await siteWorker.fetch(`${SITE_URL_STRING}${pathString}`)).text(), /googletagmanager|google-analytics|gtag\(/);
  const isScriptRefused = (receivedResponse) => /no-transform/.test(receivedResponse.headers.get("cache-control"));
  assert.equal(isScriptRefused(await siteWorker.fetch(`${SITE_URL_STRING}/`)), false);
  const notrackResponse = await siteWorker.fetch(`${SITE_URL_STRING}/?notrack`);
  assert.match(notrackResponse.headers.get("set-cookie"), /^tbc_notrack=1;/);
  assert.equal(isScriptRefused(notrackResponse), true);
  assert.equal(isScriptRefused(await siteWorker.fetch(`${SITE_URL_STRING}/`, { headers: { cookie: "tbc_notrack=1" } })), true);
  const trackResponse = await siteWorker.fetch(`${SITE_URL_STRING}/?track`, { headers: { cookie: "tbc_notrack=1" } });
  assert.match(trackResponse.headers.get("set-cookie"), /^tbc_notrack=; Max-Age=0/);
  assert.equal(isScriptRefused(trackResponse), false);
});
