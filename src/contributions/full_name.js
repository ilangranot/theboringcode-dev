// A GitHub project's full name, "owner/name".
const FULL_NAME_REGEX = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;

/**
 * Tells whether a text looks like a project's full name.
 *
 * @param {string} fullNameString e.g. "markedjs/marked"
 * @returns {boolean} whether it does; the project may still not exist
 */
export function isFullName(fullNameString) {
  return FULL_NAME_REGEX.test(fullNameString);
}
