// Sign in with Google: OpenID Connect authorization code flow with PKCE, state and nonce (no library; Web Crypto only).
// The ID token comes straight from Google's token endpoint over TLS, so its claims are checked, not its signature (OIDC Core 3.1.3.7).

const GOOGLE_AUTH_URL_STRING = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL_STRING = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUER_LIST = ["https://accounts.google.com", "accounts.google.com"];

/**
 * Starts a Google sign-in: fresh state, nonce and PKCE verifier, and the URL to send the browser to.
 *
 * @param {string} clientIdString the Google OAuth client ID
 * @param {string} redirectUrlString our callback URL, as registered with Google
 * @returns {Promise<{authUrlString: string, flowString: string}>} where to redirect, and the flow to keep in a short-lived cookie
 */
export async function getGoogleStartDict(clientIdString, redirectUrlString) {
  const [stateString, nonceString, verifierString] = [getRandomString(), getRandomString(), getRandomString()];
  const challengeString = getBase64UrlString(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifierString))));
  const searchParams = new URLSearchParams({
    client_id: clientIdString, redirect_uri: redirectUrlString, response_type: "code", scope: "openid email profile",
    state: stateString, nonce: nonceString, code_challenge: challengeString, code_challenge_method: "S256", prompt: "select_account",
  });
  return { authUrlString: `${GOOGLE_AUTH_URL_STRING}?${searchParams}`, flowString: [stateString, nonceString, verifierString].join(".") };
}

/**
 * Finishes a Google sign-in: checks the state, trades the code for an ID token and checks its claims.
 *
 * @param {URLSearchParams} callbackParams the query Google redirected back with
 * @param {string} flowString the flow kept from getGoogleStartDict
 * @param {{clientIdString: string, clientSecretString: string, redirectUrlString: string}} clientDict our Google client
 * @returns {Promise<{googleSubString: string, emailString: string}|null>} the Google user, or null if anything doesn't check out
 */
export async function getGoogleIdentityDict(callbackParams, flowString, clientDict) {
  const [stateString, nonceString, verifierString] = (flowString || "").split(".");
  if (!stateString || callbackParams.get("state") !== stateString || !callbackParams.get("code")) return null;
  const tokenResponse = await fetch(GOOGLE_TOKEN_URL_STRING, {
    method: "POST",
    body: new URLSearchParams({
      code: callbackParams.get("code"), client_id: clientDict.clientIdString, client_secret: clientDict.clientSecretString,
      redirect_uri: clientDict.redirectUrlString, grant_type: "authorization_code", code_verifier: verifierString,
    }),
  });
  if (!tokenResponse.ok) return null;
  return getCheckedIdentityDict((await tokenResponse.json()).id_token, clientDict.clientIdString, nonceString);
}

/**
 * Checks an ID token's claims: issuer, audience, expiry, nonce and a verified email.
 *
 * @param {string} idTokenString the ID token from Google's token endpoint
 * @param {string} clientIdString our Google OAuth client ID
 * @param {string} nonceString the nonce sent when the sign-in started
 * @returns {{googleSubString: string, emailString: string}|null} the Google user, or null if a claim doesn't check out
 */
export function getCheckedIdentityDict(idTokenString, clientIdString, nonceString) {
  const claimDict = getClaimDict(idTokenString);
  const isValid = claimDict && GOOGLE_ISSUER_LIST.includes(claimDict.iss) && claimDict.aud === clientIdString
    && claimDict.exp * 1000 > Date.now() && claimDict.nonce === nonceString && claimDict.email_verified === true && Boolean(claimDict.sub);
  return isValid ? { googleSubString: claimDict.sub, emailString: claimDict.email } : null;
}

function getClaimDict(idTokenString) {
  try {
    const payloadString = (idTokenString || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payloadString), (binaryCharacterString) => binaryCharacterString.charCodeAt(0))));
  } catch {
    return null;
  }
}

function getRandomString() {
  return getBase64UrlString(crypto.getRandomValues(new Uint8Array(32)));
}

function getBase64UrlString(sourceUint8Array) {
  return btoa(String.fromCharCode(...sourceUint8Array)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
