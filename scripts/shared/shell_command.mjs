// Runs one program and waits for it, with a time limit.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const DEFAULT_TIMEOUT_MILLISECOND_INTEGER = 5 * 60000;
const ERROR_CHARACTER_INTEGER = 2000;

/**
 * Runs a program.
 *
 * @param {string} programString the program
 * @param {string[]} argumentList its arguments
 * @param {{inputString?: string, onLine?: (lineString: string) => void, timeoutMillisecondInteger?: number}} [optionDict] what to type into it, who reads its output as it comes, and when to give up
 * @returns {Promise<string>} what it printed
 * @throws {Error} with the end of its output, if it failed or took too long
 */
export async function getCommandOutputString(programString, argumentList, { inputString = "", onLine, timeoutMillisecondInteger = DEFAULT_TIMEOUT_MILLISECOND_INTEGER } = {}) {
  const childProcess = spawn(programString, argumentList, { timeout: timeoutMillisecondInteger, killSignal: "SIGKILL" });
  const outputChunkList = [];
  const errorChunkList = [];
  childProcess.stdout.on("data", (outputChunk) => outputChunkList.push(outputChunk));
  childProcess.stderr.on("data", (errorChunk) => errorChunkList.push(errorChunk));
  if (onLine) createInterface({ input: childProcess.stdout }).on("line", onLine);
  childProcess.stdin.on("error", () => {});
  childProcess.stdin.end(inputString);
  const exitInteger = await new Promise((resolve, reject) => childProcess.on("error", reject).on("close", resolve));
  const outputString = Buffer.concat(outputChunkList).toString();
  if (exitInteger !== 0) throw new Error(`${programString} ended with ${exitInteger ?? "a timeout"}: ${`${outputString}\n${Buffer.concat(errorChunkList)}`.slice(-ERROR_CHARACTER_INTEGER)}`);
  return outputString;
}
