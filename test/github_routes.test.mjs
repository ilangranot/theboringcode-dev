// /api/github/*: the owner's app setup, a user's connect, callback, list and disconnect, on an in-memory SQLite standing in for D1, with GitHub stubbed.
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { getDecryptedKeyString, getEncryptedKeyString } from "../src/account/account_crypto.js";
import { getUserAccessTokenString } from "../src/account/github_app.js";
import { getPullRequestDict } from "theboringcode-mcp/src/agent/github_pull_request.js";
// The agent (and its graph, which needs the built site) is not used here.
mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");

// Workers has this; Node does not.
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const testWorkerEnvironment = { DB: getFakeDb(), KEY_ENCRYPTION_SECRET: randomBytes(32).toString("base64"), SITE_ORIGIN: SITE_ORIGIN_STRING, GITHUB_APP_SETUP_TOKEN: "setup-secret" };
const { privateKey: pemString } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "der" } });
let sessionCookieString;
let githubRequestList;
let installationList;
let refreshResponseDict;
let refreshStatusInteger = 200;
let onRefresh = () => {};
let isPullRequestHidden = false;
const PULL_REQUEST_URL_STRING = "https://github.com/acme-org/secret/pull/3";

before(async () => {
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: "octocat", password: "correct horse battery staple" });
  sessionCookieString = signupResponse.headers.get("set-cookie").split(";")[0];
});

test("without an app there is nothing to connect: the section hides (503) and Connect goes back to /account", async () => {
  assert.equal((await getApiResponse("/api/github")).status, 401);
  assert.equal((await getApiResponse("/api/github", "GET", null, sessionCookieString)).status, 503);
  const connectResponse = await getApiResponse("/api/github/connect", "GET", null, sessionCookieString);
  assert.deepEqual([connectResponse.status, connectResponse.headers.get("location")], [302, "/account?error=github_off"]);
  const callbackResponse = await getApiResponse("/api/github/callback?state=right&code=c", "GET", null, `${sessionCookieString}; tbc_github_flow=right`);
  assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "/account?error=github_off"]);
});

test("app-setup needs the owner's token, then posts the manifest to GitHub with a state that is also in a cookie", async () => {
  assert.equal((await getApiResponse("/api/github/app-setup")).status, 404);
  assert.equal((await getApiResponse("/api/github/app-setup?token=wrong")).status, 404);
  const setupResponse = await getApiResponse("/api/github/app-setup?token=setup-secret");
  const htmlString = await setupResponse.text();
  const stateString = setupResponse.headers.get("set-cookie").match(/^tbc_github_setup=(\w+); Path=\/api\/github\/app-created; HttpOnly; Secure; SameSite=Lax/)[1];
  assert.ok(htmlString.includes(`action="https://github.com/settings/apps/new?state=${stateString}"`));
  const manifestDict = JSON.parse(htmlString.match(/name="manifest" value="([^"]+)"/)[1].replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&amp;", "&"));
  assert.deepEqual([manifestDict.name, manifestDict.url], ["theboringcode.dev", SITE_ORIGIN_STRING]);
  assert.equal((await getApiResponse("/api/github/app-setup", "GET", null, "", undefined, { ...testWorkerEnvironment, GITHUB_APP_SETUP_TOKEN: undefined })).status, 404);
});

test("app-created needs the state cookie to match, then stores the app; setup then closes", async () => {
  assert.equal((await getApiResponse("/api/github/app-created?code=c&state=s1", "GET", null, "tbc_github_setup=s2")).status, 404);
  assert.equal((await getApiResponse("/api/github/app-created?code=c")).status, 404);
  const createdResponse = await getApiResponse("/api/github/app-created?code=the-code&state=s1", "GET", null, "tbc_github_setup=s1");
  assert.match(await createdResponse.text(), /GitHub App created: tbc-test/);
  assert.equal(githubRequestList[0].urlString, "https://api.github.com/app-manifests/the-code/conversions");
  assert.equal((await getApiResponse("/api/github/app-setup?token=setup-secret")).status, 404);
  assert.equal((await getApiResponse("/api/github/app-created?code=the-code&state=s1", "GET", null, "tbc_github_setup=s1")).status, 404);
});

