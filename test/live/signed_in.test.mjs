// A deployed site, seen by a throwaway account: it signs up, uses every endpoint, connects an agent, signs in again and is deleted.
// Staging only, unless LIVE_SITE_ACCOUNT=on: on production it would add a user for a few seconds.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { ENDPOINT_DICT } from "./endpoint_list.mjs";
import { getLiveResponse, getMcpUrlStringList, getReviewResponse, getSetCookieString, getSiteResponse, getToolListResponse, isSignInRequired, SITE_ORIGIN_STRING } from "./live_site.mjs";

const REDIRECT_URL_STRING = "http://localhost:33418/callback";
const isAccountAllowed = new URL(SITE_ORIGIN_STRING).hostname.startsWith("staging.") || process.env.LIVE_SITE_ACCOUNT === "on";

describe("a throwaway account", { skip: !isAccountAllowed && "no accounts are made on this site" }, () => {
  const credentialDict = { username: `livecheck_${randomBytes(6).toString("hex")}`, password: randomBytes(24).toString("base64url") };
  let cookieString = "";
  let isDeleted = false;

  before(async () => {
    const signupResponse = await getSiteResponse("POST /api/signup", { bodyDict: credentialDict });
    assert.equal(signupResponse.status, 201);
    cookieString = getSetCookieString(signupResponse);
  });
  after(async () => {
    if (!cookieString || isDeleted) return;
    // A failed test may have left it logged out.
    const loginResponse = await getSiteResponse("POST /api/login", { bodyDict: credentialDict });
    assert.equal((await getSiteResponse("DELETE /api/account", { cookieString: getSetCookieString(loginResponse) })).status, 200);
  });

  test("is signed in after signing up, and is neither owner nor admin", async () => {
    const accountDict = await (await getSiteResponse("GET /api/me", { cookieString })).json();
    assert.deepEqual([accountDict.usernameString, accountDict.isOwner, accountDict.isAdmin], [credentialDict.username, false, false]);
  });

  describe("signed in", { concurrency: true }, () => {
    for (const [endpointString, { signedInStatusInteger }] of Object.entries(ENDPOINT_DICT)) {
      test(`${endpointString} answers ${signedInStatusInteger}`, async () => {
        assert.equal((await getSiteResponse(endpointString, { cookieString })).status, signedInStatusInteger);
      });
    }
  });

  test("logs out, is refused with a wrong password, and logs in with the right one", async () => {
    await getSiteResponse("POST /api/logout", { cookieString });
    assert.equal((await getSiteResponse("GET /api/me", { cookieString })).status, 401);
    assert.equal((await getSiteResponse("POST /api/login", { bodyDict: { ...credentialDict, password: "wrong password, long enough" } })).status, 401);
    const loginResponse = await getSiteResponse("POST /api/login", { bodyDict: credentialDict });
    assert.equal(loginResponse.status, 200);
    cookieString = getSetCookieString(loginResponse);
    assert.equal((await getSiteResponse("GET /api/me", { cookieString })).status, 200);
  });

  test("makes a review token that /review takes until it is replaced", { skip: !isSignInRequired && "this site reviews without an account" }, async () => {
    const getNewTokenString = async () => (await (await getSiteResponse("POST /api/review-token", { cookieString })).json()).reviewTokenString;
    const [mcpUrlString] = await getMcpUrlStringList("/mcp");
    const replacedTokenString = await getNewTokenString();
    assert.match(await (await getReviewResponse(mcpUrlString, replacedTokenString)).text(), /pay\.py/);
    await getNewTokenString();
    assert.equal((await getReviewResponse(mcpUrlString, replacedTokenString)).status, 401);
  });

  test("connects an agent on every address that signs in; deleting the account signs it and its agents out", async () => {
    const mcpUrlStringList = [...await getMcpUrlStringList("/mcp/account"), ...isSignInRequired ? await getMcpUrlStringList("/mcp") : []];
    const accessDictList = await Promise.all(mcpUrlStringList.map((mcpUrlString) => getAccessDict(mcpUrlString, cookieString)));
    for (const { mcpUrlString, tokenString } of accessDictList) {
      assert.match(await (await getToolListResponse(mcpUrlString, tokenString)).text(), /"review_code_changes"/);
    }
    assert.equal((await getSiteResponse("DELETE /api/account", { cookieString })).status, 200);
    isDeleted = true;
    assert.equal((await getSiteResponse("GET /api/me", { cookieString })).status, 401);
    for (const { mcpUrlString, tokenString } of accessDictList) assert.equal((await getToolListResponse(mcpUrlString, tokenString)).status, 401);
    assert.equal((await getSiteResponse("POST /api/login", { bodyDict: credentialDict })).status, 401);
  });
});

// What an agent does: registers, sends its user to /authorize to allow it, and trades the code for a token.
async function getAccessDict(mcpUrlString, sessionCookieString) {
  const clientDict = await (await getSiteResponse("POST /oauth/register", {
    bodyDict: { client_name: "Live check", redirect_uris: [REDIRECT_URL_STRING], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] },
  })).json();
  const verifierString = randomBytes(32).toString("base64url");
  const authorizePathString = `/authorize?${new URLSearchParams({
    response_type: "code", client_id: clientDict.client_id, redirect_uri: REDIRECT_URL_STRING, scope: "mcp", state: "live-check",
    code_challenge: createHash("sha256").update(verifierString).digest("base64url"), code_challenge_method: "S256", resource: mcpUrlString,
  })}`;
  const consentResponse = await getSiteResponse(`GET ${authorizePathString}`, { cookieString: sessionCookieString });
  const handleString = (await consentResponse.text()).match(/name="handle" value="([^"]+)"/)[1];
  const allowedResponse = await getLiveResponse(`${SITE_ORIGIN_STRING}${authorizePathString}`, {
    method: "POST", body: new URLSearchParams({ handle: handleString, decision: "approve" }),
    headers: { Origin: SITE_ORIGIN_STRING, Cookie: `${sessionCookieString}; ${getSetCookieString(consentResponse)}` },
  });
  const codeString = new URL(allowedResponse.headers.get("location")).searchParams.get("code");
  const tokenResponse = await getLiveResponse(`${SITE_ORIGIN_STRING}/oauth/token`, {
    method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: codeString, redirect_uri: REDIRECT_URL_STRING, client_id: clientDict.client_id, code_verifier: verifierString, resource: mcpUrlString }),
  });
  return { mcpUrlString, tokenString: (await tokenResponse.json()).access_token };
}
