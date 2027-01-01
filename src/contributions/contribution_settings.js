// The control file of the open source contributions, contributions.json: which models the agents use and the most they may spend. Only a change to that file, reviewed and deployed, raises a limit;
// /cp shows it, and can pause everything, but can't change it. isOn: false stops all sessions. The dollars are Amazon Bedrock's list price, counted by bedrock_gateway.js;
// agentModelString does the work, helperModelString Claude Code's small side jobs, judgeModelString compares the two results. maxParallelSessionInteger works up to 2, the slots in .github/workflows/contribute.yml;
// maxOpenPullRequestInteger is per repo, so no maintainer gets a flood; suggestedLanguageString and minSuggestedStarInteger say which projects "Find new suggestions" looks at when no instructions are saved in /cp, maxSuggestionCheckInteger how many each time. A model must also be allowed for the IAM user theboringcode-bedrock.
import settingDict from "../../contributions.json" with { type: "json" };

/**
 * Gets the limits and models the contributions run with.
 *
 * @returns {object} contributions.json
 */
export function getContributionSettingDict() {
  return settingDict;
}

/**
 * Tells whether this site contributes: staging only shows the panel, so no issue is ever solved or proposed twice.
 *
 * @param {object} workerEnvironment Worker env with ENVIRONMENT_NAME
 * @returns {boolean} true in production
 */
export function isContributingSite(workerEnvironment) {
  return workerEnvironment.ENVIRONMENT_NAME !== "staging";
}

/**
 * Tells whether an agent may call a model.
 *
 * @param {string} modelString the model, e.g. "claude-sonnet-5-6"
 * @returns {boolean} true for the agents' own model and their helper model
 */
export function isAgentModel(modelString) {
  return [settingDict.agentModelString, settingDict.helperModelString].includes(modelString);
}
