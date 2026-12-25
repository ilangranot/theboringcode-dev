// /api/jira/*: connect, callback, list and disconnect, and getJiraIssueString's token refresh and plain-text story, on in-memory SQLite with Atlassian stubbed.
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";
// The agent (and its graph, which needs the built site) is not used here.
mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");
const { getJiraIssueString } = await import("../src/agent/jira_issue.js");

// Workers has this; Node does not.
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
const testWorkerEnvironment = { DB: testDatabaseBinding, KEY_ENCRYPTION_SECRET: randomBytes(32).toString("base64"), SITE_ORIGIN: SITE_ORIGIN_STRING, ATLASSIAN_CLIENT_ID: "atl-client", ATLASSIAN_CLIENT_SECRET: "atl-secret" };
const FLOW_COOKIE_STRING = "tbc_jira_flow=right";
let sessionCookieString;
let atlassianRequestList;
let refreshResponseDict;
let issueStatusDictBySiteId;

before(async () => {
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: "jirauser", password: "correct horse battery staple" });
  sessionCookieString = signupResponse.headers.get("set-cookie").split(";")[0];
});

test("without the Atlassian secrets every route is 404, and the callback sends the user back with jira_off", async () => {
  const noSecretEnv = { ...testWorkerEnvironment, ATLASSIAN_CLIENT_ID: undefined, ATLASSIAN_CLIENT_SECRET: undefined };
  for (const [methodString, pathString] of [["GET", "/api/jira"], ["DELETE", "/api/jira"], ["GET", "/api/jira/connect"]]) {
    assert.equal((await getApiResponse(pathString, methodString, null, sessionCookieString, noSecretEnv)).status, 404);
  }
  const callbackResponse = await getApiResponse("/api/jira/callback?state=right&code=c", "GET", null, `${sessionCookieString}; ${FLOW_COOKIE_STRING}`, noSecretEnv);
  assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "/account?error=jira_off"]);
});

test("connect needs a signed-in user, then sends them to Atlassian with a state that is also in a cookie", async () => {
  const signedOutResponse = await getApiResponse("/api/jira/connect");
  assert.deepEqual([signedOutResponse.status, signedOutResponse.headers.get("location")], [302, "/account"]);
  const connectResponse = await getApiResponse("/api/jira/connect", "GET", null, sessionCookieString);
  const locationUrl = new URL(connectResponse.headers.get("location"));
  const stateString = locationUrl.searchParams.get("state");
  assert.ok(stateString.length >= 32);
  assert.equal(`${locationUrl.origin}${locationUrl.pathname}`, "https://auth.atlassian.com/authorize");
  assert.deepEqual(Object.fromEntries(locationUrl.searchParams), { audience: "api.atlassian.com", client_id: "atl-client", scope: "read:jira-work offline_access",
    redirect_uri: `${SITE_ORIGIN_STRING}/api/jira/callback`, state: stateString, response_type: "code", prompt: "consent" });
  assert.match(connectResponse.headers.get("set-cookie"), new RegExp(`^tbc_jira_flow=${stateString}; Path=/api/jira/callback; HttpOnly; Secure; SameSite=Lax`));
});

test("the callback refuses a wrong state, a signed-out browser and a missing code", async () => {
  for (const [queryString, cookieString] of [["state=wrong&code=c", `${sessionCookieString}; ${FLOW_COOKIE_STRING}`], ["state=right&code=c", FLOW_COOKIE_STRING], ["state=right", `${sessionCookieString}; ${FLOW_COOKIE_STRING}`]]) {
    const callbackResponse = await getApiResponse(`/api/jira/callback?${queryString}`, "GET", null, cookieString);
    assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "/account?error=jira"]);
  }
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM jira_connection").get().rowCount, 0);
  assert.deepEqual(await (await getApiResponse("/api/jira", "GET", null, sessionCookieString)).json(), { isConnected: false, siteNameList: [] });
});

