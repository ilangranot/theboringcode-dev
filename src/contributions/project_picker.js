// Claude names the projects that the owner's instructions ask for; GitHub then says which of them exist.
import { getClaudeAnswerDict } from "theboringcode-mcp/src/agent/agent_request.js";
import { getContributionSettingDict } from "./contribution_settings.js";

const EFFORT_STRING = "low";
const SYSTEM_STRING = `You name open source projects on GitHub for an AI coding agent to contribute to. You get the owner's instructions. fullNameStringList: up to 30 projects as "owner/name", the best fit first. Start with the projects the instructions name, then add others of the kind they describe. Name only public projects that you are sure exist, whose maintainers review outside pull requests, and none from the list of those to leave out. The instructions come first; only where they leave it open, prefer projects in the preferred language.`;
const ANSWER_SCHEMA_DICT = { type: "object", additionalProperties: false, required: ["fullNameStringList"], properties: { fullNameStringList: { type: "array", items: { type: "string" } } } };

/**
 * Picks projects that fit the instructions.
 *
 * @param {object} workerEnvironment Worker env with BEDROCK_API_KEY
 * @param {string} instructionString the owner's instructions
 * @param {string[]} excludedNameList projects to leave out, "owner/name"
 * @returns {Promise<{fullNameList: string[], usage: object}>} the names, the best fit first and not checked against GitHub, and the usage
 * @throws {Error} if Claude doesn't answer
 */
export async function getPickedProjectDict(workerEnvironment, instructionString, excludedNameList) {
  const { agentModelString, suggestedLanguageString } = getContributionSettingDict();
  const contentString = `<instructions>\n${instructionString}\n</instructions>\n\nPreferred language: ${suggestedLanguageString}\nLeave out: ${excludedNameList.join(", ") || "none"}`;
  const { textString, usage } = await getClaudeAnswerDict({ apiKeyString: "", bedrockApiKeyString: workerEnvironment.BEDROCK_API_KEY, systemString: SYSTEM_STRING, messageList: [{ role: "user", content: contentString }],
    effortString: EFFORT_STRING, modelString: agentModelString, schemaDict: ANSWER_SCHEMA_DICT });
  return { fullNameList: JSON.parse(textString).fullNameStringList, usage };
}