test("connect needs a signed-in user, then sends them to GitHub's OAuth authorize with a state cookie", async () => {
  const signedOutResponse = await getApiResponse("/api/github/connect");
  assert.deepEqual([signedOutResponse.status, signedOutResponse.headers.get("location")], [302, "/account"]);
  const connectResponse = await getApiResponse("/api/github/connect", "GET", null, sessionCookieString);
  const stateString = new URL(connectResponse.headers.get("location")).searchParams.get("state");
  assert.equal(connectResponse.headers.get("location"), `https://github.com/login/oauth/authorize?client_id=Iv1.client&state=${stateString}&redirect_uri=${encodeURIComponent(`${SITE_ORIGIN_STRING}/api/github/callback`)}`);
  assert.match(connectResponse.headers.get("set-cookie"), new RegExp(`^tbc_github_flow=${stateString}; Path=/api/github/callback; HttpOnly; Secure; SameSite=Lax`));
});

test("the callback refuses a wrong state, a signed-out browser and a missing code", async () => {
  const flowCookieString = `${sessionCookieString}; tbc_github_flow=right`;
  for (const [pathString, cookieString] of [["state=wrong&code=c", flowCookieString], ["state=right&code=c", "tbc_github_flow=right"], ["state=right", flowCookieString]]) {
    const callbackResponse = await getApiResponse(`/api/github/callback?${pathString}`, "GET", null, cookieString);
    assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "/account?error=github"]);
  }
  assert.deepEqual(await (await getApiResponse("/api/github", "GET", null, sessionCookieString)).json(), { isConnected: false, githubLoginString: null, repositoryNameList: [] });
});

test("without an installation of the app the user can reach, the callback sends them to install the app, and a spoofed installation_id is ignored", async () => {
  installationList = [{ id: 79, app_id: 8, account: { id: 42 } }];
  const callbackResponse = await getApiResponse("/api/github/callback?state=right&code=c&installation_id=78", "GET", null, `${sessionCookieString}; tbc_github_flow=right`);
  assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "https://github.com/apps/tbc-test/installations/new"]);
  assert.equal((await (await getApiResponse("/api/github", "GET", null, sessionCookieString)).json()).isConnected, false);
});

test("a good callback accepts an organization installation and stores the user's tokens encrypted; the repositories are listed and the account is connected", async () => {
  installationList = [{ id: 79, app_id: 8, account: { id: 42 } }, { id: 78, app_id: 9, account: { id: 999, type: "Organization" } }];
  const callbackResponse = await getApiResponse("/api/github/callback?state=right&code=c", "GET", null, `${sessionCookieString}; tbc_github_flow=right`);
  assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "/account"]);
  const connectionRow = await getConnectionRow();
  assert.equal(connectionRow.installation_id, 78);
  assert.ok(!connectionRow.access_token_ciphertext.includes("ghu_user") && !connectionRow.refresh_token_ciphertext.includes("ghr_user"));
  assert.deepEqual([await getDecryptedKeyString(connectionRow.access_token_ciphertext, 1, testWorkerEnvironment.KEY_ENCRYPTION_SECRET), await getDecryptedKeyString(connectionRow.refresh_token_ciphertext, 1, testWorkerEnvironment.KEY_ENCRYPTION_SECRET)], ["ghu_user", "ghr_user"]);
  assert.ok(Math.abs(Date.parse(connectionRow.expires_at) - Date.now() - 28800 * 1000) < 60000);
  assert.deepEqual(await (await getApiResponse("/api/github", "GET", null, sessionCookieString)).json(), { isConnected: true, githubLoginString: "octocat-on-github", repositoryNameList: ["acme-org/secret"] });
});

test("a private organization pull request is read with the user's own token; a GitHub 404 for that token is a refusal", async () => {
  const requestCountInteger = githubRequestList.length;
  const pullRequestDict = await getFetchStubbed(async () => getPullRequestDict(PULL_REQUEST_URL_STRING, await getUserAccessTokenString(testWorkerEnvironment, 1)));
  assert.equal(pullRequestDict.diffString, "org diff");
  const repoRequestList = githubRequestList.slice(requestCountInteger).filter((request) => request.urlString.startsWith("https://api.github.com/repos/acme-org/secret/"));
  assert.ok(repoRequestList.length >= 3);
  assert.ok(repoRequestList.every((request) => request.init.headers.Authorization === "Bearer ghu_user"));
  isPullRequestHidden = true;
  await assert.rejects(getFetchStubbed(async () => getPullRequestDict(PULL_REQUEST_URL_STRING, await getUserAccessTokenString(testWorkerEnvironment, 1))), /could not be read/);
  isPullRequestHidden = false;
});