test("a good callback stores the tokens encrypted and only the sites that can read Jira work", async () => {
  const callbackResponse = await getApiResponse("/api/jira/callback?state=right&code=the-code", "GET", null, `${sessionCookieString}; ${FLOW_COOKIE_STRING}`);
  assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "/account?jira=connected"]);
  assert.deepEqual(JSON.parse(atlassianRequestList.find((requestDict) => requestDict.urlString.endsWith("/oauth/token")).init.body),
    { client_id: "atl-client", client_secret: "atl-secret", grant_type: "authorization_code", code: "the-code", redirect_uri: `${SITE_ORIGIN_STRING}/api/jira/callback` });
  const connectionRow = testDatabase.prepare("SELECT * FROM jira_connection").get();
  assert.ok(!connectionRow.access_token_ciphertext.includes("access-1") && !connectionRow.refresh_token_ciphertext.includes("refresh-1"));
  assert.deepEqual(JSON.parse(connectionRow.site_list_json), [{ id: "site-a", name: "Alpha" }, { id: "site-b", name: "Beta" }]);
  assert.deepEqual(await (await getApiResponse("/api/jira", "GET", null, sessionCookieString)).json(), { isConnected: true, siteNameList: ["Alpha", "Beta"] });
});

test("getJiraIssueString flattens the ADF, cuts the lengths, keeps the last 5 comments and tries the next site on a miss", async () => {
  issueStatusDictBySiteId = { "site-a": 404, "site-b": 200 };
  const issueString = await getIssueString(1, "IC-26");
  assert.match(issueString, /^IC-26: Connect Jira\nStatus: In Progress\nDescription:\nFirst line\nsecond line\n- item one\n/);
  assert.equal(issueString.match(/Description:\n([\s\S]*?)\nLast comments:/)[1].length, 6000);
  const commentLineList = issueString.split("Last comments:\n")[1].split("\n");
  assert.equal(commentLineList.length, 5);
  assert.equal(commentLineList[0].length, "- Ann: ".length + 1000);
  assert.ok(commentLineList[0].startsWith("- Ann: c2") && commentLineList[4].startsWith("- Ann: c6"));
  assert.deepEqual(atlassianRequestList.filter((requestDict) => requestDict.urlString.includes("/rest/api/3/issue/")).map((requestDict) => requestDict.urlString.split("/")[5]), ["site-a", "site-b"]);
  assert.equal(await getIssueString(1, "ic-26"), "");
  assert.equal(await getIssueString(2, "IC-26"), "");
});

test("an expired access token refreshes, and the NEW rotated refresh token is the one stored", async () => {
  testDatabase.prepare("UPDATE jira_connection SET expires_at = ?").run(new Date(Date.now() - 1000).toISOString());
  refreshResponseDict = { status: 200, body: { access_token: "access-2", refresh_token: "refresh-2", expires_in: 3600 } };
  issueStatusDictBySiteId = { "site-a": 200 };
  assert.match(await getIssueString(1, "IC-26"), /^IC-26: Connect Jira/);
  const refreshRequest = atlassianRequestList.findLast((requestDict) => requestDict.urlString.endsWith("/oauth/token"));
  assert.deepEqual(JSON.parse(refreshRequest.init.body), { client_id: "atl-client", client_secret: "atl-secret", grant_type: "refresh_token", refresh_token: "refresh-1" });
  assert.equal(atlassianRequestList.at(-1).init.headers.Authorization, "Bearer access-2");
  const { getDecryptedKeyString } = await import("../src/account/account_crypto.js");
  const connectionRow = testDatabase.prepare("SELECT * FROM jira_connection").get();
  assert.equal(await getDecryptedKeyString(connectionRow.refresh_token_ciphertext, 1, testWorkerEnvironment.KEY_ENCRYPTION_SECRET), "refresh-2");
  assert.ok(Date.parse(connectionRow.expires_at) > Date.now());
});

test("invalid_grant on refresh deletes the connection, and the user is not connected any more", async () => {
  testDatabase.prepare("UPDATE jira_connection SET expires_at = ?").run(new Date(Date.now() - 1000).toISOString());
  refreshResponseDict = { status: 403, body: { error: "invalid_grant", error_description: "Unknown or invalid refresh token." } };
  assert.equal(await getIssueString(1, "IC-26"), "");
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM jira_connection").get().rowCount, 0);
  assert.equal((await (await getApiResponse("/api/jira", "GET", null, sessionCookieString)).json()).isConnected, false);
});

