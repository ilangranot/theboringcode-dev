// Every hour (cron in wrangler.jsonc) the number of registered users goes to Workers Analytics Engine, dataset <agent dataset>_stats,
// so Grafana can show it per environment: blob1 = "registered_users", double1 = the count.

/**
 * Counts the users table and writes the count as one STATS_ANALYTICS data point.
 *
 * @param {object} env Worker env with DB and STATS_ANALYTICS
 * @returns {Promise<number>} the number of registered users
 */
export async function addRegisteredUserCountDataPoint(env) {
  const { userCountInteger } = await env.DB.prepare("SELECT COUNT(*) AS userCountInteger FROM users").first();
  env.STATS_ANALYTICS?.writeDataPoint({ indexes: ["registered_users"], blobs: ["registered_users"], doubles: [userCountInteger] });
  return userCountInteger;
}