test("a token within 5 minutes of expiry is refreshed, and the rotated pair is stored and used", async () => {
  await testWorkerEnvironment.DB.prepare("UPDATE github_connection SET expires_at = ? WHERE user_id = 1").bind(new Date(Date.now() + 4 * 60000).toISOString()).run();
  refreshResponseDict = { access_token: "ghu_new", refresh_token: "ghr_new", expires_in: 28800 };
  const requestCountInteger = githubRequestList.length;
  assert.equal(await getFetchStubbed(() => getUserAccessTokenString(testWorkerEnvironment, 1)), "ghu_new");
  const tokenRequest = githubRequestList.slice(requestCountInteger).find((request) => request.urlString === "https://github.com/login/oauth/access_token");
  assert.deepEqual(Object.fromEntries(tokenRequest.init.body), { client_id: "Iv1.client", client_secret: "shh", grant_type: "refresh_token", refresh_token: "ghr_user" });
  const connectionRow = await getConnectionRow();
  assert.deepEqual([await getDecryptedKeyString(connectionRow.access_token_ciphertext, 1, testWorkerEnvironment.KEY_ENCRYPTION_SECRET), await getDecryptedKeyString(connectionRow.refresh_token_ciphertext, 1, testWorkerEnvironment.KEY_ENCRYPTION_SECRET)], ["ghu_new", "ghr_new"]);
  assert.ok(Date.parse(connectionRow.expires_at) - Date.now() > 7 * 3600 * 1000);
  assert.equal(await getFetchStubbed(() => getUserAccessTokenString(testWorkerEnvironment, 1)), "ghu_new");
});

test("a token that never expires (NULL expires_at) is never refreshed", async () => {
  await testWorkerEnvironment.DB.prepare("UPDATE github_connection SET expires_at = NULL WHERE user_id = 1").run();
  const requestCountInteger = githubRequestList.length;
  assert.equal(await getFetchStubbed(() => getUserAccessTokenString(testWorkerEnvironment, 1)), "ghu_new");
  assert.equal(githubRequestList.length, requestCountInteger);
});

test("when the refresh token is refused but a concurrent request already rotated the pair, the new token is returned and the row is kept", async () => {
  await testWorkerEnvironment.DB.prepare("UPDATE github_connection SET expires_at = ? WHERE user_id = 1").bind(new Date(Date.now() - 1000).toISOString()).run();
  refreshResponseDict = { error: "bad_refresh_token" };
  onRefresh = async () => {
    await testWorkerEnvironment.DB.prepare("UPDATE github_connection SET access_token_ciphertext = ?, refresh_token_ciphertext = ?, expires_at = ? WHERE user_id = 1")
      .bind(await getEncryptedKeyString("ghu_other", 1, testWorkerEnvironment.KEY_ENCRYPTION_SECRET), await getEncryptedKeyString("ghr_other", 1, testWorkerEnvironment.KEY_ENCRYPTION_SECRET), new Date(Date.now() + 8 * 3600 * 1000).toISOString()).run();
  };
  assert.equal(await getFetchStubbed(() => getUserAccessTokenString(testWorkerEnvironment, 1)), "ghu_other");
  onRefresh = () => {};
  assert.ok(await getConnectionRow());
});

test("a token endpoint failure (502) keeps the connection and says to try again", async () => {
  await testWorkerEnvironment.DB.prepare("UPDATE github_connection SET expires_at = ? WHERE user_id = 1").bind(new Date(Date.now() - 1000).toISOString()).run();
  refreshStatusInteger = 502;
  await assert.rejects(getFetchStubbed(() => getUserAccessTokenString(testWorkerEnvironment, 1)), /could not refresh your token right now; try again/);
  const listResponse = await getApiResponse("/api/github", "GET", null, sessionCookieString);
  assert.equal(listResponse.status, 502);
  assert.match((await listResponse.json()).errorString, /try again/);
  refreshStatusInteger = 200;
  assert.ok(await getConnectionRow());
});

