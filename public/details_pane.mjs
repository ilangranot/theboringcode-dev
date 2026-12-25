// The pane that opens over /decisions with everything known about a visitor, a session or a prompt. Each links to the ones inside it and around it.
import { getAnswerStepElement } from "./answer_step.mjs";
import * as labels from "./decision_labels.mjs";
import { getCallTotalDict } from "./decision_stats.mjs";
import { getButtonElement, getElement, getParentElement } from "./page_element.mjs";
import { getVisitorKindDict } from "./visitor_kind.mjs";

const SESSION_EDGE_MILLISECOND_INTEGER = 30 * 60000;
const MAX_STEP_CALL_INTEGER = 50;

/** The details pane, over a <dialog>. */
export class DetailsPane {
  /**
   * @param {HTMLDialogElement} dialogElement the dialog; its [data-pane=title] and [data-pane=body] get the content
   * @param {{onShowInGraph: (callRow: object) => void}} handlerDict what "Show in the graph" does with the prompt shown, after the pane has closed
   */
  constructor(dialogElement, { onShowInGraph }) {
    this.dialogElement = dialogElement;
    this.onShowInGraph = onShowInGraph;
    dialogElement.addEventListener("click", ({ target: clickedElement }) => { if (clickedElement === dialogElement || clickedElement.closest("[data-pane=close]")) dialogElement.close(); });
  }

  /**
   * Sets what the pane's words and links come from; call it when the dashboard loads other calls.
   *
   * @param {{decisionPath: object, visitorList: object[], isEveryone: boolean}} contextDict the graph's paths, the visitors shown, and whether they are everyone's
   * @returns {void}
   */
  setContext(contextDict) {
    this.contextDict = contextDict;
  }

  /**
   * Opens a visitor: who, where, how they found us, activity, results, account and sessions.
   *
   * @param {{visitorKeyString: string, callRowList: object[], sessionList: object[]}} visitorDict the visitor
   * @returns {Promise<void>}
   */
  async showVisitor(visitorDict) {
    const { visitorKeyString, callRowList, sessionList } = visitorDict;
    const { labelString, reasonString } = getVisitorKindDict(callRowList[0]);
    const detailsElement = getLoadingElement();
    this.#show(labels.getVisitorLabelString(visitorKeyString, this.contextDict.isEveryone), [
      getElement("p", "", `${labelString}. ${reasonString}`), detailsElement,
      getSectionElement("Sessions", sessionList.map((sessionDict) => this.#getSessionLinkElement(sessionDict))),
    ]);
    detailsElement.replaceChildren(...await getVisitorSectionList(visitorKeyString));
  }

  /**
   * Opens a session: what it was about, its numbers, its prompts and everything else done in it.
   *
   * @param {{visitorKeyString: string, clientNameString: string, callRowList: object[]}} sessionDict the session
   * @returns {Promise<void>}
   */
  async showSession(sessionDict) {
    const { visitorKeyString, callRowList } = sessionDict;
    const totalDict = getCallTotalDict(callRowList);
    const activityElement = getLoadingElement();
    const { cityString, countryString, organizationString } = callRowList[0];
    this.#show("Session", [this.#getVisitorLinkElement(visitorKeyString),
      getFactSectionElement("What it was about", [["In short", labels.getSessionPurposeString(callRowList)], ["First prompt", labels.getPromptLabelString(callRowList.at(-1))]]),
      getFactSectionElement("Numbers", [["Started", labels.getTimeString(totalDict.startString)], ["Lasted", labels.getDurationString(totalDict.spanMillisecondInteger)], ["TBC worked for", labels.getDurationString(totalDict.workMillisecondInteger)],
        ["Prompts", String(callRowList.length)], ["AI tokens", labels.getTokenString(totalDict)], ["What became of them", getKindCountString(callRowList)]]),
      getFactSectionElement("From", [["App", getClientString(callRowList[0])], ["Place", [cityString, countryString].filter(Boolean).join(", ")], ["Network", organizationString]]),
      getSectionElement("Prompts", callRowList.map((callRow) => this.#getCallLinkElement(callRow))),
      getSectionElement("Everything they did around it", [activityElement]),
    ]);
    const periodDict = { from: new Date(Date.parse(totalDict.startString) - SESSION_EDGE_MILLISECOND_INTEGER).toISOString(), to: new Date(Date.parse(totalDict.endString) + SESSION_EDGE_MILLISECOND_INTEGER).toISOString() };
    activityElement.replaceChildren(...getActivityNodeList(await getVisitorResultDict(visitorKeyString, periodDict)));
  }

  /**
   * Opens a prompt: what was asked, the path step by step, the outcome, TBC's answer and its numbers.
   *
   * @param {object} callRow the call, from /api/decisions
   * @returns {void}
   */
  showCall(callRow) {
    this.#show(getCallTitleString(callRow), this.#getCallSectionList(callRow));
  }

