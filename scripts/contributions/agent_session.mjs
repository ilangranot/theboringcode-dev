// One session: the repo at the commit both sessions start from, its tests, Claude Code on the issue, the tests again, and the change it made.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgentStream } from "./agent_stream.mjs";
import { Container } from "./container.mjs";
import { getMachineTokenString } from "../shared/machine_token.mjs";
import { getCommandOutputString } from "../shared/shell_command.mjs";

const MINUTE_MILLISECOND_INTEGER = 60000;
const SETUP_MINUTE_INTEGER = 15;
const TEST_MINUTE_INTEGER = 20;
const MCP_CONFIG_PATH_STRING = "/tmp/mcp.json";
const TBC_INSTRUCTION_STRING = "You are connected to the tbc MCP server. Follow its instructions.";

/** Runs one claimed session in its own container. */
export class AgentSession {
  #sessionDict;
  #sessionReporter;
  #container;
  #isStopped = false;

  /**
   * @param {object} sessionDict the session, as the site's claim returned it
   * @param {import("./session_reporter.mjs").SessionReporter} sessionReporter gets what the session is doing
   */
  constructor(sessionDict, sessionReporter) {
    this.#sessionDict = sessionDict;
    this.#sessionReporter = sessionReporter;
  }

  /**
   * Solves the issue.
   *
   * @returns {Promise<object>} the finish report's testBeforeString, testAfterString, tbcCallInteger, addedLineInteger, removedLineInteger, summaryString and diffString
   * @throws {Error} if the repo can't be set up, the agent fails, or an admin stopped the session
   */
  async getResultDict() {
    const { setupCommandString } = this.#sessionDict;
    this.#sessionReporter.startReporting(() => { this.#isStopped = true; this.close(); });
    await this.#startContainer();
    this.#sessionReporter.setActivity("Installing the repo");
    await this.#container.getOutputString(setupCommandString, { timeoutMillisecondInteger: SETUP_MINUTE_INTEGER * MINUTE_MILLISECOND_INTEGER });
    // What installing left behind is not the agent's change.
    await this.#container.getOutputString("git add -A && git -c user.name=setup -c user.email=setup@localhost commit -qm setup --allow-empty --no-verify");
    const testBeforeString = await this.#getTestResultString("Running the tests before");
    const { summaryString, tbcCallInteger } = await this.#getAgentReportDict();
    const testAfterString = await this.#getTestResultString("Running the tests after");
    // Agents keep notes for themselves in .claude: not part of the change, and they would tell the judge which session had TBC.
    await this.#container.getOutputString("git add -A -- . ':!.claude'");
    const [addedLineInteger, removedLineInteger] = getLineCountList(await this.#container.getOutputString("git diff --cached --numstat HEAD"));
    return { testBeforeString, testAfterString, summaryString, tbcCallInteger, addedLineInteger, removedLineInteger, diffString: await this.#container.getOutputString("git diff --cached --no-ext-diff --no-color HEAD") };
  }

  /**
   * Removes the container and everything in it.
   *
   * @returns {Promise<void>}
   */
  async close() {
    await this.#container?.close();
  }

  async #startContainer() {
    const { idInteger, fullNameString, baseShaString, imageString } = this.#sessionDict;
    this.#sessionReporter.setActivity("Getting the repo");
    const workDirectoryString = await mkdtemp(join(tmpdir(), `session-${idInteger}-`));
    await getCommandOutputString("git", ["clone", "-q", `https://github.com/${fullNameString}.git`, workDirectoryString]);
    await getCommandOutputString("git", ["-C", workDirectoryString, "checkout", "-q", baseShaString]);
    this.#container = new Container(`session-${idInteger}`, imageString, workDirectoryString);
    await this.#container.start();
    if (this.#isStopped) await this.close();
  }

  async #getTestResultString(activityString) {
    this.#sessionReporter.setActivity(activityString);
    const isPassed = await this.#container.isSuccessful(this.#sessionDict.testCommandString, TEST_MINUTE_INTEGER * MINUTE_MILLISECOND_INTEGER);
    if (this.#isStopped) throw new Error("Stopped in the control panel.");
    return isPassed ? "passed" : "failed";
  }

  async #getAgentReportDict() {
    const { settingDict, tbcMcpUrlString } = this.#sessionDict;
    this.#sessionReporter.setActivity("Reading the issue");
    const agentStream = new AgentStream((activityString) => this.#sessionReporter.setActivity(activityString));
    await this.#setMcpConfig(tbcMcpUrlString);
    await this.#container.getOutputString(this.#getAgentCommandString(tbcMcpUrlString), { environmentDict: this.#getAgentEnvironmentDict(), inputString: await this.#getPromptString(), onLine: (lineString) => agentStream.addLine(lineString),
      timeoutMillisecondInteger: settingDict.maxSessionMinuteInteger * MINUTE_MILLISECOND_INTEGER })
      // What the agent said about its own failure says more than how its program ended.
      .catch((commandError) => { if (!agentStream.isEnded) throw commandError; });
    // The project's own tests run next, and must not find the token in it.
    await this.#container.getOutputString(`rm -f ${MCP_CONFIG_PATH_STRING}`);
    return agentStream.getReportDict();
  }

