// Customer accounts: sign up, log in and out, keep an Anthropic key (encrypted, never returned), chat needs a key; staging is noindex.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { unstable_startWorker } from "wrangler";

const SITE_URL_STRING = "https://theboringcode.dev";
const TEST_PASSWORD_STRING = "correct horse battery staple";
let siteWorker;

before(async () => {
  siteWorker = await unstable_startWorker({
    config: "wrangler.jsonc",
    bindings: { KEY_ENCRYPTION_SECRET: { type: "plain_text", value: randomBytes(32).toString("base64") }, ANTHROPIC_KEY_CHECK: { type: "plain_text", value: "skip" },
      GOOGLE_CLIENT_ID: { type: "plain_text", value: "test-client.apps.googleusercontent.com" }, GOOGLE_CLIENT_SECRET: { type: "plain_text", value: "test-secret" } },
    dev: { server: { port: 0 }, inspector: false, persist: false, origin: { hostname: "theboringcode.dev", secure: true } },
  });
  await siteWorker.ready;
});
after(() => siteWorker?.dispose());

test("sign up, see yourself, log out, log back in; wrong password and taken username are refused", async () => {
  const usernameString = getNewUsernameString();
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: usernameString, password: TEST_PASSWORD_STRING });
  assert.equal(signupResponse.status, 201);
  const cookieString = getCookieString(signupResponse);
  assert.match(signupResponse.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  assert.deepEqual(await (await getApiResponse("/api/me", "GET", null, cookieString)).json(), { usernameString, isKeySet: false, keyHintString: null, trialLeftCentInteger: 0, isAdmin: true, isOwner: true });
  assert.equal((await getApiResponse("/api/signup", "POST", { username: usernameString, password: TEST_PASSWORD_STRING })).status, 409);
  assert.equal((await getApiResponse("/api/login", "POST", { username: usernameString, password: "wrong password, long enough" })).status, 401);
  await getApiResponse("/api/logout", "POST", null, cookieString);
  assert.equal((await getApiResponse("/api/me", "GET", null, cookieString)).status, 401);
  assert.equal((await getApiResponse("/api/login", "POST", { username: usernameString, password: TEST_PASSWORD_STRING })).status, 200);
});

test("bad usernames, short passwords and cross-site requests are refused", async () => {
  assert.equal((await getApiResponse("/api/signup", "POST", { username: "No Spaces", password: TEST_PASSWORD_STRING })).status, 400);
  assert.equal((await getApiResponse("/api/signup", "POST", { username: getNewUsernameString(), password: "short" })).status, 400);
  const crossSiteResponse = await siteWorker.fetch(`${SITE_URL_STRING}/api/signup`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: "{}" });
  assert.equal(crossSiteResponse.status, 403);
});

test("an Anthropic key is saved encrypted, shown only by its last 4 characters, and can be removed; chat needs one", async () => {
  const cookieString = getCookieString(await getApiResponse("/api/signup", "POST", { username: getNewUsernameString(), password: TEST_PASSWORD_STRING }));
  assert.equal((await getApiResponse("/api/chat", "POST", { messageList: [{ role: "user", content: "hi" }] }, cookieString)).status, 400);
  assert.equal((await getApiResponse("/api/anthropic-key", "PUT", { anthropicKey: "not-a-key" }, cookieString)).status, 400);
  const fakeKeyString = `sk-ant-test-${randomBytes(24).toString("hex")}`;
  const savedDict = await (await getApiResponse("/api/anthropic-key", "PUT", { anthropicKey: fakeKeyString }, cookieString)).json();
  assert.deepEqual([savedDict.isKeySet, savedDict.keyHintString], [true, `…${fakeKeyString.slice(-4)}`]);
  assert.ok(!JSON.stringify(await (await getApiResponse("/api/me", "GET", null, cookieString)).json()).includes(fakeKeyString));
  assert.equal((await (await getApiResponse("/api/anthropic-key", "DELETE", null, cookieString)).json()).isKeySet, false);
});

test("more than 10 sign-in tries a minute from one address are refused", async () => {
  const clientIpString = getNewClientIpString();
  const statusIntegerList = [];
  for (let tryInteger = 0; tryInteger < 11; tryInteger++) statusIntegerList.push((await getApiResponse("/api/login", "POST", { username: "nobody", password: TEST_PASSWORD_STRING }, "", clientIpString)).status);
  assert.deepEqual([statusIntegerList[0], statusIntegerList.at(-1)], [401, 429]);
});

