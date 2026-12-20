// TBC's memory per signed-in user (D1 table tbc_memory): the rounds of review_code_changes and talk_to_theboringcode, kept 30 days, so the next call remembers them.

const HOUR_MILLISECOND_INTEGER = 3600000;
const MEMORY_WINDOW_MILLISECOND_INTEGER = 24 * HOUR_MILLISECOND_INTEGER;
const EXPIRY_MILLISECOND_INTEGER = 30 * MEMORY_WINDOW_MILLISECOND_INTEGER;
const MESSAGE_CHARACTER_INTEGER = 4000;
const DIFF_CHARACTER_INTEGER = 8000;
const ANSWER_CHARACTER_INTEGER = 8000;
const MAX_ROUND_INTEGER = 8;
const MAX_MEMORY_CHARACTER_INTEGER = 40000;
const SCHEMA_STATEMENT_LIST = [
  "CREATE TABLE IF NOT EXISTS tbc_memory (id INTEGER PRIMARY KEY, visitor_key TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, tool TEXT NOT NULL, message TEXT, diff_excerpt TEXT, answer TEXT, pull_request_url TEXT)",
  "CREATE INDEX IF NOT EXISTS tbc_memory_visitor_created ON tbc_memory(visitor_key, created_at)",
];
let schemaPromise;

/**
 * Remembers one round for 30 days. Does nothing without a key or a database.
 *
 * @param {object} env Worker env with DB
 * @param {string|null} visitorKeyString the key of the signed-in user, "user:<id>"
 * @param {{toolString: string, messageString: string, diffString: string, answerString: string, pullRequestUrlString: string|undefined}} roundDict the call and its answer
 * @returns {Promise<void>}
 */
export async function addMemoryRow(env, visitorKeyString, { toolString, messageString, diffString, answerString, pullRequestUrlString }) {
  if (!visitorKeyString || !env.DB) return;
  await getSchemaReadyPromise(env);
  const nowMillisecondInteger = Date.now();
  const expiresAtString = new Date(nowMillisecondInteger + EXPIRY_MILLISECOND_INTEGER).toISOString();
  await env.DB.prepare("INSERT INTO tbc_memory (visitor_key, created_at, expires_at, tool, message, diff_excerpt, answer, pull_request_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(visitorKeyString, new Date(nowMillisecondInteger).toISOString(), expiresAtString, toolString, (messageString || "").slice(0, MESSAGE_CHARACTER_INTEGER), (diffString || "").slice(0, DIFF_CHARACTER_INTEGER),
      (answerString || "").slice(0, ANSWER_CHARACTER_INTEGER), pullRequestUrlString || null).run();
}

/**
 * Gets what TBC remembers of a visitor's last 24 hours: at most 8 rounds and 40,000 characters, newest first.
 *
 * @param {object} env Worker env with DB
 * @param {string|null} visitorKeyString the key of the signed-in user, "user:<id>"
 * @returns {Promise<string>} one <round> block per remembered round, or "" when there are none
 */
export async function getMemoryString(env, visitorKeyString) {
  if (!visitorKeyString || !env.DB) return "";
  await getSchemaReadyPromise(env);
  const nowMillisecondInteger = Date.now();
  const { results: memoryRowList } = await env.DB.prepare("SELECT * FROM tbc_memory WHERE visitor_key = ? AND created_at > ? AND expires_at > ? ORDER BY created_at DESC, id DESC LIMIT ?")
    .bind(visitorKeyString, new Date(nowMillisecondInteger - MEMORY_WINDOW_MILLISECOND_INTEGER).toISOString(), new Date(nowMillisecondInteger).toISOString(), MAX_ROUND_INTEGER).all();
  const roundStringList = [];
  let characterInteger = 0;
  for (const memoryRow of memoryRowList) {
    const roundString = getRoundString(memoryRow);
    characterInteger += roundString.length;
    if (characterInteger > MAX_MEMORY_CHARACTER_INTEGER) break;
    roundStringList.push(roundString);
  }
  return roundStringList.join("\n");
}

/**
 * Deletes everything TBC remembers of a visitor.
 *
 * @param {object} env Worker env with DB
 * @param {string} visitorKeyString the visitor's key
 * @returns {Promise<void>}
 */
export async function deleteMemoryByVisitorKey(env, visitorKeyString) {
  await getSchemaReadyPromise(env);
  await env.DB.prepare("DELETE FROM tbc_memory WHERE visitor_key = ?").bind(visitorKeyString).run();
}

/**
 * Deletes every round that has expired.
 *
 * @param {object} env Worker env with DB
 * @returns {Promise<void>}
 */
export async function deleteExpiredMemory(env) {
  await getSchemaReadyPromise(env);
  await env.DB.prepare("DELETE FROM tbc_memory WHERE expires_at <= ?").bind(new Date().toISOString()).run();
}

function getRoundString(memoryRow) {
  const partStringList = [memoryRow.message, memoryRow.diff_excerpt, memoryRow.pull_request_url, memoryRow.answer].filter(Boolean);
  return `<round at="${memoryRow.created_at}" tool="${memoryRow.tool}">\n${partStringList.join("\n")}\n</round>`;
}

function getSchemaReadyPromise(env) {
  schemaPromise ??= env.DB.batch(SCHEMA_STATEMENT_LIST.map((statementString) => env.DB.prepare(statementString))).catch((error) => { schemaPromise = null; throw error; });
  return schemaPromise;
}