test("a failed refresh deletes the connection", async () => {
  await testWorkerEnvironment.DB.prepare("UPDATE github_connection SET expires_at = ? WHERE user_id = 1").bind(new Date(Date.now() - 1000).toISOString()).run();
  refreshResponseDict = { error: "bad_refresh_token" };
  assert.equal(await getFetchStubbed(() => getUserAccessTokenString(testWorkerEnvironment, 1)), null);
  assert.equal(await getConnectionRow(), null);
});

test("a connection from before tokens were kept counts as not connected; disconnecting removes a connection", async () => {
  await testWorkerEnvironment.DB.prepare("INSERT INTO github_connection (user_id, installation_id, github_login, created_at) VALUES (1, 77, 'old', 'then')").run();
  assert.equal(await getUserAccessTokenString(testWorkerEnvironment, 1), null);
  assert.equal((await (await getApiResponse("/api/github", "GET", null, sessionCookieString)).json()).isConnected, false);
  assert.equal((await getApiResponse("/api/github", "DELETE", null, sessionCookieString)).status, 204);
  assert.equal((await getApiResponse("/api/github", "DELETE", null, "")).status, 401);
  assert.equal(await getConnectionRow(), null);
});

function getConnectionRow() {
  return testWorkerEnvironment.DB.prepare("SELECT * FROM github_connection WHERE user_id = 1").first();
}

function getApiResponse(pathString, methodString = "GET", bodyDict, cookieString = "", clientIpString = "10.0.0.1", envDict = testWorkerEnvironment) {
  const headerDict = { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString, "CF-Connecting-IP": clientIpString };
  return getFetchStubbed(() => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, { method: methodString, headers: headerDict, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), envDict, {}));
}

async function getFetchStubbed(getResponse) {
  const originalFetch = globalThis.fetch;
  githubRequestList ??= [];
  globalThis.fetch = async (urlString, requestOptionsDict = {}) => {
    githubRequestList.push({ urlString, init: requestOptionsDict });
    if (urlString.endsWith("/conversions")) return Response.json({ id: 9, slug: "tbc-test", client_id: "Iv1.client", client_secret: "shh", pem: pemString }, { status: 201 });
    if (urlString === "https://github.com/login/oauth/access_token" && requestOptionsDict.body.get("grant_type") === "refresh_token") { await onRefresh(); return Response.json(refreshResponseDict, { status: refreshStatusInteger }); }
    if (urlString === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "ghu_user", refresh_token: "ghr_user", expires_in: 28800 });
    if (urlString.includes("/repositories")) return Response.json({ repositories: [{ full_name: "acme-org/secret" }] });
    if (urlString.includes("/user/installations")) return Response.json({ installations: installationList });
    if (urlString.startsWith("https://api.github.com/repos/acme-org/secret/")) return getPrivatePullRequestResponse(urlString, requestOptionsDict);
    if (urlString === "https://api.github.com/user") return Response.json({ id: 42, login: "octocat-on-github" });
    throw new Error(`unexpected fetch ${urlString}`);
  };
  try {
    return await getResponse();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function getPrivatePullRequestResponse(urlString, requestOptionsDict) {
  if (isPullRequestHidden) return new Response("{}", { status: 404 });
  if (urlString.includes("/contents/")) return new Response("file content");
  if (requestOptionsDict.headers.Accept === "application/vnd.github.diff") return new Response("org diff");
  return Response.json(urlString.includes("/files") ? [{ filename: "a.js", status: "modified" }] : { head: { sha: "abc" } });
}

function getFakeDb() {
  const testDatabase = new DatabaseSync(":memory:");
  const getStatement = (sqlString, argList = []) => {
    const sqlStatement = testDatabase.prepare(sqlString);
    return { bind: (...newArgList) => getStatement(sqlString, newArgList), first: async () => sqlStatement.get(...argList) ?? null,
      run: async () => { const statementResultDict = sqlStatement.run(...argList); return { meta: { changes: statementResultDict.changes, last_row_id: Number(statementResultDict.lastInsertRowid) } }; } };
  };
  return { prepare: getStatement, batch: (statementList) => Promise.all(statementList.map((sqlStatement) => sqlStatement.run())) };
}
