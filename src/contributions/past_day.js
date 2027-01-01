// Limits that count in days, as the database writes its times.
const DAY_MILLISECOND_INTEGER = 86400000;

/**
 * Gets the time some days ago.
 *
 * @param {number} dayInteger how many days
 * @returns {string} the time in ISO 8601, to compare with a row's
 */
export function getDaysAgoString(dayInteger) {
  return new Date(Date.now() - dayInteger * DAY_MILLISECOND_INTEGER).toISOString();
}