  async #setMcpConfig(tbcMcpUrlString) {
    const mcpServerDict = tbcMcpUrlString ? { tbc: await this.#getTbcServerDict(tbcMcpUrlString) } : {};
    await this.#container.writeFile(MCP_CONFIG_PATH_STRING, JSON.stringify({ mcpServers: mcpServerDict }));
  }

  async #getTbcServerDict(tbcMcpUrlString) {
    const machineTokenString = await getMachineTokenString(tbcMcpUrlString);
    return { type: "http", url: tbcMcpUrlString, ...(machineTokenString && { headers: { Authorization: `Bearer ${machineTokenString}` } }) };
  }

  #getAgentCommandString(tbcMcpUrlString) {
    const { settingDict } = this.#sessionDict;
    // Neither session may look the fix up. The container is the sandbox, so nothing in it asks for permission.
    return [`claude -p --output-format stream-json --verbose --no-session-persistence --dangerously-skip-permissions --strict-mcp-config --mcp-config ${MCP_CONFIG_PATH_STRING} --disallowedTools WebFetch WebSearch`,
      `--model global.anthropic.${settingDict.agentModelString} --effort ${settingDict.agentEffortString} --max-budget-usd ${settingDict.maxSessionDollarNumber}`,
      tbcMcpUrlString ? `--append-system-prompt '${TBC_INSTRUCTION_STRING}'` : ""].join(" ");
  }

  #getAgentEnvironmentDict() {
    const { gatewayUrlString, modelTokenString, settingDict } = this.#sessionDict;
    const agentModelString = `global.anthropic.${settingDict.agentModelString}`;
    return { CLAUDE_CODE_USE_BEDROCK: "1", AWS_REGION: "us-east-1", ANTHROPIC_BEDROCK_BASE_URL: gatewayUrlString, AWS_BEARER_TOKEN_BEDROCK: modelTokenString, ANTHROPIC_DEFAULT_SONNET_MODEL: agentModelString, ANTHROPIC_DEFAULT_OPUS_MODEL: agentModelString,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: `global.anthropic.${settingDict.helperModelString}`, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", IS_SANDBOX: "1" };
  }

  async #getPromptString() {
    const { fullNameString, issueInteger, testCommandString } = this.#sessionDict;
    const issueResponse = await fetch(`https://api.github.com/repos/${fullNameString}/issues/${issueInteger}`, { headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" } });
    if (!issueResponse.ok) throw new Error(`GitHub didn't give the issue: ${issueResponse.status}`);
    const { title: titleString, body: bodyString } = await issueResponse.json();
    return `You are contributing to the open source project ${fullNameString}, checked out in the current directory. Solve this issue the way its maintainers would want it: follow the project's contributing guide and style, add or update tests, `
      + `and change only what the issue needs. The project's tests run with: ${testCommandString}\nLeave your change uncommitted. When you are done, say in a few sentences what you changed and why.\n\n<issue number="${issueInteger}">\n# ${titleString}\n\n${bodyString ?? ""}\n</issue>`;
  }
}

function getLineCountList(numstatString) {
  const countPairList = numstatString.split("\n").filter(Boolean).map((lineString) => lineString.split("\t").slice(0, 2).map((countString) => Number(countString) || 0));
  return countPairList.reduce(([addedInteger, removedInteger], [fileAddedInteger, fileRemovedInteger]) => [addedInteger + fileAddedInteger, removedInteger + fileRemovedInteger], [0, 0]);
}
