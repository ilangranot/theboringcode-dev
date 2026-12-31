// The Docker container a session runs in. The other project's code, its tests and the agent all run here; the machine outside only starts it and reads from it.
import { getCommandOutputString } from "./shell_command.mjs";

const REPOSITORY_PATH_STRING = "/repo";
const MEMORY_STRING = "6g";

/** One container over one checked-out repo. */
export class Container {
  #nameString;
  #imageString;
  #workDirectoryString;

  /**
   * @param {string} nameString the container's name
   * @param {string} imageString the Docker image with the project's language; Debian-based, with git
   * @param {string} workDirectoryString the checked-out repo on this machine
   */
  constructor(nameString, imageString, workDirectoryString) {
    this.#nameString = nameString;
    this.#imageString = imageString;
    this.#workDirectoryString = workDirectoryString;
  }

  /**
   * Starts it, with Claude Code inside.
   *
   * @returns {Promise<void>}
   */
  async start() {
    await getCommandOutputString("docker", ["run", "--detach", "--name", this.#nameString, "--memory", MEMORY_STRING, "--security-opt", "no-new-privileges", "--volume", `${this.#workDirectoryString}:${REPOSITORY_PATH_STRING}`,
      "--volume", `${process.env.CLAUDE_PATH}:/usr/local/bin/claude:ro`, "--workdir", REPOSITORY_PATH_STRING, "--entrypoint", "sleep", this.#imageString, "infinity"]);
    await this.getOutputString(`git config --global --add safe.directory ${REPOSITORY_PATH_STRING}`);
  }

  /**
   * Runs a shell command in it.
   *
   * @param {string} commandString the command
   * @param {{environmentDict?: Record<string, string>, inputString?: string, onLine?: (lineString: string) => void, timeoutMillisecondInteger?: number}} [optionDict] environment variables, input, a reader of its output, and a time limit
   * @returns {Promise<string>} what it printed
   * @throws {Error} if it failed or took too long
   */
  getOutputString(commandString, { environmentDict = {}, ...optionDict } = {}) {
    const environmentArgumentList = Object.entries(environmentDict).flatMap(([nameString, valueString]) => ["--env", `${nameString}=${valueString}`]);
    return getCommandOutputString("docker", ["exec", "--interactive", ...environmentArgumentList, this.#nameString, "bash", "-c", commandString], optionDict);
  }

  /**
   * Tells whether a shell command succeeds in it.
   *
   * @param {string} commandString the command
   * @param {number} timeoutMillisecondInteger when to give up
   * @returns {Promise<boolean>} true when it ended with 0 in time
   */
  async isSuccessful(commandString, timeoutMillisecondInteger) {
    try {
      await this.getOutputString(commandString, { timeoutMillisecondInteger });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Writes a file in it.
   *
   * @param {string} pathString the file's path in the container
   * @param {string} contentString its content
   * @returns {Promise<void>}
   */
  async writeFile(pathString, contentString) {
    await this.getOutputString(`cat > '${pathString}'`, { inputString: contentString });
  }

  /**
   * Stops and removes it.
   *
   * @returns {Promise<void>}
   */
  async close() {
    await getCommandOutputString("docker", ["rm", "--force", this.#nameString]).catch(() => {});
  }
}
