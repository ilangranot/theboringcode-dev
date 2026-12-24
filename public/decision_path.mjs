// Writes out the path a prompt took through the decision graph, so nobody has to search for it in the drawing.
import { getCallReasonString, getPromptLabelString, getReviewOutcomeString, getToolLabelString } from "./decision_labels.mjs";
import { getWalkList } from "./decision_stats.mjs";
import { getElement, getParentElement } from "./page_element.mjs";

/** The words of one decision graph, and the paths written with them. */
export class DecisionPath {
  /**
   * @param {{treeDictList: object[], nodeDictList: object[]}} graphDict the trees and nodes, from /api/decisions
   */
  constructor({ treeDictList, nodeDictList }) {
    this.treeLabelByIdDict = Object.fromEntries(treeDictList.map(({ idString, labelString }) => [idString, labelString]));
    this.nodeDictByIdDict = Object.fromEntries(nodeDictList.map((nodeDict) => [nodeDict.idString, nodeDict]));
  }

  /**
   * Names a step of the graph.
   *
   * @param {string} stepIdString "decision=answer", or the id of a tree, a decision or a leaf
   * @returns {string} a question with its answer, a question, or a label
   */
  getStepTitleString(stepIdString) {
    const [decisionIdString, answerKeyString] = stepIdString.split("=");
    if (answerKeyString) return `${this.#getQuestionString({ decisionIdString })} → ${this.#getAnswerLabelString({ decisionIdString, answerKeyString })}`;
    const { questionString, labelString } = this.#getNodeDict(stepIdString);
    return this.treeLabelByIdDict[stepIdString] ?? questionString ?? labelString;
  }

  /**
   * Writes a call's paths in one line each.
   *
   * @param {object} callRow the call, from /api/decisions
   * @returns {HTMLElement[]} a line per path that ended at a rule or an action, then the checks with nothing to fix; or why there is no path
   */
  getLineElementList(callRow) {
    const walkList = getWalkList(callRow.decisionPathString);
    if (!walkList.length) return [getElement("p", "text-secondary", getCallReasonString(callRow))];
    const passLabelList = walkList.filter(({ isPass }) => isPass).map(({ treeIdString }) => this.#getTreeLabelString(treeIdString));
    return [...walkList.filter(({ isPass }) => !isPass).map((walkDict) => this.#getLineElement(walkDict)),
      ...(passLabelList.length ? [getElement("p", "text-secondary", `Nothing to fix in: ${passLabelList.join(", ")}.`)] : [])];
  }

  /**
   * Writes a call as steps: what was asked, every question with its answer, where each path ended, and the outcome.
   *
   * @param {object} callRow the call, from /api/decisions
   * @returns {HTMLElement[]} the steps; paths with nothing to fix are folded
   */
  getStepElementList(callRow) {
    const walkList = getWalkList(callRow.decisionPathString);
    const passWalkList = walkList.filter(({ isPass }) => isPass);
    const outcomeString = getReviewOutcomeString(callRow);
    return [
      getStepElement(getToolLabelString(callRow.toolString), getPromptLabelString(callRow)),
      ...walkList.filter(({ isPass }) => !isPass).map((walkDict) => this.#getWalkElement(walkDict)),
      ...(passWalkList.length ? [this.#getPassElement(passWalkList)] : []),
      getStepElement("Result", [outcomeString && `Review: ${outcomeString}.`, getCallReasonString(callRow)].filter(Boolean).join(" ")),
    ];
  }

  #getPassElement(passWalkList) {
    return getParentElement("details", "path-pass", [getElement("summary", "", `Also checked, nothing to fix: ${passWalkList.map(({ treeIdString }) => this.#getTreeLabelString(treeIdString)).join(", ")}`),
      ...passWalkList.map((walkDict) => this.#getWalkElement(walkDict))]);
  }

  #getWalkElement({ treeIdString, stepList, leafIdString }) {
    return getParentElement("section", "path-walk", [getElement("h4", "", this.#getTreeLabelString(treeIdString)),
      ...stepList.map((stepDict) => getStepElement(this.#getQuestionString(stepDict), this.#getAnswerLabelString(stepDict), "→ ")),
      getParentElement("div", "path-step path-end", [this.#getLeafElement(leafIdString), getElement("div", "text-secondary", this.#getNodeDict(leafIdString).textString ?? "")])]);
  }

  #getLineElement({ treeIdString, stepList, leafIdString }) {
    const answerElementList = stepList.flatMap((stepDict) => [getArrowElement(), getElement("span", "", this.#getAnswerLabelString(stepDict))]);
    return getParentElement("div", "walk", [getElement("strong", "", this.#getTreeLabelString(treeIdString)), ...answerElementList, getArrowElement(), this.#getLeafElement(leafIdString),
      getElement("div", "text-secondary", this.#getNodeDict(leafIdString).textString ?? "")]);
  }

  #getLeafElement(leafIdString) {
    const { labelString, fileNameString } = this.#getNodeDict(leafIdString);
    return fileNameString ? Object.assign(getElement("a", "", labelString), { href: `/the_torah/${fileNameString}` }) : getElement("strong", "", labelString);
  }

  #getTreeLabelString(treeIdString) {
    return this.treeLabelByIdDict[treeIdString] ?? treeIdString;
  }

  #getQuestionString({ decisionIdString }) {
    return this.#getNodeDict(decisionIdString).questionString ?? decisionIdString;
  }

  #getAnswerLabelString({ decisionIdString, answerKeyString }) {
    return this.#getNodeDict(decisionIdString).answerDictList?.find(({ keyString }) => keyString === answerKeyString)?.labelString ?? answerKeyString;
  }

  #getNodeDict(nodeIdString) {
    return this.nodeDictByIdDict[nodeIdString] ?? { idString: nodeIdString, labelString: nodeIdString };
  }
}

function getStepElement(titleString, textString, prefixString = "") {
  return getParentElement("div", "path-step", [getElement("div", "text-secondary", titleString), getElement("div", "path-text", `${prefixString}${textString}`)]);
}

function getArrowElement() {
  return getElement("span", "arrow", "→");
}
