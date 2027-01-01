// A deployed site, seen by a visitor and by an agent without an account.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ENDPOINT_DICT, SESSION_ENDPOINT_DICT } from "./endpoint_list.mjs";
import { getMachineTokenString } from "../../scripts/shared/machine_token.mjs";
import { getLiveResponse, getMcpUrlStringList, getReviewResponse, getSiteResponse, getToolListResponse, isSignInRequired, SITE_ORIGIN_STRING } from "./live_site.mjs";

const PAGE_PATH_LIST = ["/", "/account", "/decisions", "/graph", "/privacy", "/claude-md-ignored", "/llms.txt", "/ontology/ontology.ttl"];

test("every page is served", async () => {
  const statusPairList = await Promise.all(PAGE_PATH_LIST.map(async (pathString) => [pathString, (await getSiteResponse(`GET ${pathString}`)).status]));
  assert.deepEqual(statusPairList, PAGE_PATH_LIST.map((pathString) => [pathString, 200]));
});

describe("signed out", { concurrency: true }, () => {
  for (const [endpointString, { signedOutStatusInteger }] of Object.entries({ ...ENDPOINT_DICT, ...SESSION_ENDPOINT_DICT })) {
    test(`${endpointString} answers ${signedOutStatusInteger}`, async () => {
      assert.equal((await getSiteResponse(endpointString)).status, signedOutStatusInteger);
    });
  }
});

test("the control panel sends a visitor to sign in, and nobody without a session's token gets a session or a model", async () => {
  assert.equal((await getSiteResponse("GET /cp")).headers.get("location"), "/account");
  for (const endpointString of ["POST /api/runner/claim", "POST /api/runner/progress", "POST /api/runner/finish", "POST /api/runner/bedrock/model/global.anthropic.claude-sonnet-5-6/invoke"]) {
    assert.equal((await getSiteResponse(endpointString)).status, 401, endpointString);
  }
});

test("Google knows our sign-in: its page asks for an account instead of showing an error", async () => {
  const googleUrlString = (await getSiteResponse("GET /api/auth/google/start")).headers.get("location");
  const googleResponse = await fetch(googleUrlString);
  assert.equal(new URL(googleResponse.url).origin, "https://accounts.google.com");
  assert.doesNotMatch(new URL(googleResponse.url).pathname, /error/);
});

test("an address that needs sign-in refuses no token and a made-up one, and says where to sign in", async () => {
  const mcpUrlStringList = [...await getMcpUrlStringList("/mcp/account"), ...isSignInRequired ? await getMcpUrlStringList("/mcp") : []];
  assert.ok(mcpUrlStringList.length >= 2);
  for (const mcpUrlString of mcpUrlStringList) {
    const refusedResponse = await getToolListResponse(mcpUrlString);
    assert.equal(refusedResponse.status, 401);
    const metadataUrlString = refusedResponse.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
    assert.equal((await (await getLiveResponse(metadataUrlString)).json()).resource, mcpUrlString);
    assert.equal((await getToolListResponse(mcpUrlString, "made-up-token")).status, 401);
  }
});

test("agents get the tools and /review a diff without an account", { skip: isSignInRequired && "this site needs sign-in" }, async () => {
  for (const mcpUrlString of await getMcpUrlStringList("/mcp")) {
    assert.match(await (await getToolListResponse(mcpUrlString)).text(), /"review_code_changes"/);
    await assertReviewed(await getReviewResponse(mcpUrlString));
  }
});

test("/review without a token says where to get one", { skip: !isSignInRequired && "this site reviews without an account" }, async () => {
  for (const mcpUrlString of await getMcpUrlStringList("/mcp")) {
    const refusedResponse = await getReviewResponse(mcpUrlString);
    assert.equal(refusedResponse.status, 401);
    assert.match(await refusedResponse.text(), /\/account#review-token/);
  }
});

test("one of our machines gets the tools and a review with its token from Auth0", { skip: !(isSignInRequired && process.env.AUTH0_CLIENT_SECRET) && "no sign-in needed, or no AUTH0_CLIENT_SECRET" }, async () => {
  const mcpUrlStringList = await getMcpUrlStringList("/mcp");
  const mcpUrlString = mcpUrlStringList.find((urlString) => !urlString.startsWith(SITE_ORIGIN_STRING));
  const machineTokenString = await getMachineTokenString(mcpUrlString);
  assert.match(await (await getToolListResponse(mcpUrlString, machineTokenString)).text(), /"review_code_changes"/);
  await assertReviewed(await getReviewResponse(mcpUrlString, machineTokenString));
});

test("/authorize sends a signed-out user to sign in, and the token endpoint refuses an empty request", async () => {
  assert.match((await getSiteResponse("GET /authorize")).headers.get("location"), /\/account\?next=%2Fauthorize/);
  assert.equal((await getLiveResponse(`${SITE_ORIGIN_STRING}/oauth/token`, { method: "POST", body: new URLSearchParams() })).status, 401);
});

async function assertReviewed(reviewResponse) {
  assert.equal(reviewResponse.status, 200);
  assert.match(await reviewResponse.text(), /pay\.py/);
}
