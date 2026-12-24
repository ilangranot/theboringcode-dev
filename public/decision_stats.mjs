// The numbers behind /decisions, computed from the calls /api/decisions returns. No DOM, so they can be tested.
const PASS_LEAF_ID_STRING = "nothing_to_fix";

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
 * Counts the calls of each day, days without calls included.
 *
 * @param {Array<{createdAtString: string, coverageString: string}>} callRowList the calls
 * @param {number} dayInteger how many days, today included
 * @param {Date} [nowDate] the last day
 * @returns {Array<{dayString: string, coveredInteger: number, gapInteger: number}>} oldest first, by UTC day
 */
export function getDayCountList(callRowList, dayInteger, nowDate = new Date()) {
  const dayCountByDayDict = {};
  for (let agoInteger = dayInteger - 1; agoInteger >= 0; agoInteger--) {
    const dayString = new Date(nowDate.getTime() - agoInteger * 86400000).toISOString().slice(0, 10);
    dayCountByDayDict[dayString] = { dayString, coveredInteger: 0, gapInteger: 0 };
  }
  callRowList.forEach(({ createdAtString, coverageString }) => {
    const dayCountDict = dayCountByDayDict[createdAtString.slice(0, 10)];
    if (dayCountDict) dayCountDict[coverageString === "covered" ? "coveredInteger" : "gapInteger"]++;
  });
  return Object.values(dayCountByDayDict);
}

/**
 * Counts how many calls ended at each rule or action, most first; walks with nothing to fix don't count.
 *
 * @param {Array<{decisionPathString: string}>} callRowList the calls
 * @returns {Array<{leafIdString: string, callInteger: number}>} every leaf reached
 */
export function getLeafCountList(callRowList) {
  const callCountByLeafDict = {};
  callRowList.forEach(({ decisionPathString }) => new Set(getWalkList(decisionPathString).filter(({ isPass }) => !isPass).map(({ leafIdString }) => leafIdString))
    .forEach((leafIdString) => { callCountByLeafDict[leafIdString] = (callCountByLeafDict[leafIdString] ?? 0) + 1; }));
  return Object.entries(callCountByLeafDict).map(([leafIdString, callInteger]) => ({ leafIdString, callInteger })).sort((firstLeafCountDict, secondLeafCountDict) => secondLeafCountDict.callInteger - firstLeafCountDict.callInteger);
}

/**
 * Counts how many walks took each answer of a tree.
 *
 * @param {Array<{decisionPathString: string}>} callRowList the calls
 * @param {string} treeIdString the tree, e.g. "naming_tree"
 * @returns {Object<string, number>} the walks by "decision=answer"
 */
export function getAnswerCountDict(callRowList, treeIdString) {
  const walkCountByAnswerDict = {};
  callRowList.flatMap(({ decisionPathString }) => getWalkList(decisionPathString)).filter((walkDict) => walkDict.treeIdString === treeIdString)
    .forEach(({ stepList }) => stepList.forEach(({ decisionIdString, answerKeyString }) => {
      const answerString = `${decisionIdString}=${answerKeyString}`;
      walkCountByAnswerDict[answerString] = (walkCountByAnswerDict[answerString] ?? 0) + 1;
    }));
  return walkCountByAnswerDict;
}