test("Google sign-in redirects to Google with a flow cookie, and a forged callback is refused", async () => {
  assert.equal((await (await getApiResponse("/api/auth/providers", "GET")).json()).isGoogleEnabled, true);
  const startResponse = await siteWorker.fetch(`${SITE_URL_STRING}/api/auth/google/start`, { redirect: "manual", headers: { "CF-Connecting-IP": getNewClientIpString() } });
  assert.equal(startResponse.status, 302);
  assert.match(startResponse.headers.get("location"), /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?client_id=test-client/);
  assert.match(startResponse.headers.get("set-cookie"), /^tbc_google_flow=[\w-]+\.[\w-]+\.[\w-]+; Path=\/api\/auth\/google\/callback; HttpOnly; Secure/);
  const forgedResponse = await siteWorker.fetch(`${SITE_URL_STRING}/api/auth/google/callback?state=forged&code=x`, { redirect: "manual", headers: { Cookie: "tbc_google_flow=real.nonce.verifier" } });
  assert.deepEqual([forgedResponse.status, forgedResponse.headers.get("location")], [302, "/account?error=google"]);
});

test("deleting your account signs you out and frees your username", async () => {
  const usernameString = getNewUsernameString();
  const cookieString = getCookieString(await getApiResponse("/api/signup", "POST", { username: usernameString, password: TEST_PASSWORD_STRING }));
  assert.equal((await getApiResponse("/api/account", "DELETE", null, cookieString)).status, 200);
  assert.equal((await getApiResponse("/api/me", "GET", null, cookieString)).status, 401);
  assert.equal((await getApiResponse("/api/signup", "POST", { username: usernameString, password: TEST_PASSWORD_STRING })).status, 201);
});

test("the account page is served and kept out of search engines; /chat moved into it", async () => {
  assert.equal((await siteWorker.fetch(`${SITE_URL_STRING}/privacy`)).status, 200);
  assert.match(await (await siteWorker.fetch(`${SITE_URL_STRING}/account`)).text(), /<meta name="robots" content="noindex">/);
  const chatResponse = await siteWorker.fetch(`${SITE_URL_STRING}/chat`, { redirect: "manual" });
  assert.deepEqual([chatResponse.status, chatResponse.headers.get("location")], [301, `${SITE_URL_STRING}/account#chat`]);
});

test("usage is for signed-in accounts and starts empty", async () => {
  assert.equal((await getApiResponse("/api/usage", "GET")).status, 401);
  const cookieString = getCookieString(await getApiResponse("/api/signup", "POST", { username: getNewUsernameString(), password: TEST_PASSWORD_STRING }));
  assert.deepEqual(await (await getApiResponse("/api/usage", "GET", null, cookieString)).json(), {
    dayInteger: 30, usageRowList: [], totalCostMicrodollarInteger: 0, trialDict: null, largestCallPromptTokenInteger: 0, contextWindowTokenInteger: 1000000, projectCountInteger: 0, isKeySet: false,
  });
});

test("staging answers with noindex on every response", async () => {
  const stagingWorker = await unstable_startWorker({ config: "wrangler.jsonc", env: "staging", dev: { server: { port: 0 }, inspector: false, persist: false, origin: { hostname: "staging.theboringcode.dev", secure: true } } });
  await stagingWorker.ready;
  try {
    assert.equal((await stagingWorker.fetch("https://staging.theboringcode.dev/")).headers.get("x-robots-tag"), "noindex, nofollow");
  } finally {
    await stagingWorker.dispose();
  }
});

function getApiResponse(pathString, methodString, bodyDict, cookieString = "", clientIpString = getNewClientIpString()) {
  const headerDict = { "Content-Type": "application/json", Origin: SITE_URL_STRING, Cookie: cookieString, "CF-Connecting-IP": clientIpString };
  return siteWorker.fetch(`${SITE_URL_STRING}${pathString}`, { method: methodString, headers: headerDict, body: bodyDict ? JSON.stringify(bodyDict) : undefined });
}

function getCookieString(receivedResponse) {
  return receivedResponse.headers.get("set-cookie").split(";")[0];
}

function getNewClientIpString() {
  return `10.${[...randomBytes(3)].join(".")}`;
}

function getNewUsernameString() {
  return `test_${randomBytes(6).toString("hex")}`;
}
