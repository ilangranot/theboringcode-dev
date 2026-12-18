// Google sign-in: the PKCE start URL, and the ID-token claim checks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getCheckedIdentityDict, getGoogleStartDict } from "../src/account/google_identity.js";

const CLIENT_ID_STRING = "test-client.apps.googleusercontent.com";

test("the start URL asks Google for openid email profile with state, nonce and an S256 PKCE challenge", async () => {
  const { authUrlString, flowString } = await getGoogleStartDict(CLIENT_ID_STRING, "https://theboringcode.dev/api/auth/google/callback");
  const authUrl = new URL(authUrlString);
  const [stateString, nonceString] = flowString.split(".");
  assert.equal(authUrl.origin + authUrl.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.deepEqual(["scope", "state", "nonce", "code_challenge_method"].map((keyString) => authUrl.searchParams.get(keyString)), ["openid email profile", stateString, nonceString, "S256"]);
  assert.equal(flowString.split(".").length, 3);
});

test("an ID token passes only with Google's issuer, our audience, the nonce, a verified email and no expiry", () => {
  const goodClaimDict = { iss: "https://accounts.google.com", aud: CLIENT_ID_STRING, exp: Date.now() / 1000 + 60, nonce: "n1", email_verified: true, sub: "1234", email: "a@example.com" };
  assert.deepEqual(getCheckedIdentityDict(getIdTokenString(goodClaimDict), CLIENT_ID_STRING, "n1"), { googleSubString: "1234", emailString: "a@example.com" });
  for (const badClaimDict of [{ iss: "https://evil.example" }, { aud: "other-client" }, { exp: Date.now() / 1000 - 1 }, { nonce: "n2" }, { email_verified: false }]) {
    assert.equal(getCheckedIdentityDict(getIdTokenString({ ...goodClaimDict, ...badClaimDict }), CLIENT_ID_STRING, "n1"), null);
  }
  assert.equal(getCheckedIdentityDict("not-a-token", CLIENT_ID_STRING, "n1"), null);
});

function getIdTokenString(claimDict) {
  return `header.${Buffer.from(JSON.stringify(claimDict)).toString("base64url")}.signature`;
}
