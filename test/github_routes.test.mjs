// /api/github/*: the owner's app setup, a user's connect, callback, list and disconnect, on an in-memory SQLite standing in for D1, with GitHub stubbed.
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
// The agent (and its graph, which needs the built site) is not used here.
mock.module("../src/agent/torah_agent.js", { namedExports: { getAgentReplyDict: async () => ({ replyString: "", usage: {} }) } });
const { getAccountApiResponse, getAccountDictByUserId } = await import("../src/account/account_routes.js");

// Workers has this; Node does not.
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const env = { DB: getFakeDb(), KEY_ENCRYPTION_SECRET: randomBytes(32).toString("base64"), SITE_ORIGIN: SITE_ORIGIN_STRING, GITHUB_APP_SETUP_TOKEN: "setup-secret" };
const { privateKey: pemString } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "der" } });
let sessionCookieString;
let githubRequestList;
let installationList;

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
  assert.equal((await getApiResponse("/api/github/app-setup", "GET", null, "", undefined, { ...env, GITHUB_APP_SETUP_TOKEN: undefined })).status, 404);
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

test("without an installation on the user's own account, the callback sends them to install the app, and a spoofed installation_id is ignored", async () => {
  installationList = [{ id: 78, app_id: 9, account: { id: 999 } }, { id: 79, app_id: 8, account: { id: 42 } }];
  const callbackResponse = await getApiResponse("/api/github/callback?state=right&code=c&installation_id=78", "GET", null, `${sessionCookieString}; tbc_github_flow=right`);
  assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "https://github.com/apps/tbc-test/installations/new"]);
  assert.equal((await (await getApiResponse("/api/github", "GET", null, sessionCookieString)).json()).isConnected, false);
});

test("a good callback stores the user's own installation; it lists the repositories, is on the MCP account, and disconnecting removes it", async () => {
  installationList = [{ id: 78, app_id: 9, account: { id: 999 } }, { id: 77, app_id: 9, account: { id: 42 } }];
  const callbackResponse = await getApiResponse("/api/github/callback?state=right&code=c&installation_id=78", "GET", null, `${sessionCookieString}; tbc_github_flow=right`);
  assert.deepEqual([callbackResponse.status, callbackResponse.headers.get("location")], [302, "/account"]);
  assert.deepEqual(await (await getApiResponse("/api/github", "GET", null, sessionCookieString)).json(), { isConnected: true, githubLoginString: "octocat-on-github", repositoryNameList: ["octo/private"] });
  assert.equal((await getAccountDictByUserId(env, 1)).githubInstallationIdInteger, 77);
  assert.equal((await getApiResponse("/api/github", "DELETE", null, sessionCookieString)).status, 204);
  assert.equal((await getApiResponse("/api/github", "DELETE", null, "")).status, 401);
  assert.equal((await (await getApiResponse("/api/github", "GET", null, sessionCookieString)).json()).isConnected, false);
  assert.equal((await getAccountDictByUserId(env, 1)).githubInstallationIdInteger, null);
});

function getApiResponse(pathString, methodString = "GET", bodyDict, cookieString = "", clientIpString = "10.0.0.1", envDict = env) {
  const headerDict = { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString, "CF-Connecting-IP": clientIpString };
  return getFetchStubbed(() => getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, { method: methodString, headers: headerDict, body: bodyDict ? JSON.stringify(bodyDict) : undefined }), envDict, {}));
}

async function getFetchStubbed(getResponse) {
  const originalFetch = globalThis.fetch;
  githubRequestList ??= [];
  globalThis.fetch = async (urlString, init = {}) => {
    githubRequestList.push({ urlString, init });
    if (urlString.endsWith("/conversions")) return Response.json({ id: 9, slug: "tbc-test", client_id: "Iv1.client", client_secret: "shh", pem: pemString }, { status: 201 });
    if (urlString === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "ghu_user" });
    if (urlString.includes("/user/installations")) return Response.json({ installations: installationList });
    if (urlString === "https://api.github.com/user") return Response.json({ id: 42, login: "octocat-on-github" });
    if (urlString.endsWith("/access_tokens")) return Response.json({ token: "ghs_install", expires_at: new Date(Date.now() + 3600000).toISOString() }, { status: 201 });
    if (urlString.includes("/installation/repositories")) return Response.json({ repositories: [{ full_name: "octo/private" }] });
    throw new Error(`unexpected fetch ${urlString}`);
  };
  try {
    return await getResponse();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function getFakeDb() {
  const database = new DatabaseSync(":memory:");
  const getStatement = (sqlString, argList = []) => {
    const statement = database.prepare(sqlString);
    return { bind: (...newArgList) => getStatement(sqlString, newArgList), first: async () => statement.get(...argList) ?? null,
      run: async () => { const result = statement.run(...argList); return { meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } }; } };
  };
  return { prepare: getStatement, batch: (statementList) => Promise.all(statementList.map((statement) => statement.run())) };
}
