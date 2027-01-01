// The words /decisions uses for calls, sessions and visitors. No DOM, so they can be tested.
export const CALL_KIND_LABEL_DICT = {
  path: "Went through the graph", rules: "Simple rules only, no AI", gap: "The graph had no rule for it", unanswered: "The AI gave no answer",
  before: "Before the graph went live", empty: "Nothing to review was sent", refused: "Refused",
};
const CALL_KIND_REASON_DICT = {
  path: "TBC's AI answered, and each decision followed the graph.",
  rules: "Only the rule checker looked at this one, without AI.",
  gap: "It needed a decision the graph doesn't have yet.",
  unanswered: "The AI couldn't be reached or gave no valid answer, so no path was taken.",
  before: "The decision graph wasn't on yet, so there is no path. Prompt texts weren't kept then either.",
  empty: "The call had no change in it, or its pull request couldn't be read.",
  refused: "The call was turned away, for example because the caller wasn't signed in.",
};
const FALLBACK_REASON_DICT = { fallback_error: "The AI failed or was out of credit.", fallback_no_key: "The caller has no AI key and no free trial left.", fallback_rate_limited: "The caller sent too many calls in a short time.", fallback_over_budget: "The day's limit for AI on our key was reached.", tool: "On our key, only reviews use AI for now." };
const CALLER_LABEL_DICT = { own_key: "their own Anthropic key", trial: "their free trial", anonymous: "our key, without signing in", no_key: "our key, no trial left", machine: "our key, one of our machines", review_token: "our key, with their review token" };
const TOOL_LABEL_DICT = { review_code_changes: "Review", talk_to_theboringcode: "Question", chat: "Chat", review_hook: "Review (hook or CI)" };
const ACTIVITY_LABEL_DICT = { get_the_torah: "Read the Torah", list_principles: "Listed the principles", query_the_torah: "Queried the Torah", walk_the_graph: "Walked the graph by hand" };
const SESSION_TYPE_LABEL_DICT = { oauth_authorize: "Signing in", oauth_token: "Signing in", oauth_register: "Signing in", oauth_discovery: "Signing in", sparql: "Queried the graph data", review: "Review (hook or CI)" };
const DAY_MILLISECOND_INTEGER = 86400000;
const PROMPT_DAY_INTEGER = 30;

/**
 * Tells what became of a call.
 *
 * @param {{statusInteger: number, coverageString: string, outcomeString: string, toolString: string}} callRow the call, from /api/decisions
 * @returns {string} a key of CALL_KIND_LABEL_DICT
 */
export function getCallKindString({ statusInteger, coverageString, outcomeString, toolString }) {
  if (statusInteger >= 400 && !outcomeString) return "refused";
  if (coverageString === "covered") return "path";
  if (["gap", "rules"].includes(coverageString)) return coverageString;
  if (coverageString === "no_decision" || (outcomeString.startsWith("fallback") && !isReviewTool(toolString))) return "unanswered";
  return outcomeString ? "before" : "empty";
}

/**
 * Counts what became of several calls.
 *
 * @param {object[]} callRowList the calls
 * @returns {Array<{kindString: string, labelString: string, callInteger: number}>} one entry per kind that occurs, in the order of CALL_KIND_LABEL_DICT
 */
export function getCallKindCountList(callRowList) {
  const callRowListByKindDict = Object.groupBy(callRowList, getCallKindString);
  return Object.entries(CALL_KIND_LABEL_DICT).filter(([kindString]) => callRowListByKindDict[kindString])
    .map(([kindString, labelString]) => ({ kindString, labelString, callInteger: callRowListByKindDict[kindString].length }));
}

/**
 * Says in a sentence why a call took a path, or none.
 *
 * @param {object} callRow the call, from /api/decisions
 * @returns {string} the reason
 */
export function getCallReasonString(callRow) {
  return [CALL_KIND_REASON_DICT[getCallKindString(callRow)], FALLBACK_REASON_DICT[callRow.outcomeString]].filter(Boolean).join(" ");
}

/**
 * Gets a call's prompt, or why there is none.
 *
 * @param {{promptString: string, createdAtString: string}} callRow the call
 * @returns {string} the prompt, or a note in parentheses
 */
export function getPromptLabelString(callRow) {
  if (callRow.promptString) return callRow.promptString;
  if (Date.now() - new Date(callRow.createdAtString) > PROMPT_DAY_INTEGER * DAY_MILLISECOND_INTEGER) return "(prompt deleted after 30 days)";
  return `(no prompt text: ${getUncapitalizedString(CALL_KIND_LABEL_DICT[getCallKindString(callRow)])})`;
}

/**
 * Sums a call up in one line.
 *
 * @param {object} callRow the call
 * @returns {string} e.g. "Review · 2 to fix · 4.1 s"
 */
export function getCallDetailString(callRow) {
  const kindString = getCallKindString(callRow);
  return [getToolLabelString(callRow.toolString), getReviewOutcomeString(callRow), kindString !== "path" && getUncapitalizedString(CALL_KIND_LABEL_DICT[kindString]), getDurationString(callRow.durationMillisecondInteger)].filter(Boolean).join(" · ");
}

/**
 * Tells how a review ended.
 *
 * @param {{isCleanInteger: number|null, findingCountInteger: number|null}} callRow the call
 * @returns {string} e.g. "clean" or "2 to fix"; empty when it wasn't a finished review
 */
export function getReviewOutcomeString({ isCleanInteger, findingCountInteger }) {
  if (isCleanInteger === null) return "";
  if (isCleanInteger) return "clean";
  return findingCountInteger ? `${findingCountInteger} to fix` : "asked for more";
}

/**
 * Says what a session was about, from the calls in it.
 *
 * @param {object[]} callRowList the session's calls, newest first
 * @returns {string} e.g. "Got a change reviewed in 3 rounds; the last one was clean"
 */