  /**
   * Opens a step of the graph: how often it was taken, everything about the newest prompt that took it, and the other prompts.
   *
   * @param {{titleString: string, visitList: Array<{callRow: object}>}} stepDict the step's name, and the calls through it, newest first
   * @returns {void}
   */
  showStep({ titleString, visitList }) {
    const [callRow, ...otherCallRowList] = visitList.map((visitDict) => visitDict.callRow);
    const visitorKeySet = new Set(visitList.map((visitDict) => visitDict.callRow.visitorKeyString));
    this.#show(getCallTitleString(callRow), [
      getFactSectionElement("This step of the graph", [["Step", titleString], ["Taken by", `${labels.getCountString(visitList.length, "prompt")} from ${labels.getCountString(visitorKeySet.size, "visitor")}`],
        ["First", labels.getTimeString(visitList.at(-1).callRow.createdAtString)], ["Newest", `${labels.getTimeString(callRow.createdAtString)}, shown below`]]),
      ...this.#getCallSectionList(callRow),
      ...(otherCallRowList.length ? [getSectionElement(otherCallRowList.length > MAX_STEP_CALL_INTEGER ? `The ${MAX_STEP_CALL_INTEGER} prompts before it that took this step` : "The other prompts that took this step",
        otherCallRowList.slice(0, MAX_STEP_CALL_INTEGER).map((otherCallRow) => this.#getCallLinkElement(otherCallRow)))] : []),
    ]);
  }

  #getCallSectionList(callRow) {
    const { decisionPath, visitorList } = this.contextDict;
    const sessionDict = visitorList.flatMap(({ sessionList }) => sessionList).find(({ callRowList }) => callRowList.includes(callRow));
    return [this.#getVisitorLinkElement(callRow.visitorKeyString),
      ...(sessionDict ? [getSectionElement("Its session", [this.#getSessionLinkElement(sessionDict)])] : []),
      getSectionElement("The path it took", [getParentElement("div", "path", [...decisionPath.getStepElementList(callRow), getAnswerStepElement(callRow)]), ...(callRow.decisionPathString ? [this.#getGraphButton(callRow)] : [])]),
      getFactSectionElement("Numbers", [["Took", labels.getDurationString(callRow.durationMillisecondInteger)], ["AI tokens", labels.getTokenString(callRow)], ["AI paid with", labels.getCallerLabelString(callRow.callerString)],
        ["Pull request", { 0: "no, a diff", 1: "yes" }[callRow.isPullRequestInteger]], ["Status", String(callRow.statusInteger)], ["Log entry", String(callRow.idInteger)]]),
      getFactSectionElement("Who sent it", [["Written by", labels.getSenderLabelString(callRow.toolString)], ["App", getClientString(callRow)], ["Calls itself", callRow.userAgentString],
        ["Place", [callRow.cityString, callRow.countryString].filter(Boolean).join(", ")], ["Network", callRow.organizationString], ["Our own test", callRow.isNotrackInteger ? "yes" : ""]]),
      getElement("p", "text-secondary", "The diff and files aren't kept with the prompt, but the answer can quote them."),
    ];
  }

  #show(titleString, childList) {
    const bodyElement = this.dialogElement.querySelector("[data-pane=body]");
    this.dialogElement.querySelector("[data-pane=title]").textContent = titleString;
    bodyElement.replaceChildren(...childList);
    if (!this.dialogElement.open) this.dialogElement.showModal();
    bodyElement.scrollTop = 0;
  }

  #getVisitorLinkElement(visitorKeyString) {
    const { visitorList, isEveryone } = this.contextDict;
    const visitorDict = visitorList.find((candidateDict) => candidateDict.visitorKeyString === visitorKeyString);
    return getButtonElement("btn btn-sm mb-3", [`‹ ${labels.getVisitorLabelString(visitorKeyString, isEveryone)}`], () => this.showVisitor(visitorDict));
  }

  #getSessionLinkElement(sessionDict) {
    const { callRowList } = sessionDict;
    return getLinkRowElement(labels.getSessionPurposeString(callRowList), `${labels.getTimeString(callRowList.at(-1).createdAtString)} · ${labels.getCountString(callRowList.length, "prompt")}`, () => this.showSession(sessionDict));
  }

  #getCallLinkElement(callRow) {
    return getLinkRowElement(labels.getPromptLabelString(callRow), labels.getCallDetailString(callRow), () => this.showCall(callRow));
  }

  #getGraphButton(callRow) {
    return getButtonElement("btn btn-sm mt-3", ["Show in the graph"], () => { this.dialogElement.close(); this.onShowInGraph(callRow); });
  }
}

function getCallTitleString({ toolString, createdAtString }) {
  return `${labels.getToolLabelString(toolString)}, ${labels.getTimeString(createdAtString)}`;
}

async function getVisitorSectionList(visitorKeyString) {
  const { errorString, totalDict, originDict, clientDict, languageString, refererString, toolRowList, pageRowList, accountDict } = await getVisitorResultDict(visitorKeyString);
  if (errorString) return [getElement("p", "text-secondary", errorString)];
  const getNameCountString = (nameRowList, getLabelString) => nameRowList.map(({ nameString, callInteger }) => `${getLabelString(nameString)} ×${callInteger}`).join(", ");
  return [
    getFactSectionElement("Who", [["Network", originDict.organizationString], ["App", clientDict && [clientDict.nameString, clientDict.versionString].filter(Boolean).join(" ")], ["Calls itself", originDict.userAgentString]]),
    getFactSectionElement("Where", [["Place", [originDict.cityString, originDict.regionString, originDict.countryString].filter(Boolean).join(", ")], ["Other places", totalDict.cityInteger > 1 && `seen in ${totalDict.cityInteger} cities`],
      ["Time zone", originDict.timezoneString], ["Language", languageString]]),
    getFactSectionElement("How they found us", [["Came from", refererString || "not said"]]),
    getFactSectionElement("Activity, all time", [["First seen", labels.getTimeString(totalDict.firstAtString)], ["Last seen", labels.getTimeString(totalDict.lastAtString)], ["Active on", labels.getCountString(totalDict.dayInteger, "day")],
      ["Requests", totalDict.requestInteger.toLocaleString("en")], ["Tools", getNameCountString(toolRowList, (nameString) => labels.getActivityLabelString({ toolString: nameString })) || "none"], ["Pages", getNameCountString(pageRowList, String) || "none"]]),
    getFactSectionElement("Results, all time", [["Reviews", totalDict.reviewInteger ? `${totalDict.reviewInteger}, ${totalDict.cleanReviewInteger} clean` : "none"], ["Without AI", totalDict.noAiInteger ? labels.getCountString(totalDict.noAiInteger, "call") : "none"],
      ["Errors", String(totalDict.errorInteger)], ["AI tokens", labels.getTokenString(totalDict)]]),
    ...(accountDict ? [getFactSectionElement("Account", [["Signed up", labels.getTimeString(accountDict.signUpString)], ["Signs in with", accountDict.isGoogleInteger ? "Google" : "a password"], ["AI key", accountDict.isOwnKeyInteger ? "their own" : "none, on the free trial"],
      ["GitHub", accountDict.isGithubInteger ? "connected" : "not connected"], ["Jira", accountDict.isJiraInteger ? "connected" : "not connected"]])] : []),
  ];
}

async function getVisitorResultDict(visitorKeyString, periodDict = {}) {
  if (visitorKeyString === "unknown") return { errorString: "These calls came without anything to tell callers apart, so there is nothing more to show." };
  try {
    return await (await fetch(`/api/decisions/visitor?${new URLSearchParams({ key: visitorKeyString, ...periodDict })}`)).json();
  } catch {
    return { errorString: "The details couldn't be loaded. Close this and try again." };
  }
}

function getActivityNodeList({ errorString, activityRowList }) {
  if (errorString) return [getElement("p", "text-secondary", errorString)];
  const activityDictList = [];
  [...activityRowList].reverse().forEach((activityRow) => {
    const labelString = `${labels.getActivityLabelString(activityRow)}${activityRow.statusInteger >= 400 ? ` (error ${activityRow.statusInteger})` : ""}`;
    if (activityDictList.at(-1)?.labelString === labelString) activityDictList.at(-1).countInteger += 1;
    else activityDictList.push({ labelString, countInteger: 1, timeString: labels.getTimeString(activityRow.createdAtString) });
  });
  return [getFactListElement(activityDictList.map(({ labelString, countInteger, timeString }) => [timeString, countInteger > 1 ? `${labelString} ×${countInteger}` : labelString]))];
}

function getKindCountString(callRowList) {
  return labels.getCallKindCountList(callRowList).map(({ labelString, callInteger }) => `${labelString}: ${callInteger}`).join("; ");
}

function getClientString({ clientNameString, clientVersionString, userAgentString }) {
  return [clientNameString, clientVersionString].filter(Boolean).join(" ") || userAgentString;
}

function getLinkRowElement(titleString, detailString, onClick) {
  return getButtonElement("pane-link", [getElement("span", "prompt-text", titleString), getElement("span", "text-secondary", detailString)], onClick);
}

function getFactSectionElement(titleString, factList) {
  return getSectionElement(titleString, [getFactListElement(factList.filter(([, valueString]) => valueString))]);
}

function getFactListElement(factList) {
  return getParentElement("dl", "facts", factList.flatMap(([labelString, valueString]) => [getElement("dt", "text-secondary", labelString), getElement("dd", "", valueString)]));
}

function getSectionElement(titleString, childList) {
  return getParentElement("section", "pane-section", [getElement("h3", "", titleString), ...childList]);
}

function getLoadingElement() {
  return getElement("div", "text-secondary", "Loading…");
}
