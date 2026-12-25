// The decision graph on /decisions, drawn like /graph: the same library, physics and colors. A line is as thick as it was often taken; the picked path is amber.
import { DataSet, Network } from "/vendor/vis-network.min.mjs";

const COLOR_DICT = { node: "#5aa8f2", quiet: "#59616b", picked: "#f5c242", text: "#e0e0e0", canvas: "#1e1e1e" };
const MIN_TAKEN_WIDTH_NUMBER = 2;
const MAX_TAKEN_WIDTH_NUMBER = 26;
const NODE_SIZE_DICT = { tree: 22, decision: 13, leaf: 10 };
const ZOOM_STEP_NUMBER = 1.4;
const DIM_OPACITY_NUMBER = 0.08;
const MIN_HIGHLIGHT_WIDTH_NUMBER = 8;
const NETWORK_OPTION_DICT = {
  layout: { randomSeed: 11, improvedLayout: false },
  physics: { stabilization: { iterations: 400 }, barnesHut: { gravitationalConstant: -4200, centralGravity: 0.35, springLength: 90, springConstant: 0.04, damping: 0.3 } },
  interaction: { hover: true, zoomView: false, selectable: false },
  nodes: { shape: "dot", borderWidth: 1, widthConstraint: { maximum: 300 }, font: { color: COLOR_DICT.text, strokeWidth: 6, strokeColor: COLOR_DICT.canvas } },
  edges: { arrows: { to: { enabled: true, scaleFactor: 0.3 } }, smooth: { type: "dynamic" }, hoverWidth: 0 },
};

/** Draws the decision graph and shows on it how often each step was taken, which path is picked, and which one is pointed at. */
export class DecisionGraph {
  #network;
  #nodeDataSet;
  #edgeDataSet;
  #stepCountDict = {};
  #pickedNodeIdList = [];
  #pickedWalkList = [];
  #highlightKeySet = null;

