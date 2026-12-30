// Every hour (cron in wrangler.jsonc) the number of registered users goes to Workers Analytics Engine, dataset <agent dataset>_stats,
// so Grafana can show it per environment: blob1 = "registered_users", double1 = the count, without the owner's own account.

/**
 * Counts the users, without the owner, and writes the count as one STATS_ANALYTICS data point.
 *
 * @param {object} workerEnvironment Worker env with DB, OWNER_USER_ID and STATS_ANALYTICS
 * @returns {Promise<number>} the number of registered users
 */
export async function addRegisteredUserCountDataPoint(workerEnvironment) {
  const { userCountInteger } = await workerEnvironment.DB.prepare("SELECT COUNT(*) AS userCountInteger FROM users WHERE id <> ?").bind(Number(workerEnvironment.OWNER_USER_ID)).first();
  workerEnvironment.STATS_ANALYTICS?.writeDataPoint({ indexes: ["registered_users"], blobs: ["registered_users"], doubles: [userCountInteger] });
  return userCountInteger;
}
