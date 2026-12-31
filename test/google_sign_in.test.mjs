// Sign in with Google from the button to the signed-in account, on in-memory SQLite, with a stand-in that plays Google by Google's own rules.
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";
// The agent (and its graph, which needs the built site) is not used here.
mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { getAccountApiResponse } = await import("../src/account/account_routes.js");

// Workers has this; Node does not.
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const GOOGLE_CLIENT_DICT = { GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "test-secret" };
const ANN_CLAIM_DICT = { sub: "google-ann", email: "Ann.Lee@example.com", email_verified: true };
const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
const testWorkerEnvironment = { DB: testDatabaseBinding, KEY_ENCRYPTION_SECRET: randomBytes(32).toString("base64"), SITE_ORIGIN: SITE_ORIGIN_STRING, ...GOOGLE_CLIENT_DICT };
const authParamsByCodeMap = new Map();
const originalFetch = globalThis.fetch;

before(() => { globalThis.fetch = getStandInTokenResponse; });
after(() => { globalThis.fetch = originalFetch; });

test("a new Google user gets an account and is signed in; coming back signs in to the same account", async () => {
  const firstCallbackResponse = await getSignInResponse(ANN_CLAIM_DICT);
  assert.deepEqual([firstCallbackResponse.status, firstCallbackResponse.headers.get("location")], [302, "/account"]);
  assert.equal((await getMeDict(firstCallbackResponse)).usernameString, "annlee");
  assert.equal((await getMeDict(await getSignInResponse(ANN_CLAIM_DICT))).usernameString, "annlee");
  assert.equal(getUserCountInteger("google-ann"), 1);
});

test("another Google user with the same name before the @ gets an account of their own", async () => {
  await getSignInResponse(ANN_CLAIM_DICT);
  const otherMeDict = await getMeDict(await getSignInResponse({ ...ANN_CLAIM_DICT, sub: "google-other-ann", email: "annlee@example.org" }));
  assert.match(otherMeDict.usernameString, /^annlee-\d+$/);
});

test("signing in while connecting an agent goes on to the agent's page, and nowhere else", async () => {
  const agentPathString = "/authorize?client_id=agent";
  assert.equal((await getSignInResponse(ANN_CLAIM_DICT, `tbc_next=${encodeURIComponent(agentPathString)}`)).headers.get("location"), agentPathString);
  assert.equal((await getSignInResponse(ANN_CLAIM_DICT, `tbc_next=${encodeURIComponent("https://evil.example")}`)).headers.get("location"), "/account");
});

test("an unverified email, a used code and another browser's sign-in are refused, with no session and no account", async () => {
  const refusedResponseList = [await getSignInResponse({ ...ANN_CLAIM_DICT, sub: "google-unverified", email_verified: false })];
  const { callbackPathString, flowCookieString } = await getStartedSignInDict({ ...ANN_CLAIM_DICT, sub: "google-once" });
  refusedResponseList.push(await getApiResponse(callbackPathString, (await getStartedSignInDict(ANN_CLAIM_DICT)).flowCookieString));
  assert.equal((await getApiResponse(callbackPathString, flowCookieString)).headers.get("location"), "/account");
  refusedResponseList.push(await getApiResponse(callbackPathString, flowCookieString));
  for (const refusedResponse of refusedResponseList) {
    assert.deepEqual([refusedResponse.status, refusedResponse.headers.get("location")], [302, "/account?error=google"]);
    assert.doesNotMatch(refusedResponse.headers.get("set-cookie"), /tbc_session=/);
  }
  assert.equal(getUserCountInteger("google-unverified"), 0);
});

async function getSignInResponse(claimDict, extraCookieString = "") {
  const { callbackPathString, flowCookieString } = await getStartedSignInDict(claimDict);
  return getApiResponse(callbackPathString, `${flowCookieString}; ${extraCookieString}`);
}

// Presses the button, then does what Google's page does: takes the request and sends the browser back with a code.
async function getStartedSignInDict(claimDict) {
  const startResponse = await getApiResponse("/api/auth/google/start");
  const authParams = new URL(startResponse.headers.get("location")).searchParams;
  const codeString = randomBytes(8).toString("hex");
  authParamsByCodeMap.set(codeString, { authParams, claimDict });
  const callbackUrl = new URL(authParams.get("redirect_uri"));
  callbackUrl.search = new URLSearchParams({ state: authParams.get("state"), code: codeString });
  return { callbackPathString: callbackUrl.pathname + callbackUrl.search, flowCookieString: startResponse.headers.get("set-cookie").split(";")[0] };
}

// Google's token endpoint: a code works once, and only for the client, redirect address and PKCE verifier it was made for.
async function getStandInTokenResponse(urlString, requestOptionsDict) {
  assert.equal(urlString, "https://oauth2.googleapis.com/token");
  const tokenParams = requestOptionsDict.body;
  const { authParams, claimDict } = authParamsByCodeMap.get(tokenParams.get("code")) ?? {};
  authParamsByCodeMap.delete(tokenParams.get("code"));
  const isGranted = authParams && tokenParams.get("grant_type") === "authorization_code"
    && tokenParams.get("client_id") === GOOGLE_CLIENT_DICT.GOOGLE_CLIENT_ID && tokenParams.get("client_secret") === GOOGLE_CLIENT_DICT.GOOGLE_CLIENT_SECRET
    && tokenParams.get("redirect_uri") === authParams.get("redirect_uri")
    && createHash("sha256").update(tokenParams.get("code_verifier")).digest("base64url") === authParams.get("code_challenge");
  if (!isGranted) return Response.json({ error: "invalid_grant" }, { status: 400 });
  const idClaimDict = { iss: "https://accounts.google.com", aud: authParams.get("client_id"), exp: Date.now() / 1000 + 3600, nonce: authParams.get("nonce"), ...claimDict };
  return Response.json({ id_token: `header.${Buffer.from(JSON.stringify(idClaimDict)).toString("base64url")}.signature` });
}

async function getMeDict(callbackResponse) {
  const sessionCookieString = callbackResponse.headers.getSetCookie().find((cookieString) => cookieString.startsWith("tbc_session=")).split(";")[0];
  return (await getApiResponse("/api/me", sessionCookieString)).json();
}

function getUserCountInteger(googleSubString) {
  return testDatabase.prepare("SELECT COUNT(*) AS userCountInteger FROM users WHERE google_sub = ?").get(googleSubString).userCountInteger;
}

function getApiResponse(pathString, cookieString = "") {
  return getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, { headers: { Cookie: cookieString, "CF-Connecting-IP": "10.0.0.1" } }), testWorkerEnvironment, {});
}
