// The tables behind /cp: the repos we contribute to, the contributions (one issue each), and the sessions (each issue is solved twice, with TBC and without).
const SCHEMA_STATEMENT_LIST = [
  "CREATE TABLE IF NOT EXISTS contribution_repository (id INTEGER PRIMARY KEY, full_name TEXT NOT NULL UNIQUE, image TEXT NOT NULL, setup_command TEXT NOT NULL, test_command TEXT NOT NULL, policy_url TEXT NOT NULL, created_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS contribution (id INTEGER PRIMARY KEY, repository_id INTEGER NOT NULL REFERENCES contribution_repository(id), issue_number INTEGER NOT NULL, issue_title TEXT NOT NULL, base_sha TEXT NOT NULL, status TEXT NOT NULL, "
    + "preferred_arm TEXT, judge_reason TEXT, judge_score_with_tbc INTEGER, judge_score_without_tbc INTEGER, judge_microdollar INTEGER NOT NULL DEFAULT 0, pull_request_url TEXT, created_at TEXT NOT NULL, decided_at TEXT)",
  "CREATE TABLE IF NOT EXISTS contribution_session (id INTEGER PRIMARY KEY, contribution_id INTEGER NOT NULL REFERENCES contribution(id), arm TEXT NOT NULL, status TEXT NOT NULL, model TEXT, model_token_hash TEXT UNIQUE, runner_token_hash TEXT UNIQUE, "
    + "created_at TEXT NOT NULL, started_at TEXT, seen_at TEXT, finished_at TEXT, activity TEXT, call_count INTEGER NOT NULL DEFAULT 0, token_count INTEGER NOT NULL DEFAULT 0, microdollar INTEGER NOT NULL DEFAULT 0, "
    + "test_before TEXT, test_after TEXT, tbc_call_count INTEGER, added_line_count INTEGER, removed_line_count INTEGER, summary TEXT, diff TEXT)",
  "CREATE TABLE IF NOT EXISTS contribution_control (id INTEGER PRIMARY KEY CHECK (id = 1), is_paused INTEGER NOT NULL)",
];
const readyPromiseByDatabaseMap = new WeakMap();

/**
 * Makes the tables, once per database.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @returns {Promise<void>}
 */
export async function setContributionSchema(workerEnvironment) {
  if (!readyPromiseByDatabaseMap.has(workerEnvironment.DB)) {
    readyPromiseByDatabaseMap.set(workerEnvironment.DB, workerEnvironment.DB.batch(SCHEMA_STATEMENT_LIST.map((statementString) => workerEnvironment.DB.prepare(statementString))));
  }
  await readyPromiseByDatabaseMap.get(workerEnvironment.DB);
}
