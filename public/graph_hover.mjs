// Hovering the decision graph on /decisions: the path of the newest prompt that took the step stands out, and a bubble sums the prompt up. A click opens everything about it.
import { getCountString, getPromptLabelString, getReviewOutcomeString, getSenderLabelString, getTimeString, getVisitorLabelString } from "./decision_labels.mjs";
import { getStepKeyList, getStepVisitList } from "./decision_stats.mjs";
import { getElement, getParentElement } from "./page_element.mjs";

const POINTER_GAP_INTEGER = 10;
const EDGE_GAP_INTEGER = 8;
// Long enough to move from the graph into the bubble without losing it.
const LEAVE_MILLISECOND_INTEGER = 300;

/** The bubble over the graph, and the path that stands out with it. */
export class GraphHover {
  #bubbleElement;
  #graphElement;
  #onOpen;
  #contextDict;
  #timer;
  #openHoverDict = null;

  /**
   * @param {HTMLElement} bubbleElement the bubble
   * @param {HTMLElement} graphElement the graph's container
   * @param {(hoverDict: {titleString: string, visitList: object[]}) => void} onOpen opens everything about the step and its newest prompt
   */
  constructor(bubbleElement, graphElement, onOpen) {
    this.#bubbleElement = bubbleElement;
    this.#graphElement = graphElement;
    this.#onOpen = onOpen;
    bubbleElement.addEventListener("mouseenter", () => clearTimeout(this.#timer));
    bubbleElement.addEventListener("mouseleave", () => this.#runLater(() => this.hide()));
    bubbleElement.addEventListener("click", () => this.#open(this.#openHoverDict));
    graphElement.addEventListener("mouseleave", () => this.#runLater(() => this.hide()));
  }

  /**
   * Sets what the bubble's words come from; call it when the dashboard loads other calls.
   *
   * @param {{decisionGraph: object, decisionPath: object, callRowList: object[], isEveryone: boolean}} contextDict the graph, its words, the calls (newest first), and whether they are everyone's
   * @returns {void}
   */
  setContext(contextDict) {
    this.#contextDict = contextDict;
  }

  /**
   * Shows a step's path and bubble; when another bubble is open, only once the pointer rests here, so it can cross other lines on its way into the bubble.
   *
   * @param {string} stepIdString a line's or a dot's id in the graph
   * @param {{x: number, y: number}} pointDict where, in the graph's container
   * @returns {void}
   */
  show(stepIdString, pointDict) {
    this.#runLater(() => {
      this.#openHoverDict = this.#getHoverDict(stepIdString);
      const { visitList } = this.#openHoverDict;
      if (visitList.length) this.#contextDict.decisionGraph.highlightWalk(getStepKeyList(visitList[0].walkDict));
      else this.#contextDict.decisionGraph.clearHighlight();
      this.#showBubble(pointDict);
    }, this.#openHoverDict ? LEAVE_MILLISECOND_INTEGER : 0);
  }

  /** Hides the bubble and shows every path again, soon after the pointer left the step. */
  leave() {
    this.#runLater(() => this.hide());
  }

  /** Hides the bubble and shows every path again, at once. */
  hide() {
    clearTimeout(this.#timer);
    if (!this.#openHoverDict) return;
    this.#openHoverDict = null;
    this.#bubbleElement.hidden = true;
    this.#contextDict.decisionGraph.clearHighlight();
  }

  /**
   * Opens everything about a step and its newest prompt.
   *
   * @param {string} stepIdString a line's or a dot's id in the graph
   * @returns {void}
   */
  openStep(stepIdString) {
    this.#open(this.#getHoverDict(stepIdString));
  }

  #open(hoverDict) {
    if (!hoverDict?.visitList.length) return;
    this.hide();
    this.#onOpen(hoverDict);
  }

  #getHoverDict(stepIdString) {
    const { decisionPath, callRowList } = this.#contextDict;
    return { titleString: decisionPath.getStepTitleString(stepIdString), visitList: getStepVisitList(callRowList, stepIdString) };
  }

  #runLater(runDelayedCallback, millisecondInteger = LEAVE_MILLISECOND_INTEGER) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(runDelayedCallback, millisecondInteger);
  }

  #showBubble({ x: pointerXNumber, y: pointerYNumber }) {
    const { titleString, visitList } = this.#openHoverDict;
    this.#bubbleElement.replaceChildren(getElement("strong", "", titleString), ...(visitList.length ? this.#getVisitElementList(visitList) : [getElement("span", "text-secondary", "No prompt in this view came through here.")]));
    this.#bubbleElement.disabled = !visitList.length;
    this.#bubbleElement.hidden = false;
    const { left: graphLeftNumber, top: graphTopNumber } = this.#graphElement.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = this.#bubbleElement;
    this.#bubbleElement.style.left = `${getFittingInteger(graphLeftNumber + pointerXNumber, offsetWidth, window.innerWidth)}px`;
    this.#bubbleElement.style.top = `${getFittingInteger(graphTopNumber + pointerYNumber, offsetHeight, window.innerHeight)}px`;
  }

  #getVisitElementList(visitList) {
    const { decisionPath, isEveryone } = this.#contextDict;
    const [{ callRow, walkDict }] = visitList;
    const resultString = [getReviewOutcomeString(callRow), `this path led to “${decisionPath.getStepTitleString(walkDict.leafIdString)}”`].filter(Boolean).join("; ");
    return [
      getElement("span", "text-secondary", `${getCountString(visitList.length, "prompt")} came through here. The newest:`),
      getParentElement("span", "bubble-line", [getElement("span", "badge bg-blue-lt", getSenderLabelString(callRow.toolString)), ` ${getVisitorLabelString(callRow.visitorKeyString, isEveryone)} · ${getTimeString(callRow.createdAtString)}`]),
      getElement("span", "prompt-text", getPromptLabelString(callRow)),
      getParentElement("span", "bubble-line", [getElement("span", "badge bg-yellow-lt", "TBC"), ` ${resultString}`]),
      getElement("span", "bubble-more", "Click for everything about it"),
    ];
  }
}

// Beside the pointer; on its other side when there is no room.
function getFittingInteger(pointInteger, sizeInteger, windowInteger) {
  if (pointInteger + POINTER_GAP_INTEGER + sizeInteger + EDGE_GAP_INTEGER <= windowInteger) return pointInteger + POINTER_GAP_INTEGER;
  return Math.max(pointInteger - POINTER_GAP_INTEGER - sizeInteger, EDGE_GAP_INTEGER);
}
