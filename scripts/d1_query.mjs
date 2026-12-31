// Runs SQL on a deployed site's database from this Mac, through wrangler's own sign-in.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getCommandOutputString } from "./contributions/shell_command.mjs";

const REPOSITORY_PATH_STRING = fileURLToPath(new URL("..", import.meta.url));
const DATABASE_BY_ENVIRONMENT_DICT = { production: "theboringcode-dev", staging: "theboringcode-dev-staging" };

/**
 * Reads rows.
 *
 * @param {string} environmentString "production" or "staging"
 * @param {string} sqlString one SELECT
 * @returns {Promise<object[]>} the rows
 * @throws {Error} if wrangler isn't signed in or the SQL fails
 */
export async function getRowList(environmentString, sqlString) {
  return JSON.parse(await getWranglerOutputString(environmentString, ["--json", "--command", sqlString]))[0].results;
}

/**
 * Runs statements that change data.
 *
 * @param {string} environmentString "production" or "staging"
 * @param {string[]} sqlStringList the statements
 * @returns {Promise<void>}
 * @throws {Error} if wrangler isn't signed in or a statement fails
 */
export async function runStatements(environmentString, sqlStringList) {
  const directoryString = await mkdtemp(join(tmpdir(), "d1-"));
  const filePathString = join(directoryString, "statements.sql");
  await writeFile(filePathString, `${sqlStringList.join(";\n")};\n`);
  try {
    await getWranglerOutputString(environmentString, ["--yes", "--file", filePathString]);
  } finally {
    await rm(directoryString, { recursive: true });
  }
}

/**
 * Writes a text as an SQL string.
 *
 * @param {string} textString the text
 * @returns {string} the text in quotes, its own quotes doubled
 */
export function getSqlString(textString) {
  return `'${textString.replaceAll("'", "''")}'`;
}

function getWranglerOutputString(environmentString, argumentList) {
  const environmentArgumentList = environmentString === "staging" ? ["--env", "staging"] : ["--env="];
  return getCommandOutputString(process.execPath, [join(REPOSITORY_PATH_STRING, "node_modules/wrangler/bin/wrangler.js"), "d1", "execute", DATABASE_BY_ENVIRONMENT_DICT[environmentString], "--remote",
    "--config", join(REPOSITORY_PATH_STRING, "wrangler.jsonc"), ...environmentArgumentList, ...argumentList]);
}
