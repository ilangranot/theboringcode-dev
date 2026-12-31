// Adds the tokens of Claude Code's sessions on this Mac to the token_usage table, for the Grafana dashboard: numbers only, never what was said.
// Usage: node scripts/token_usage/report_token_usage.mjs [production|staging]. Running it again changes nothing that didn't grow, also after Claude Code deleted its old logs.
import { homedir } from "node:os";
import { join } from "node:path";
import { TOKEN_USAGE_SCHEMA_STRING } from "../../src/stats/token_usage_schema.js";
import { getSqlString, runStatements } from "../shared/d1_query.mjs";
import { getUsageRowList } from "./claude_log_usage.mjs";

const COLUMN_LIST = ["input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens", "microdollar", "call_count"];

const usageRowList = await getUsageRowList(join(homedir(), ".claude/projects"));
await runStatements(process.argv[2] ?? "production", [TOKEN_USAGE_SCHEMA_STRING, ...usageRowList.map(getUpsertString)]);
console.log(`${usageRowList.length} rows of hour, stream and model`);

function getUpsertString(usageRow) {
  return `INSERT INTO token_usage (hour, stream, model, ${COLUMN_LIST.join(", ")}) VALUES (${[usageRow.hour, usageRow.stream, usageRow.model].map(getSqlString).join(", ")}, ${COLUMN_LIST.map((columnString) => Math.round(usageRow[columnString])).join(", ")}) `
    + `ON CONFLICT (hour, stream, model) DO UPDATE SET ${COLUMN_LIST.map((columnString) => `${columnString} = MAX(${columnString}, excluded.${columnString})`).join(", ")}`;
}
