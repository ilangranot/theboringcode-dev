// What the panel's route handlers share: who may call them, the body, and the error.
import { getJsonResponse } from "../account/http_response.js";
import { isAdminRow, isOwnerRow } from "../account/user_role.js";
import { setContributionSchema } from "./contribution_schema.js";

/**
 * Lets only admins through to a handler.
 *
 * @param {Function} routeHandler gets (request, workerEnvironment, userRow)
 * @returns {Function} the handler, which answers 401 or 403 to others
 */
export function getAdminHandler(routeHandler) {
  return async (request, workerEnvironment, userRow) => {
    if (!userRow) return getErrorResponse("Not signed in.", 401);
    if (!isAdminRow(workerEnvironment, userRow)) return getErrorResponse("Only admins use the control panel.", 403);
    await setContributionSchema(workerEnvironment);
    return routeHandler(request, workerEnvironment, userRow);
  };
}

/**
 * Lets only the owner through to a handler: what it does reaches other projects in their name, or changes the Torah.
 *
 * @param {Function} routeHandler gets (request, workerEnvironment, userRow)
 * @returns {Function} the handler, which answers 401 or 403 to others
 */
export function getOwnerHandler(routeHandler) {
  return getAdminHandler((request, workerEnvironment, userRow) => (isOwnerRow(workerEnvironment, userRow) ? routeHandler(request, workerEnvironment, userRow) : getErrorResponse("Only the owner decides this.", 403)));
}

/**
 * Reads a request's JSON body.
 *
 * @param {Request} request the HTTP request
 * @returns {Promise<object>} the body; empty when it isn't JSON
 */
export function getBodyDict(request) {
  return request.json().catch(() => ({}));
}

/**
 * Answers with an error the panel shows as it is.
 *
 * @param {string} errorString the reason in plain words
 * @param {number} [statusInteger] the HTTP status
 * @returns {Response} JSON with errorString
 */
export function getErrorResponse(errorString, statusInteger = 400) {
  return getJsonResponse({ errorString }, statusInteger);
}