test("DELETE /api/jira removes the row, and deleting the account removes it too", async () => {
  await getApiResponse("/api/jira/callback?state=right&code=the-code", "GET", null, `${sessionCookieString}; ${FLOW_COOKIE_STRING}`);
  assert.equal((await getApiResponse("/api/jira", "DELETE", null, "")).status, 401);
  assert.equal((await getApiResponse("/api/jira", "DELETE", null, sessionCookieString)).status, 204);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM jira_connection").get().rowCount, 0);
  await getApiResponse("/api/jira/callback?state=right&code=the-code", "GET", null, `${sessionCookieString}; ${FLOW_COOKIE_STRING}`);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM jira_connection").get().rowCount, 1);
  assert.equal((await getApiResponse("/api/account", "DELETE", null, sessionCookieString)).status, 200);
  assert.equal(testDatabase.prepare("SELECT COUNT(*) AS rowCount FROM jira_connection").get().rowCount, 0);
});

function getIssueString(userIdInteger, issueKeyString) {
  return getFetchStubbed(() => getJiraIssueString(testWorkerEnvironment, userIdInteger, issueKeyString));
}

function getApiResponse(pathString, methodString = "GET", bodyDict, cookieString = "", envDict = testWorkerEnvironment) {
  const headerDict = { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString, "CF-Connecting-IP": "10.0.0.1" };
  return getFetchStubbed(() => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, { method: methodString, headers: headerDict, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), envDict, {}));
}

async function getFetchStubbed(getResponse) {
  const originalFetch = globalThis.fetch;
  atlassianRequestList ??= [];
  globalThis.fetch = async (urlString, requestOptionsDict = {}) => {
    atlassianRequestList.push({ urlString, init: requestOptionsDict });
    if (urlString === "https://auth.atlassian.com/oauth/token") {
      return JSON.parse(requestOptionsDict.body).grant_type === "refresh_token" ? Response.json(refreshResponseDict.body, { status: refreshResponseDict.status })
        : Response.json({ access_token: "access-1", refresh_token: "refresh-1", expires_in: 3600, scope: "read:jira-work offline_access" });
    }
    if (urlString === "https://api.atlassian.com/oauth/token/accessible-resources") {
      return Response.json([{ id: "site-a", name: "Alpha", url: "https://a", scopes: ["read:jira-work"] }, { id: "site-c", name: "Confluence only", url: "https://c", scopes: ["read:confluence-content.all"] },
        { id: "site-b", name: "Beta", url: "https://b", scopes: ["read:jira-work", "read:jira-user"] }]);
    }
    const siteIdString = urlString.split("/")[5];
    if (urlString.includes("/rest/api/3/issue/IC-26")) return issueStatusDictBySiteId[siteIdString] === 200 ? Response.json({ fields: getIssueFieldDict() }) : new Response("{}", { status: 404 });
    throw new Error(`unexpected fetch ${urlString}`);
  };
  try {
    return await getResponse();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function getIssueFieldDict() {
  const getParagraphDict = (...nodeList) => ({ type: "paragraph", content: nodeList });
  const getTextDict = (textString) => ({ type: "text", text: textString });
  return {
    summary: "Connect Jira", status: { name: "In Progress" },
    description: { type: "doc", content: [getParagraphDict(getTextDict("First line"), { type: "hardBreak" }, getTextDict("second line")),
      { type: "bulletList", content: [{ type: "listItem", content: [getParagraphDict(getTextDict("- item one"))] }] }, getParagraphDict(getTextDict("x".repeat(7000)))] },
    comment: { comments: ["c1", "c2", "c3", "c4", "c5", "c6"].map((nameString) => ({ author: { displayName: "Ann" }, body: { type: "doc", content: [getParagraphDict(getTextDict(nameString + "y".repeat(2000)))] } })) },
  };
}