export function getSessionPurposeString(callRowList) {
  const answeredRowList = callRowList.filter((callRow) => !["empty", "refused"].includes(getCallKindString(callRow)));
  if (!answeredRowList.length) return "Called TBC without anything to work on, as probes do";
  const reviewRowList = answeredRowList.filter(({ toolString }) => isReviewTool(toolString));
  const questionInteger = answeredRowList.length - reviewRowList.length;
  const outcomeString = reviewRowList.map(getReviewOutcomeString).find(Boolean);
  const purposeList = [
    reviewRowList.length && `got a change reviewed in ${getCountString(reviewRowList.length, "round")}${outcomeString ? `; the last one: ${outcomeString}` : ""}`,
    questionInteger && `asked ${getCountString(questionInteger, "question")}`,
  ].filter(Boolean);
  return getCapitalizedString(purposeList.join(", and "));
}

/**
 * Says what one logged request was.
 *
 * @param {{sessionTypeString: string, pathString: string, methodString: string|null, toolString: string|null}} activityRow the request, from /api/decisions/visitor
 * @returns {string} e.g. "Opened /graph" or "Read the Torah"
 */
export function getActivityLabelString({ sessionTypeString, pathString, methodString, toolString }) {
  if (toolString) return ACTIVITY_LABEL_DICT[toolString] ?? getToolLabelString(toolString);
  if (sessionTypeString === "page_view") return `Opened ${pathString}`;
  if (sessionTypeString === "agent_fetch") return `Read ${pathString}`;
  if (sessionTypeString.startsWith("mcp")) return methodString ? `Connected (${methodString})` : "Connected";
  if (pathString === "/api/chat") return TOOL_LABEL_DICT.chat;
  return SESSION_TYPE_LABEL_DICT[sessionTypeString] ?? `Used the site (${pathString})`;
}

/**
 * Names a visitor.
 *
 * @param {string} visitorKeyString the visitor's key, e.g. "user:1"
 * @param {boolean} isEveryone whether everyone's calls are shown, so an account isn't simply "You"
 * @returns {string} e.g. "Account 1" or "Visitor 84cbb5"
 */
export function getVisitorLabelString(visitorKeyString, isEveryone) {
  const [kindString, idString] = visitorKeyString.split(":");
  if (kindString === "user") return isEveryone ? `Account ${idString}` : "You";
  return idString ? `Visitor ${idString.slice(0, 6)}` : "Unknown visitors";
}

/**
 * Names a tool.
 *
 * @param {string} toolString the tool's name in the log
 * @returns {string} e.g. "Review"
 */
export function getToolLabelString(toolString) {
  return TOOL_LABEL_DICT[toolString] ?? toolString;
}

/**
 * Tells who wrote a prompt.
 *
 * @param {string} toolString the tool's name in the log
 * @returns {string} "Customer" for the chat on our site, "Agent" for calls over MCP or from the review hook
 */
export function getSenderLabelString(toolString) {
  return toolString === "chat" ? "Customer" : "Agent";
}

/**
 * Tells whose AI key paid for a call.
 *
 * @param {string} callerString the caller kind in the log
 * @returns {string} e.g. "their own Anthropic key"; empty when unknown
 */
export function getCallerLabelString(callerString) {
  return CALLER_LABEL_DICT[callerString] ?? callerString;
}

/**
 * Sums up the tokens of a call or of many.
 *
 * @param {{inputTokenInteger: number|null, outputTokenInteger: number|null, cacheReadTokenInteger: number|null, cacheWriteTokenInteger: number|null}} tokenDict the tokens
 * @returns {string} e.g. "1,200 in, 340 out, 9,000 from cache"; "none" when no AI ran
 */
export function getTokenString({ inputTokenInteger, outputTokenInteger, cacheReadTokenInteger, cacheWriteTokenInteger }) {
  const partList = [[inputTokenInteger, "in"], [outputTokenInteger, "out"], [cacheReadTokenInteger, "from cache"], [cacheWriteTokenInteger, "saved to cache"]];
  return partList.filter(([tokenInteger]) => tokenInteger).map(([tokenInteger, labelString]) => `${tokenInteger.toLocaleString("en")} ${labelString}`).join(", ") || "none";
}

/**
 * Writes a duration for people.
 *
 * @param {number} millisecondInteger the duration
 * @returns {string} e.g. "4.1 s", "12 min" or "1 h 5 min"
 */
export function getDurationString(millisecondInteger) {
  if (millisecondInteger < 60000) return `${(millisecondInteger / 1000).toFixed(1)} s`;
  const minuteInteger = Math.round(millisecondInteger / 60000);
  return minuteInteger < 60 ? `${minuteInteger} min` : `${Math.floor(minuteInteger / 60)} h ${minuteInteger % 60} min`;
}

/**
 * Writes a time for people, in their time zone.
 *
 * @param {string} isoString the time
 * @returns {string} e.g. "Dec 24, 09:11"
 */
export function getTimeString(isoString) {
  return new Date(isoString).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

/**
 * Writes a count with its noun.
 *
 * @param {number} countInteger how many
 * @param {string} nounString the noun, singular
 * @returns {string} e.g. "1 prompt" or "3 prompts"
 */
export function getCountString(countInteger, nounString) {
  return `${countInteger.toLocaleString("en")} ${nounString}${countInteger === 1 ? "" : "s"}`;
}

function isReviewTool(toolString) {
  return ["review_code_changes", "review_hook"].includes(toolString);
}

function getCapitalizedString(textString) {
  return textString.charAt(0).toUpperCase() + textString.slice(1);
}

function getUncapitalizedString(textString) {
  return textString.charAt(0).toLowerCase() + textString.slice(1);
}
