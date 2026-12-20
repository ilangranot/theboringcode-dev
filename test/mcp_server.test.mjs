// MCP tools with a pull request URL: the server fetches the diff and files and merges them with what the agent sent (GitHub and the agent stubbed).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

// The real regex, from a copy of the module the mock below does not replace.
const { PULL_REQUEST_URL_REGEX } = await import("../src/agent/github_pull_request.js?unmocked");
let agentCallDict;
mock.module("../src/agent/torah_source.js", { namedExports: { getPrincipleDictList: async () => [], getSparqlResultJsonString: async () => "{}", getTorahMarkdownString: async () => "# The Torah" } });
mock.module("../src/agent/torah_agent.js", { namedExports: { getAgentReplyDict: async (env, messageString, diffString, apiKeyString, historyMessageList, effortString, fileDictList) => {
  agentCallDict = { diffString, fileDictList };
  return { replyString: "Reviewed.", usage: {} };
} } });
let tokenStringList = [];
mock.module("../src/account/github_app.js", { namedExports: { getInstallationTokenString: async (env, installationIdInteger) => {
  if (installationIdInteger === 0) throw new Error("no app");
  return `ghs_for_${installationIdInteger}`;
} } });
mock.module("../src/agent/github_pull_request.js", { namedExports: { PULL_REQUEST_URL_REGEX, getPullRequestDict: async (pullRequestUrlString, tokenString) => {
  tokenStringList.push(tokenString);
  if (pullRequestUrlString.endsWith("/pull/404")) throw new Error("The pull request could not be read");
  if (pullRequestUrlString.endsWith("/pull/7") && tokenString !== "ghs_for_77") throw new Error("The pull request could not be read");
  return { diffString: "pr diff", fileDictList: [{ pathString: "a.js", contentString: "from pr" }, { pathString: "b.js", contentString: "from pr" }] };
} } });
const { getMcpResponse } = await import("../src/agent/mcp_server.js");

async function getConnectedClient(accountDict) {
  const env = { ANTHROPIC_API_KEY: "sk-ant-test-key" };
  const mcpClient = new Client({ name: "test", version: "1.0.0" });
  await mcpClient.connect(new StreamableHTTPClientTransport(new URL("https://theboringcode.dev/mcp"), { fetch: (url, init) => getMcpResponse(new Request(url, init), env, accountDict) }));
  return mcpClient;
}

test("review_code_changes with only a pullRequestUrl sends the pull request's diff and files to the agent", async () => {
  const mcpClient = await getConnectedClient();
  const result = await mcpClient.callTool({ name: "review_code_changes", arguments: { pullRequestUrl: "https://github.com/octo/repo/pull/12" } });
  assert.equal(result.content[0].text, "Reviewed.");
  assert.deepEqual(agentCallDict, { diffString: "pr diff", fileDictList: [{ pathString: "a.js", contentString: "from pr" }, { pathString: "b.js", contentString: "from pr" }] });
  await mcpClient.close();
});

test("a pull request merges after the diff and files the agent sent; the agent's file wins", async () => {
  const mcpClient = await getConnectedClient();
  await mcpClient.callTool({ name: "talk_to_theboringcode", arguments: { message: "Hi", diff: "own diff", files: [{ pathString: "a.js", contentString: "own" }], pullRequestUrl: "https://github.com/octo/repo/pull/12" } });
  assert.deepEqual(agentCallDict, { diffString: "own diff\npr diff", fileDictList: [{ pathString: "a.js", contentString: "own" }, { pathString: "b.js", contentString: "from pr" }] });
  await mcpClient.close();
});

test("an unreadable pull request, a bad URL, or neither diff nor pullRequestUrl is an error result", async () => {
  const mcpClient = await getConnectedClient();
  const unreadableResult = await mcpClient.callTool({ name: "review_code_changes", arguments: { pullRequestUrl: "https://github.com/octo/repo/pull/404" } });
  assert.equal(unreadableResult.isError, true);
  assert.match(unreadableResult.content[0].text, /could not be read/);
  assert.equal((await mcpClient.callTool({ name: "review_code_changes", arguments: { pullRequestUrl: "https://example.com/x" } })).isError, true);
  const neitherResult = await mcpClient.callTool({ name: "review_code_changes", arguments: {} });
  assert.equal(neitherResult.isError, true);
  assert.match(neitherResult.content[0].text, /Send `diff` or `pullRequestUrl`/);
  await mcpClient.close();
});

test("an anonymous or unconnected caller is told to connect GitHub when the public read fails", async () => {
  for (const accountDict of [undefined, { userIdInteger: 1, usernameString: "u", apiKeyString: "sk-ant-x", trialApiKeyString: null, githubInstallationIdInteger: null }]) {
    tokenStringList = [];
    const mcpClient = await getConnectedClient(accountDict);
    const result = await mcpClient.callTool({ name: "review_code_changes", arguments: { pullRequestUrl: "https://github.com/octo/repo/pull/7" } });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /connect GitHub on https:\/\/theboringcode\.dev\/account/);
    assert.deepEqual(tokenStringList, [undefined]);
    await mcpClient.close();
  }
});

test("a connected caller reads the public way first and falls back to an installation token", async () => {
  const connectedDict = { userIdInteger: 1, usernameString: "u", apiKeyString: "sk-ant-x", trialApiKeyString: null, githubInstallationIdInteger: 77 };
  tokenStringList = [];
  let mcpClient = await getConnectedClient(connectedDict);
  assert.equal((await mcpClient.callTool({ name: "review_code_changes", arguments: { pullRequestUrl: "https://github.com/octo/repo/pull/12" } })).content[0].text, "Reviewed.");
  assert.deepEqual(tokenStringList, [undefined]);
  tokenStringList = [];
  const privateResult = await mcpClient.callTool({ name: "talk_to_theboringcode", arguments: { message: "Hi", pullRequestUrl: "https://github.com/octo/repo/pull/7" } });
  assert.equal(privateResult.content[0].text, "Reviewed.");
  assert.deepEqual(tokenStringList, [undefined, "ghs_for_77"]);
  assert.deepEqual(agentCallDict, { diffString: "pr diff", fileDictList: [{ pathString: "a.js", contentString: "from pr" }, { pathString: "b.js", contentString: "from pr" }] });
  await mcpClient.close();
  tokenStringList = [];
  mcpClient = await getConnectedClient(connectedDict);
  const missingResult = await mcpClient.callTool({ name: "review_code_changes", arguments: { pullRequestUrl: "https://github.com/octo/repo/pull/404" } });
  assert.equal(missingResult.isError, true);
  assert.match(missingResult.content[0].text, /Add this repository/);
  assert.match(missingResult.content[0].text, /github\.com\/settings\/installations/);
  await mcpClient.close();
});
