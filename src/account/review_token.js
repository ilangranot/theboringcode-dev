// /api/review-token: the one token an account has for /review. The hook and the GitHub Action have no browser to sign in with, so they send it as TBC_TOKEN.
// The token is shown once, when it is made; only its hash is kept.
import { getNewSessionTokenString, getTokenHashString } from "./account_crypto.js";
import { getJsonResponse } from "./http_response.js";

const TOKEN_PREFIX_STRING = "tbc_";

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow), userRow being the signed-in user or null.
export const REVIEW_TOKEN_ROUTE_HANDLER_DICT = {
  "GET /api/review-token": getReviewTokenResponse,
  "POST /api/review-token": postReviewTokenResponse,
  "DELETE /api/review-token": deleteReviewTokenResponse,
};

/**
 * Finds the account a review token belongs to.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {string} tokenString the token
 * @returns {Promise<number|null>} the user's id, or null when no account has this token
 */
export async function getReviewTokenUserIdInteger(workerEnvironment, tokenString) {
  if (!tokenString.startsWith(TOKEN_PREFIX_STRING)) return null;
  const userRow = await workerEnvironment.DB.prepare("SELECT id FROM users WHERE review_token_hash = ?").bind(await getTokenHashString(tokenString)).first();
  return userRow?.id ?? null;
}

async function getReviewTokenResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getSignedOutResponse();
  return getJsonResponse({ isReviewTokenNeeded: workerEnvironment.SIGN_IN_REQUIRED === "on", isReviewTokenSet: Boolean(userRow.review_token_hash) });
}

async function postReviewTokenResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getSignedOutResponse();
  const reviewTokenString = `${TOKEN_PREFIX_STRING}${getNewSessionTokenString()}`;
  await setReviewTokenHash(workerEnvironment, userRow.id, await getTokenHashString(reviewTokenString));
  return getJsonResponse({ reviewTokenString });
}

async function deleteReviewTokenResponse(request, workerEnvironment, userRow) {
  if (!userRow) return getSignedOutResponse();
  await setReviewTokenHash(workerEnvironment, userRow.id, null);
  return new Response(null, { status: 204 });
}

async function setReviewTokenHash(workerEnvironment, userIdInteger, tokenHashString) {
  await workerEnvironment.DB.prepare("UPDATE users SET review_token_hash = ? WHERE id = ?").bind(tokenHashString, userIdInteger).run();
}

function getSignedOutResponse() {
  return getJsonResponse({ errorString: "Not signed in." }, 401);
}