  /**
   * Draws the graph.
   *
   * @param {HTMLElement} containerElement where to draw; it needs a height
   * @param {{treeDictList: object[], nodeDictList: object[]}} graphDict the trees and nodes, as /api/decisions returns them
   * @param {object} handlerDict what the pointer does, by name:
   * @param {(stepIdString: string, pointDict: {x: number, y: number}) => void} handlerDict.onHover gets the line or dot under the pointer, and the point in the container
   * @param {() => void} handlerDict.onLeave the pointer left it, or drags the graph
   * @param {(stepIdString: string) => void} handlerDict.onClick gets the clicked line or dot
   */
  constructor(containerElement, { treeDictList, nodeDictList }, handlerDict) {
    this.#nodeDataSet = new DataSet([...treeDictList.map(getTreeNode), ...nodeDictList.map(getDecisionOrLeafNode)]);
    this.#edgeDataSet = new DataSet([...treeDictList.map(getTreeEdge), ...nodeDictList.flatMap(getAnswerEdgeList)]);
    this.#network = new Network(containerElement, { nodes: this.#nodeDataSet, edges: this.#edgeDataSet }, NETWORK_OPTION_DICT);
    this.#network.once("stabilizationIterationsDone", () => {
      this.#network.setOptions({ physics: false });
      this.showWhole();
    });
    this.#addPointerEvents(handlerDict);
  }

  /**
   * Makes each line as thick as it was often taken, and colors the picked walks.
   *
   * @param {Object<string, number>} stepCountDict how many walks took each step, from getStepCountDict
   * @param {Array<{stepKeyList: string[], isPass: boolean}>} pickedWalkList the picked walks; one with nothing to fix is colored more quietly
   */
  setWalks(stepCountDict, pickedWalkList) {
    this.#stepCountDict = stepCountDict;
    this.#pickedWalkList = pickedWalkList;
    this.#highlightKeySet = null;
    this.#draw();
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

  /**
   * Makes one walk stand out and dims everything else, until clearHighlight.
   *
   * @param {string[]} stepKeyList the walk's steps, from getStepKeyList
   * @returns {void}
   */
  highlightWalk(stepKeyList) {
    this.#highlightKeySet = new Set(stepKeyList);
    this.#draw();
  }

  /** Shows every path again, as setWalks left them. */
  clearHighlight() {
    if (!this.#highlightKeySet) return;
    this.#highlightKeySet = null;
    this.#draw();
  }

  #draw() {
    const getKeySet = (walkList) => new Set(walkList.flatMap(({ stepKeyList }) => stepKeyList));
    const foundKeySet = getKeySet(this.#pickedWalkList.filter(({ isPass }) => !isPass));
    const passKeySet = getKeySet(this.#pickedWalkList.filter(({ isPass }) => isPass));
    const maxCountInteger = Math.max(...Object.values(this.#stepCountDict), 1);
    this.#edgeDataSet.update(this.#edgeDataSet.get().map(({ id: edgeIdString }) => {
      const countInteger = this.#stepCountDict[edgeIdString];
      const styleDict = { width: getWidthNumber(countInteger, maxCountInteger), color: getEdgeColorDict({ isTaken: Boolean(countInteger), isFound: foundKeySet.has(edgeIdString), isPass: passKeySet.has(edgeIdString), isAnyPicked: this.#pickedWalkList.length > 0 }) };
      return { id: edgeIdString, ...styleDict, ...this.#getHighlightedEdgeStyleDict(edgeIdString, styleDict) };
    }));
    this.#setNodeStyles(foundKeySet, passKeySet);
  }

  #getHighlightedEdgeStyleDict(edgeIdString, { width: edgeWidthNumber, color: edgeColorDict }) {
    if (!this.#highlightKeySet) return {};
    if (this.#highlightKeySet.has(edgeIdString)) return { width: Math.max(edgeWidthNumber, MIN_HIGHLIGHT_WIDTH_NUMBER), color: { ...getSteadyColorDict(COLOR_DICT.picked), opacity: 1 } };
    return { color: { ...edgeColorDict, opacity: DIM_OPACITY_NUMBER } };
  }

  #getNodeIdSet(keySet) {
    return new Set(this.#edgeDataSet.get().filter(({ id: edgeIdString }) => keySet.has(edgeIdString)).flatMap(({ from: fromNodeIdString, to: toNodeIdString }) => [fromNodeIdString, toNodeIdString]));
  }

  #setNodeStyles(foundKeySet, passKeySet) {
    const [foundIdSet, passIdSet, takenIdSet] = [foundKeySet, passKeySet, new Set(Object.keys(this.#stepCountDict))].map((keySet) => this.#getNodeIdSet(keySet));
    const highlightIdSet = this.#highlightKeySet && this.#getNodeIdSet(this.#highlightKeySet);
    this.#pickedNodeIdList = [...(foundIdSet.size ? foundIdSet : passIdSet)];
    this.#nodeDataSet.update(this.#nodeDataSet.get().map(({ id: nodeIdString, kindString, fullLabelString }) => {
      const isDim = Boolean(highlightIdSet) && !highlightIdSet.has(nodeIdString);
      const isLabelled = highlightIdSet ? !isDim : foundIdSet.has(nodeIdString) || kindString === "tree";
      const isPicked = highlightIdSet ? !isDim : foundIdSet.has(nodeIdString) || passIdSet.has(nodeIdString);
      return { id: nodeIdString, label: isLabelled ? fullLabelString : undefined, opacity: isDim ? DIM_OPACITY_NUMBER : 1, color: isPicked ? COLOR_DICT.picked : takenIdSet.has(nodeIdString) ? COLOR_DICT.node : COLOR_DICT.quiet,
        font: { size: kindString === "tree" ? 32 : 26 } };
    }));
  }

  #addPointerEvents({ onHover, onLeave, onClick }) {
    this.#network.on("hoverNode", ({ node: hoveredNodeIdString, pointer: pointerDict }) => onHover(hoveredNodeIdString, pointerDict.DOM));
    this.#network.on("hoverEdge", ({ edge: hoveredEdgeIdString, pointer: pointerDict }) => onHover(hoveredEdgeIdString, pointerDict.DOM));
    ["blurNode", "blurEdge", "dragStart"].forEach((eventString) => this.#network.on(eventString, onLeave));
    this.#network.on("click", ({ pointer: pointerDict }) => {
      const stepIdString = this.#network.getNodeAt(pointerDict.DOM) ?? this.#network.getEdgeAt(pointerDict.DOM);
      if (stepIdString) onClick(stepIdString);
    });
  }
}

function getTreeNode({ idString, labelString }) {
  return { id: idString, kindString: "tree", fullLabelString: labelString, size: NODE_SIZE_DICT.tree };
}

function getDecisionOrLeafNode({ idString, questionString, labelString }) {
  const kindString = questionString ? "decision" : "leaf";
  return { id: idString, kindString, fullLabelString: questionString ?? labelString, size: NODE_SIZE_DICT[kindString] };
}

function getTreeEdge({ idString, startIdString }) {
  return { id: idString, from: idString, to: startIdString };
}

function getAnswerEdgeList({ idString, answerDictList = [] }) {
  return answerDictList.map(({ keyString, nextIdString }) => ({ id: `${idString}=${keyString}`, from: idString, to: nextIdString }));
}

function getWidthNumber(countInteger, maxCountInteger) {
  if (!countInteger) return 1.5;
  return MIN_TAKEN_WIDTH_NUMBER + (MAX_TAKEN_WIDTH_NUMBER - MIN_TAKEN_WIDTH_NUMBER) * Math.sqrt(countInteger / maxCountInteger);
}

function getEdgeColorDict({ isTaken, isFound, isPass, isAnyPicked }) {
  if (isFound) return { ...getSteadyColorDict(COLOR_DICT.picked), opacity: 1 };
  if (isPass) return { ...getSteadyColorDict(COLOR_DICT.picked), opacity: 0.35 };
  if (isTaken) return { ...getSteadyColorDict(COLOR_DICT.node), opacity: isAnyPicked ? 0.35 : 0.7 };
  return { ...getSteadyColorDict(COLOR_DICT.quiet), opacity: 1 };
}

// The library colors a line under the pointer by itself; here it keeps its color.
function getSteadyColorDict(colorString) {
  return { color: colorString, hover: colorString };
}
