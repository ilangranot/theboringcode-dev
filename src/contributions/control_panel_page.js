// The page at /cp and its files: only admins get them. Everybody else gets the site's ordinary 404, so the panel doesn't show that it exists; a signed-out visitor is sent to sign in.
import { getSignedInUserRow } from "../account/account_routes.js";
import { getRedirectResponse } from "../account/http_response.js";
import { isAdminRow } from "../account/user_role.js";

const PANEL_PATH_STRING = "/cp";
const MISSING_PATH_STRING = "/not-found";

/**
 * Tells whether a path is the control panel's.
 *
 * @param {string} pathString the request's path
 * @returns {boolean} true for /cp and everything under it
 */
export function isControlPanelPath(pathString) {
  return pathString === PANEL_PATH_STRING || pathString.startsWith(`${PANEL_PATH_STRING}/`);
}

/**
 * Serves the control panel to an admin.
 *
 * @param {Request} request the HTTP request
 * @param {object} workerEnvironment Worker env with DB, ASSETS and OWNER_USER_ID
 * @returns {Promise<Response>} the file; a redirect to /account when signed out; 404 for an ordinary account
 */
export async function getControlPanelPageResponse(request, workerEnvironment) {
  const userRow = await getSignedInUserRow(request, workerEnvironment);
  if (!userRow) return getRedirectResponse("/account");
  const pageUrl = new URL(request.url);
  if (!isAdminRow(workerEnvironment, userRow)) pageUrl.pathname = MISSING_PATH_STRING;
  const pageResponse = await workerEnvironment.ASSETS.fetch(new Request(pageUrl, request));
  const privateResponse = new Response(pageResponse.body, pageResponse);
  privateResponse.headers.set("Cache-Control", "private, no-cache, no-transform");
  privateResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
  return privateResponse;
}
