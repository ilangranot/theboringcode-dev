// The decision graph on /decisions, drawn like /graph: the same library, physics and colors. A line is as thick as it was often taken; the picked path is amber.
import { DataSet, Network } from "/vendor/vis-network.min.mjs";

const COLOR_DICT = { node: "#5aa8f2", quiet: "#59616b", picked: "#f5c242", text: "#e0e0e0", canvas: "#1e1e1e" };
const MIN_TAKEN_WIDTH_NUMBER = 2;
const MAX_TAKEN_WIDTH_NUMBER = 26;
const NODE_SIZE_DICT = { tree: 22, decision: 13, leaf: 10 };
const ZOOM_STEP_NUMBER = 1.4;
const NETWORK_OPTION_DICT = {
  layout: { randomSeed: 11, improvedLayout: false },
  physics: { stabilization: { iterations: 400 }, barnesHut: { gravitationalConstant: -4200, centralGravity: 0.35, springLength: 90, springConstant: 0.04, damping: 0.3 } },
  interaction: { hover: true, zoomView: false, selectable: false },
  nodes: { shape: "dot", borderWidth: 1, widthConstraint: { maximum: 300 }, font: { color: COLOR_DICT.text, strokeWidth: 6, strokeColor: COLOR_DICT.canvas } },
  edges: { arrows: { to: { enabled: true, scaleFactor: 0.3 } }, smooth: { type: "dynamic" }, hoverWidth: 0 },
};

/** Draws the decision graph and shows on it how often each step was taken, and which path is picked. */
export class DecisionGraph {
  #network;
  #nodeDataSet;
  #edgeDataSet;
  #stepCountDict = {};
  #pickedNodeIdList = [];

