// Who may see and do what: the owner (OWNER_USER_ID) appoints admins, admins see everyone's calls, and everybody else sees only their own.

/**
 * Tells whether an account is the owner's.
 *
 * @param {object} env Worker env with OWNER_USER_ID
 * @param {{id: number}} userRow the account
 * @returns {boolean} true for the owner only
 */
export function isOwnerRow(env, userRow) {
  return String(userRow.id) === env.OWNER_USER_ID;
}

/**
 * Tells whether an account may see everyone's calls.
 *
 * @param {object} env Worker env with OWNER_USER_ID
 * @param {{id: number, is_admin: number}} userRow the account
 * @returns {boolean} true for the owner and the admins the owner appointed
 */
export function isAdminRow(env, userRow) {
  return isOwnerRow(env, userRow) || userRow.is_admin === 1;
}
