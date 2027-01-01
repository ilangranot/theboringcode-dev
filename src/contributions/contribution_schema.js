// The tables behind /cp: the repos we contribute to, the contributions (one issue each), the sessions (each issue is solved twice, with TBC and without), the lesson each contribution taught, the answer to what its project last wrote, and the suggested issues.
// A table that exists already doesn't get a new column from here: add it with wrangler d1 execute before the deploy.
const SCHEMA_STATEMENT_LIST = [
  "CREATE TABLE IF NOT EXISTS contribution_repository (id INTEGER PRIMARY KEY, full_name TEXT NOT NULL UNIQUE, image TEXT NOT NULL, setup_command TEXT NOT NULL, test_command TEXT NOT NULL, policy_url TEXT NOT NULL, created_at TEXT NOT NULL, base_branch TEXT, is_human_review_required INTEGER NOT NULL DEFAULT 1, is_auto_pick_on INTEGER NOT NULL DEFAULT 0, auto_pick_empty_at TEXT)",
  "CREATE TABLE IF NOT EXISTS contribution (id INTEGER PRIMARY KEY, repository_id INTEGER NOT NULL REFERENCES contribution_repository(id), issue_number INTEGER NOT NULL, issue_title TEXT NOT NULL, base_sha TEXT NOT NULL, status TEXT NOT NULL, "
    + "preferred_arm TEXT, judge_reason TEXT, judge_score_with_tbc INTEGER, judge_score_without_tbc INTEGER, judge_microdollar INTEGER NOT NULL DEFAULT 0, pull_request_url TEXT, created_at TEXT NOT NULL, decided_at TEXT, "
    + "setup_command TEXT, test_command TEXT, criterion_json TEXT, is_auto_approved INTEGER NOT NULL DEFAULT 0, taken_reason TEXT, progress_json TEXT, progress_at TEXT)",
  "CREATE TABLE IF NOT EXISTS contribution_session (id INTEGER PRIMARY KEY, contribution_id INTEGER NOT NULL REFERENCES contribution(id), arm TEXT NOT NULL, status TEXT NOT NULL, model TEXT, model_token_hash TEXT UNIQUE, runner_token_hash TEXT UNIQUE, "
    + "created_at TEXT NOT NULL, started_at TEXT, seen_at TEXT, finished_at TEXT, activity TEXT, call_count INTEGER NOT NULL DEFAULT 0, token_count INTEGER NOT NULL DEFAULT 0, microdollar INTEGER NOT NULL DEFAULT 0, "
    + "test_before TEXT, test_after TEXT, tbc_call_count INTEGER, added_line_count INTEGER, removed_line_count INTEGER, summary TEXT, diff TEXT)",
  "CREATE TABLE IF NOT EXISTS contribution_control (id INTEGER PRIMARY KEY CHECK (id = 1), is_paused INTEGER NOT NULL DEFAULT 0, is_auto_approve_on INTEGER NOT NULL DEFAULT 0, suggestion_instruction TEXT)",
  "CREATE TABLE IF NOT EXISTS contribution_lesson (contribution_id INTEGER PRIMARY KEY REFERENCES contribution(id), principle TEXT NOT NULL, label TEXT NOT NULL, rule TEXT NOT NULL, problem TEXT NOT NULL, status TEXT NOT NULL, pull_request_url TEXT)",
  "CREATE TABLE IF NOT EXISTS contribution_answer (contribution_id INTEGER PRIMARY KEY REFERENCES contribution(id), message_json TEXT NOT NULL, last_message_at TEXT NOT NULL, draft TEXT, is_code_change_asked INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS contribution_suggestion (id INTEGER PRIMARY KEY, full_name TEXT NOT NULL, star_count INTEGER NOT NULL, issue_number INTEGER NOT NULL, issue_title TEXT NOT NULL, reason TEXT NOT NULL, policy_url TEXT NOT NULL, policy_summary TEXT NOT NULL, "
    + "is_human_review_required INTEGER NOT NULL, base_branch TEXT NOT NULL, image TEXT NOT NULL, setup_command TEXT NOT NULL, test_command TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (full_name, issue_number))",
  // One row per project the search looked at, so the next search goes on to others.
  "CREATE TABLE IF NOT EXISTS contribution_check (full_name TEXT PRIMARY KEY, is_ai_welcome INTEGER NOT NULL, checked_at TEXT NOT NULL)",
  // Searches and drafted answers; both count toward the limits.
  "CREATE TABLE IF NOT EXISTS contribution_search_cost (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, microdollar INTEGER NOT NULL)",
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
