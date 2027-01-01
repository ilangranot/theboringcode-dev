// Every endpoint of the account API, with what a visitor and an ordinary signed-in account must get from it on a deployed site.
// Where an endpoint needs input, none (or a bad value) is sent, so a check changes nothing and never calls Claude.

const NO_ACCESS_DICT = { signedOutStatusInteger: 401, signedInStatusInteger: 403 };
const ACCOUNT_ONLY_DICT = { signedOutStatusInteger: 401, signedInStatusInteger: 200 };
const REDIRECT_DICT = { signedOutStatusInteger: 302, signedInStatusInteger: 302 };
const HIDDEN_DICT = { signedOutStatusInteger: 404, signedInStatusInteger: 404 };

export const ENDPOINT_DICT = {
  "GET /api/me": ACCOUNT_ONLY_DICT,
  "GET /api/usage": ACCOUNT_ONLY_DICT,
  "PUT /api/anthropic-key": { signedOutStatusInteger: 401, signedInStatusInteger: 400 },
  "DELETE /api/anthropic-key": ACCOUNT_ONLY_DICT,
  "DELETE /api/memory": { signedOutStatusInteger: 401, signedInStatusInteger: 204 },
  "POST /api/chat": { signedOutStatusInteger: 401, signedInStatusInteger: 400 },
  "GET /api/auth/providers": { signedOutStatusInteger: 200, signedInStatusInteger: 200 },
  "GET /api/auth/google/start": REDIRECT_DICT,
  "GET /api/auth/google/callback": REDIRECT_DICT,
  "GET /api/accounts": NO_ACCESS_DICT,
  "PUT /api/admin": NO_ACCESS_DICT,
  "GET /api/github/app-setup": HIDDEN_DICT,
  "GET /api/github/app-created": HIDDEN_DICT,
  "GET /api/github/connect": REDIRECT_DICT,
  "GET /api/github/callback": REDIRECT_DICT,
  "GET /api/github": ACCOUNT_ONLY_DICT,
  "DELETE /api/github": { signedOutStatusInteger: 401, signedInStatusInteger: 204 },
  "GET /api/jira/connect": REDIRECT_DICT,
  "GET /api/jira/callback": REDIRECT_DICT,
  "GET /api/jira": ACCOUNT_ONLY_DICT,
  "DELETE /api/jira": { signedOutStatusInteger: 401, signedInStatusInteger: 204 },
  "GET /api/review-token": ACCOUNT_ONLY_DICT,
  "POST /api/review-token": ACCOUNT_ONLY_DICT,
  "DELETE /api/review-token": { signedOutStatusInteger: 401, signedInStatusInteger: 204 },
  "GET /api/stats/review-sessions": { signedOutStatusInteger: 401, signedInStatusInteger: 401 },
  "GET /api/stats/token-usage": { signedOutStatusInteger: 401, signedInStatusInteger: 401 },
  "GET /api/cp": NO_ACCESS_DICT,
  "GET /api/cp/diffs": NO_ACCESS_DICT,
  "POST /api/cp/repository": NO_ACCESS_DICT,
  "POST /api/cp/contribution": NO_ACCESS_DICT,
  "POST /api/cp/stop": NO_ACCESS_DICT,
  "PUT /api/cp/pause": NO_ACCESS_DICT,
  "POST /api/cp/decision": NO_ACCESS_DICT,
  "PUT /api/cp/auto-approval": NO_ACCESS_DICT,
  "POST /api/cp/suggestions": NO_ACCESS_DICT,
  "POST /api/cp/suggestion": NO_ACCESS_DICT,
  "PUT /api/cp/instruction": NO_ACCESS_DICT,
  "PUT /api/cp/auto-pick": NO_ACCESS_DICT,
  "POST /api/cp/comparison": NO_ACCESS_DICT,
  "POST /api/cp/lesson": NO_ACCESS_DICT,
  "POST /api/cp/answer": NO_ACCESS_DICT,
  "GET /api/decisions": ACCOUNT_ONLY_DICT,
  "GET /api/decisions/answer": { signedOutStatusInteger: 401, signedInStatusInteger: 400 },
  "GET /api/decisions/history": ACCOUNT_ONLY_DICT,
  "GET /api/decisions/people": NO_ACCESS_DICT,
  "GET /api/decisions/visitor": { signedOutStatusInteger: 401, signedInStatusInteger: 400 },
};

// These start or end a session, so signed_in.test.mjs calls them one after another.
export const SESSION_ENDPOINT_DICT = {
  "POST /api/signup": { signedOutStatusInteger: 400 },
  "POST /api/login": { signedOutStatusInteger: 401 },
  "POST /api/logout": { signedOutStatusInteger: 200 },
  "DELETE /api/account": { signedOutStatusInteger: 401 },
};
