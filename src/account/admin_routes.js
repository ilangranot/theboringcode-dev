// The API behind the Admins tab of /decisions: the owner, and nobody else, lists the accounts and says which of them are admins.
import { getJsonResponse } from "./http_response.js";
import { isAdminRow, isOwnerRow } from "./user_role.js";

const MAX_ACCOUNT_INTEGER = 200;

// account_routes.js looks routes up here too, when its own don't match; each handler gets (request, workerEnvironment, userRow).
export const ADMIN_ROUTE_HANDLER_DICT = {
  "GET /api/accounts": getAccountsResponse,
  "PUT /api/admin": putAdminResponse,
};

async function getAccountsResponse(request, workerEnvironment, userRow) {
  const refusedResponse = getRefusedResponse(workerEnvironment, userRow);
  if (refusedResponse) return refusedResponse;
  const { results: accountRowList } = await workerEnvironment.DB.prepare("SELECT id, username, created_at, is_admin FROM users ORDER BY id = ? DESC, is_admin DESC, id DESC LIMIT ?").bind(userRow.id, MAX_ACCOUNT_INTEGER).all();
  return getJsonResponse({ accountList: accountRowList.map((accountRow) => getAccountDict(workerEnvironment, accountRow)) });
}

async function putAdminResponse(request, workerEnvironment, userRow) {
  const refusedResponse = getRefusedResponse(workerEnvironment, userRow);
  if (refusedResponse) return refusedResponse;
  const { userIdInteger, isAdmin } = await request.json().catch(() => ({}));
  if (!Number.isInteger(userIdInteger) || typeof isAdmin !== "boolean") return getJsonResponse({ errorString: "userIdInteger: an account's id; isAdmin: true or false." }, 400);
  if (userIdInteger === userRow.id) return getJsonResponse({ errorString: "The owner is always an admin." }, 400);
  const updateResult = await workerEnvironment.DB.prepare("UPDATE users SET is_admin = ? WHERE id = ?").bind(isAdmin ? 1 : 0, userIdInteger).run();
  return updateResult.meta.changes ? new Response(null, { status: 204 }) : getJsonResponse({ errorString: "No such account." }, 404);
}

function getRefusedResponse(workerEnvironment, userRow) {
  if (!userRow) return getJsonResponse({ errorString: "Not signed in." }, 401);
  return isOwnerRow(workerEnvironment, userRow) ? null : getJsonResponse({ errorString: "Only the owner manages admins." }, 403);
}

function getAccountDict(workerEnvironment, accountRow) {
  return { idInteger: accountRow.id, usernameString: accountRow.username, signUpString: accountRow.created_at, isOwner: isOwnerRow(workerEnvironment, accountRow), isAdmin: isAdminRow(workerEnvironment, accountRow) };
}
