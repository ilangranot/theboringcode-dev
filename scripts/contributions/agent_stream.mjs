// Follows Claude Code's stream-json output: what the agent is doing now, how often it asked TBC, and what it said at the end.
const TBC_TOOL_PREFIX_STRING = "mcp__tbc__";

/** Reads one agent's output, line by line. */
export class AgentStream {
  #onActivity;
  #tbcCallInteger = 0;
  #resultDict = null;

  /**
   * @param {(activityString: string) => void} onActivity gets a short line whenever the agent uses a tool
   */
  constructor(onActivity) {
    this.#onActivity = onActivity;
  }

  /**
   * Takes one line of output.
   *
   * @param {string} lineString the line; one that isn't JSON is skipped
   * @returns {void}
   */
  addLine(lineString) {
    const eventDict = getEventDict(lineString);
    if (eventDict?.type === "result") this.#resultDict = eventDict;
    if (eventDict?.type !== "assistant") return;
    for (const { name: toolString, input: inputDict } of eventDict.message.content.filter(({ type }) => type === "tool_use")) {
      if (toolString.startsWith(TBC_TOOL_PREFIX_STRING)) this.#tbcCallInteger += 1;
      this.#onActivity(getActivityString(toolString, inputDict));
    }
  }

  /**
   * Tells whether the agent gave its result.
   *
   * @returns {boolean} true once it did, also when the result is an error
   */
  get isEnded() {
    return this.#resultDict !== null;
  }

  /**
   * Gets how the agent ended.
   *
   * @returns {{summaryString: string, tbcCallInteger: number}} its last words and its number of calls to TBC
   * @throws {Error} if it ended with an error or without a result
   */
  getReportDict() {
    if (!this.#resultDict || this.#resultDict.is_error) throw new Error(`The agent didn't finish: ${this.#resultDict?.result ?? this.#resultDict?.subtype ?? "no result"}`);
    return { summaryString: this.#resultDict.result ?? "", tbcCallInteger: this.#tbcCallInteger };
  }
}

function getEventDict(lineString) {
  try {
    return JSON.parse(lineString);
  } catch {
    return null;
  }
}

function getActivityString(toolString, inputDict = {}) {
  if (toolString.startsWith(TBC_TOOL_PREFIX_STRING)) return `Asking TBC: ${toolString.slice(TBC_TOOL_PREFIX_STRING.length)}`;
  return [toolString, inputDict.description ?? inputDict.file_path ?? inputDict.pattern ?? ""].filter(Boolean).join(": ");
}
