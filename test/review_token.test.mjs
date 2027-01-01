// The review token on a real SQLite: one per account, shown once, kept only as a hash, and gone when it is replaced, deleted or its account is deleted.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";

mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { getAccountApiResponse, getUserIdIntegerByReviewToken } = await import("../src/account/account_routes.js");

const SITE_ORIGIN_STRING = "https://theboringcode.dev";
const { testDatabase, DB: testDatabaseBinding } = getSqliteD1Dict();
const testWorkerEnvironment = { DB: testDatabaseBinding, SIGN_IN_REQUIRED: "on" };

test("a signed-out visitor can neither see, make nor delete a token", async () => {
  for (const methodString of ["GET", "POST", "DELETE"]) assert.equal((await getApiResponse("/api/review-token", methodString)).status, 401);
});

test("a token finds its account until it is replaced, deleted or the account is deleted", async () => {
  const cookieString = await getSignedUpCookieString("token_user");
  const userIdInteger = testDatabase.prepare("SELECT id FROM users WHERE username = 'token_user'").get().id;
  assert.deepEqual(await getTokenStateDict(cookieString), { isReviewTokenNeeded: true, isReviewTokenSet: false });

  const firstTokenString = await getNewReviewTokenString(cookieString);
  assert.match(firstTokenString, /^tbc_[\w-]{43}$/);
  assert.equal(await getUserIdIntegerByReviewToken(testWorkerEnvironment, firstTokenString), userIdInteger);
  assert.deepEqual(await getTokenStateDict(cookieString), { isReviewTokenNeeded: true, isReviewTokenSet: true });
  assert.ok(!JSON.stringify(testDatabase.prepare("SELECT * FROM users").all()).includes(firstTokenString));

  const secondTokenString = await getNewReviewTokenString(cookieString);
  assert.equal(await getUserIdIntegerByReviewToken(testWorkerEnvironment, firstTokenString), null);
  assert.equal(await getUserIdIntegerByReviewToken(testWorkerEnvironment, secondTokenString), userIdInteger);
  assert.equal((await getApiResponse("/api/review-token", "DELETE", null, cookieString)).status, 204);
  assert.equal(await getUserIdIntegerByReviewToken(testWorkerEnvironment, secondTokenString), null);

  const lastTokenString = await getNewReviewTokenString(cookieString);
  await getApiResponse("/api/account", "DELETE", null, cookieString);
  assert.equal(await getUserIdIntegerByReviewToken(testWorkerEnvironment, lastTokenString), null);
});

test("accounts without a token are never found, whatever is sent", async () => {
  await getSignedUpCookieString("other_user");
  for (const tokenString of ["", "tbc_", "null", "tbc_made_up"]) assert.equal(await getUserIdIntegerByReviewToken(testWorkerEnvironment, tokenString), null);
});

async function getSignedUpCookieString(usernameString) {
  const signupResponse = await getApiResponse("/api/signup", "POST", { username: usernameString, password: "correct horse battery staple" });
  return signupResponse.headers.get("set-cookie").split(";")[0];
}

async function getNewReviewTokenString(cookieString) {
  return (await (await getApiResponse("/api/review-token", "POST", null, cookieString)).json()).reviewTokenString;
}

async function getTokenStateDict(cookieString) {
  return (await getApiResponse("/api/review-token", "GET", null, cookieString)).json();
}

function getApiResponse(pathString, methodString, bodyDict, cookieString = "") {
  return getAccountApiResponse(new Request(`${SITE_ORIGIN_STRING}${pathString}`, {
    method: methodString, headers: { "Content-Type": "application/json", Origin: SITE_ORIGIN_STRING, Cookie: cookieString }, body: bodyDict ? JSON.stringify(bodyDict) : undefined,
  }), testWorkerEnvironment, {});
}
