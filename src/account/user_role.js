// Who may see and do what: the owner (OWNER_USER_ID) appoints admins, admins see everyone's calls, and everybody else sees only their own.

/**
 * Tells whether an account is the owner's.
 *
 * @param {object} workerEnvironment Worker env with OWNER_USER_ID
 * @param {{id: number}} userRow the account
 * @returns {boolean} true for the owner only
 */
export function isOwnerRow(workerEnvironment, userRow) {
  return String(userRow.id) === workerEnvironment.OWNER_USER_ID;
}

/**
 * Tells whether an account may see everyone's calls.
 *
 * @param {object} workerEnvironment Worker env with OWNER_USER_ID
 * @param {{id: number, is_admin: number}} userRow the account
 * @returns {boolean} true for the owner and the admins the owner appointed
 */
export function isAdminRow(workerEnvironment, userRow) {
  return isOwnerRow(workerEnvironment, userRow) || userRow.is_admin === 1;
}
