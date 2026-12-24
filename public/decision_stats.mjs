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
 * Groups calls by visitor, each with their sessions.
 *
 * @param {Array<{createdAtString: string, visitorKeyString: string, clientNameString: string}>} callRowList the calls, newest first
 * @returns {Array<{visitorKeyString: string, callRowList: object[], sessionList: object[]}>} the visitors, the one with the newest call first; sessions as getSessionList returns them
 */
export function getVisitorList(callRowList) {
  const callRowListByVisitorMap = Map.groupBy(callRowList, ({ visitorKeyString }) => visitorKeyString);
  return [...callRowListByVisitorMap].map(([visitorKeyString, visitorCallRowList]) => ({ visitorKeyString, callRowList: visitorCallRowList, sessionList: getSessionList(visitorCallRowList) }));
}

/**
 * Adds up the numbers of several calls.
 *
 * @param {object[]} callRowList the calls, newest first
 * @returns {{startString: string, endString: string, spanMillisecondInteger: number, workMillisecondInteger: number, inputTokenInteger: number, outputTokenInteger: number, cacheReadTokenInteger: number, cacheWriteTokenInteger: number}}
 *   when they started and ended, the time from first to last, the time TBC worked, and their tokens
 */
export function getCallTotalDict(callRowList) {
  const getSumInteger = (keyString) => callRowList.reduce((sumInteger, callRow) => sumInteger + (callRow[keyString] ?? 0), 0);
  const startString = callRowList.at(-1).createdAtString;
  const endMillisecondInteger = Date.parse(callRowList[0].createdAtString) + callRowList[0].durationMillisecondInteger;
  return { startString, endString: new Date(endMillisecondInteger).toISOString(), spanMillisecondInteger: endMillisecondInteger - Date.parse(startString), workMillisecondInteger: getSumInteger("durationMillisecondInteger"),
    inputTokenInteger: getSumInteger("inputTokenInteger"), outputTokenInteger: getSumInteger("outputTokenInteger"), cacheReadTokenInteger: getSumInteger("cacheReadTokenInteger"), cacheWriteTokenInteger: getSumInteger("cacheWriteTokenInteger") };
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
 * Finds the calls whose path went through a step of the graph.
 *
 * @param {Array<{decisionPathString: string}>} callRowList the calls
 * @param {string} stepIdString "decision=answer", or the id of a tree, a decision or a leaf
 * @returns {Array<{callRow: object, walkDict: object}>} each such call once, in the same order, with its first walk through the step
 */
export function getStepVisitList(callRowList, stepIdString) {
  const isThroughStep = (walkDict) => [walkDict.leafIdString, ...walkDict.stepList.map(({ decisionIdString }) => decisionIdString), ...getStepKeyList(walkDict)].includes(stepIdString);
  return callRowList.map((callRow) => ({ callRow, walkDict: getWalkList(callRow.decisionPathString).find(isThroughStep) })).filter(({ walkDict }) => walkDict);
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
