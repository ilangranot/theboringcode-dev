// A deployed site, seen by a visitor and by an agent without an account.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ENDPOINT_DICT, SESSION_ENDPOINT_DICT } from "./endpoint_list.mjs";
import { getAccountMcpUrlStringList, getLiveResponse, getSiteResponse, getToolListResponse, SITE_ORIGIN_STRING } from "./live_site.mjs";

const PAGE_PATH_LIST = ["/", "/account", "/decisions", "/graph", "/privacy", "/claude-md-ignored", "/llms.txt", "/ontology/ontology.ttl"];
const SHORT_NAME_DIFF_STRING = "diff --git a/pay.py b/pay.py\n--- /dev/null\n+++ b/pay.py\n@@ -0,0 +1,5 @@\n+def total(rows):\n+    out = 0\n+    for r in rows:\n+        out += r[\"amount\"]\n+    return out\n";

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

test("agents get the tools without an account; the signed-in address refuses no token and a made-up one", async () => {
  for (const accountMcpUrlString of await getAccountMcpUrlStringList()) {
    const anonymousResponse = await getToolListResponse(accountMcpUrlString.replace("/account", ""));
    assert.match(await anonymousResponse.text(), /"review_code_changes"/);
    const refusedResponse = await getToolListResponse(accountMcpUrlString);
    assert.equal(refusedResponse.status, 401);
    assert.match(refusedResponse.headers.get("www-authenticate"), /resource_metadata=/);
    assert.equal((await getToolListResponse(accountMcpUrlString, "made-up-token")).status, 401);
  }
});

test("/review reviews a diff on both addresses", async () => {
  for (const accountMcpUrlString of await getAccountMcpUrlStringList()) {
    const reviewResponse = await getLiveResponse(new URL("/review", accountMcpUrlString).href, { method: "POST", body: SHORT_NAME_DIFF_STRING });
    assert.equal(reviewResponse.status, 200);
    assert.notEqual(await reviewResponse.text(), "");
  }
});

test("/authorize sends a signed-out user to sign in, and the token endpoint refuses an empty request", async () => {
  assert.match((await getSiteResponse("GET /authorize")).headers.get("location"), /\/account\?next=%2Fauthorize/);
  assert.equal((await getLiveResponse(`${SITE_ORIGIN_STRING}/oauth/token`, { method: "POST", body: new URLSearchParams() })).status, 401);
});