  /**
   * Draws the graph.
   *
   * @param {HTMLElement} containerElement where to draw; it needs a height
   * @param {{treeDictList: object[], nodeDictList: object[]}} graphDict the trees and nodes, as /api/decisions returns them
   * @param {(textString: string|null, pointDict: {x: number, y: number}|null) => void} showTooltip shows a text at a point of the container, or hides it with null
   */
  constructor(containerElement, { treeDictList, nodeDictList }, showTooltip) {
    this.#nodeDataSet = new DataSet([...treeDictList.map(getTreeNode), ...nodeDictList.map(getDecisionOrLeafNode)]);
    this.#edgeDataSet = new DataSet([...treeDictList.map(getTreeEdge), ...nodeDictList.flatMap(getAnswerEdgeList)]);
    this.#network = new Network(containerElement, { nodes: this.#nodeDataSet, edges: this.#edgeDataSet }, NETWORK_OPTION_DICT);
    this.#network.once("stabilizationIterationsDone", () => {
      this.#network.setOptions({ physics: false });
      this.showWhole();
    });
    this.#addTooltips(showTooltip);
  }

  /**
   * Makes each line as thick as it was often taken, and colors the picked walks.
   *
   * @param {Object<string, number>} stepCountDict how many walks took each step, from getStepCountDict
   * @param {Array<{stepKeyList: string[], isPass: boolean}>} pickedWalkList the picked walks; one with nothing to fix is colored more quietly
   */
  setWalks(stepCountDict, pickedWalkList) {
    this.#stepCountDict = stepCountDict;
    const maxCountInteger = Math.max(...Object.values(stepCountDict), 1);
    const foundKeySet = new Set(pickedWalkList.filter(({ isPass }) => !isPass).flatMap(({ stepKeyList }) => stepKeyList));
    const passKeySet = new Set(pickedWalkList.filter(({ isPass }) => isPass).flatMap(({ stepKeyList }) => stepKeyList));
    this.#edgeDataSet.update(this.#edgeDataSet.get().map(({ id }) => ({ id, width: getWidthNumber(stepCountDict[id], maxCountInteger),
      color: getEdgeColorDict({ isTaken: Boolean(stepCountDict[id]), isFound: foundKeySet.has(id), isPass: passKeySet.has(id), isAnyPicked: pickedWalkList.length > 0 }) })));
    this.#setNodeStyles(foundKeySet, passKeySet);
  }

  /** Moves the view to the whole graph. */
  showWhole() {
    this.#network.fit({ animation: true });
  }

  /** Moves the view to the picked path, or to the whole graph when nothing is picked. */
  showPicked() {
    this.#network.fit({ nodes: this.#pickedNodeIdList.length ? this.#pickedNodeIdList : undefined, maxZoomLevel: 0.75, animation: true });
  }

  /**
   * Zooms in or out by one step.
   *
   * @param {boolean} isIn true to zoom in
   */
  setZoom(isIn) {
    this.#network.moveTo({ scale: this.#network.getScale() * (isIn ? ZOOM_STEP_NUMBER : 1 / ZOOM_STEP_NUMBER), animation: { duration: 200 } });
  }

  #setNodeStyles(foundKeySet, passKeySet) {
    const getNodeIdSet = (keySet) => new Set(this.#edgeDataSet.get().filter(({ id }) => keySet.has(id)).flatMap(({ from, to }) => [from, to]));
    const [foundIdSet, passIdSet, takenIdSet] = [foundKeySet, passKeySet, new Set(Object.keys(this.#stepCountDict))].map(getNodeIdSet);
    this.#pickedNodeIdList = [...(foundIdSet.size ? foundIdSet : passIdSet)];
    this.#nodeDataSet.update(this.#nodeDataSet.get().map(({ id, kindString, fullLabelString }) => {
      const isFound = foundIdSet.has(id);
      const isLabelled = isFound || kindString === "tree";
      return { id, label: isLabelled ? fullLabelString : undefined, color: isFound || passIdSet.has(id) ? COLOR_DICT.picked : takenIdSet.has(id) ? COLOR_DICT.node : COLOR_DICT.quiet,
        font: { size: kindString === "tree" ? 32 : 26 } };
    }));
  }

  #addTooltips(showTooltip) {
    const getCountString = (countInteger = 0) => `taken ${countInteger} ${countInteger === 1 ? "time" : "times"}`;
    this.#network.on("hoverNode", ({ node, pointer }) => showTooltip(this.#nodeDataSet.get(node).fullLabelString, pointer.DOM));
    this.#network.on("hoverEdge", ({ edge, pointer }) => showTooltip(`${this.#edgeDataSet.get(edge).answerLabelString}\n${getCountString(this.#stepCountDict[edge])}`, pointer.DOM));
    ["blurNode", "blurEdge", "dragStart"].forEach((eventString) => this.#network.on(eventString, () => showTooltip(null, null)));
  }
}

function getTreeNode({ idString, labelString }) {
  return { id: idString, kindString: "tree", fullLabelString: labelString, size: NODE_SIZE_DICT.tree };
}

function getDecisionOrLeafNode({ idString, questionString, labelString }) {
  const kindString = questionString ? "decision" : "leaf";
  return { id: idString, kindString, fullLabelString: questionString ?? labelString, size: NODE_SIZE_DICT[kindString] };
}

function getTreeEdge({ idString, labelString, startIdString }) {
  return { id: idString, from: idString, to: startIdString, answerLabelString: labelString };
}

function getAnswerEdgeList({ idString, answerDictList = [] }) {
  return answerDictList.map(({ keyString, labelString, nextIdString }) => ({ id: `${idString}=${keyString}`, from: idString, to: nextIdString, answerLabelString: labelString }));
}

function getWidthNumber(countInteger, maxCountInteger) {
  if (!countInteger) return 1.5;
  return MIN_TAKEN_WIDTH_NUMBER + (MAX_TAKEN_WIDTH_NUMBER - MIN_TAKEN_WIDTH_NUMBER) * Math.sqrt(countInteger / maxCountInteger);
}

function getEdgeColorDict({ isTaken, isFound, isPass, isAnyPicked }) {
  if (isFound) return { color: COLOR_DICT.picked, opacity: 1 };
  if (isPass) return { color: COLOR_DICT.picked, opacity: 0.35 };
  if (isTaken) return { color: COLOR_DICT.node, opacity: isAnyPicked ? 0.35 : 0.7 };
  return { color: COLOR_DICT.quiet, opacity: 1 };
}
