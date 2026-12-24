// The numbers behind /decisions, computed from the calls /api/decisions returns. No DOM, so they can be tested.
const PASS_LEAF_ID_STRING = "nothing_to_fix";
// The same gap as the visitor_session view in src/session_log/session_log.js.
const SESSION_GAP_MILLISECOND_INTEGER = 30 * 60000;

/**
 * Splits a saved path into its walks.
 *
 * @param {string} decisionPathString one line per walk, e.g. "naming_tree: which_name=list > list_name"
 * @returns {Array<{treeIdString: string, stepList: Array<{decisionIdString: string, answerKeyString: string}>, leafIdString: string, isPass: boolean}>} the walks; isPass when there was nothing to fix
 */
export function getWalkList(decisionPathString) {
  return decisionPathString.split("\n").filter(Boolean).map((lineString) => {
    const [treeIdString, pathString] = lineString.split(": ");
    const partList = pathString.split(" > ");
    const leafIdString = partList.pop();
    const stepList = partList.map((partString) => partString.split("=")).map(([decisionIdString, answerKeyString]) => ({ decisionIdString, answerKeyString }));
    return { treeIdString, stepList, leafIdString, isPass: leafIdString === PASS_LEAF_ID_STRING };
  });
}

/**
 * Groups calls into sessions: one visitor's calls from one client, each at most 30 minutes after the one before.
 *
 * @param {Array<{createdAtString: string, visitorKeyString: string, clientNameString: string}>} callRowList the calls, newest first
 * @returns {Array<{visitorKeyString: string, clientNameString: string, callRowList: object[]}>} the sessions, the one with the newest call first; its calls newest first
 */
export function getSessionList(callRowList) {
  const sessionList = [];
  const openSessionByVisitorDict = {};
  callRowList.forEach((callRow) => {
    const { visitorKeyString, clientNameString } = callRow;
    const openKeyString = `${visitorKeyString} ${clientNameString}`;
    const openSessionDict = openSessionByVisitorDict[openKeyString];
    if (openSessionDict && new Date(openSessionDict.callRowList.at(-1).createdAtString) - new Date(callRow.createdAtString) <= SESSION_GAP_MILLISECOND_INTEGER) {
      openSessionDict.callRowList.push(callRow);
      return;
    }
    openSessionByVisitorDict[openKeyString] = { visitorKeyString, clientNameString, callRowList: [callRow] };
    sessionList.push(openSessionByVisitorDict[openKeyString]);
  });
  return sessionList;
}

/**
 * Counts how many walks took each step of the graph.
 *
 * @param {Array<{decisionPathString: string}>} callRowList the calls
 * @returns {Object<string, number>} the walks by step: "decision=answer", or a tree's id for its first step
 */
export function getStepCountDict(callRowList) {
  const walkCountByStepDict = {};
  callRowList.flatMap(({ decisionPathString }) => getWalkList(decisionPathString)).flatMap(getStepKeyList)
    .forEach((stepKeyString) => { walkCountByStepDict[stepKeyString] = (walkCountByStepDict[stepKeyString] ?? 0) + 1; });
  return walkCountByStepDict;
}

/**
 * Gets the steps of a walk as the keys getStepCountDict counts by.
 *
 * @param {{treeIdString: string, stepList: Array<{decisionIdString: string, answerKeyString: string}>}} walkDict the walk, from getWalkList
 * @returns {string[]} the tree's id, then "decision=answer" per step
 */
export function getStepKeyList({ treeIdString, stepList }) {
  return [treeIdString, ...stepList.map(({ decisionIdString, answerKeyString }) => `${decisionIdString}=${answerKeyString}`)];
}
