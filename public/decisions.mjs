// The /decisions dashboard: the prompts TBC got, by session, and the path each one took on the decision graph (public/decision_graph.mjs).
import { DecisionGraph } from "./decision_graph.mjs";
import { getSessionList, getStepCountDict, getStepKeyList, getWalkList } from "./decision_stats.mjs";

const TOOL_LABEL_DICT = { review_code_changes: "Review", talk_to_theboringcode: "Question", chat: "Chat", review_hook: "Review (hook or CI)" };
const filterForm = document.getElementById("filters");
let resultDict;
let decisionGraph;
let pickedCallRowList = [];

filterForm.addEventListener("change", showDashboard);
document.getElementById("show-whole").addEventListener("click", () => decisionGraph.showWhole());
document.getElementById("show-picked").addEventListener("click", () => decisionGraph.showPicked());
document.getElementById("zoom-in").addEventListener("click", () => decisionGraph.setZoom(true));
document.getElementById("zoom-out").addEventListener("click", () => decisionGraph.setZoom(false));
showDashboard();

async function showDashboard() {
  const isEveryone = filterForm.scope.value === "everyone";
  document.getElementById("tests-filter").hidden = !isEveryone;
  const response = await fetch(`/api/decisions?days=${filterForm.days.value}&scope=${filterForm.scope.value}${filterForm.tests.checked ? "&tests=1" : ""}`);
  if (!response.ok) return showNotice(response.status === 401 ? getSignInNodeList() : [(await response.json()).errorString]);
  resultDict = await response.json();
  filterForm.hidden = false;
  filterForm.scope.hidden = !resultDict.isOwner;
  if (!resultDict.callRowList.length) return showNotice(["No prompts here yet. Send a change to review_code_changes, or ask TBC something, and it shows up here."]);
  document.getElementById("notice").hidden = true;
  document.getElementById("dashboard").hidden = false;
  showNumbers();
  showGaps();
  decisionGraph ??= new DecisionGraph(document.getElementById("graph"), resultDict, showGraphTooltip);
  showSessions();
  showPickedCalls([resultDict.callRowList[0]]);
}

function showNotice(nodeList) {
  document.getElementById("dashboard").hidden = true;
  document.getElementById("notice").hidden = false;
  document.getElementById("notice-text").replaceChildren(...nodeList);
}

function getSignInNodeList() {
  return [getElement("p", "", "Sign in to see what TBC decided on your prompts."), Object.assign(getElement("a", "btn btn-primary", "Sign in"), { href: "/account" })];
}

function showNumbers() {
  const { callRowList, maxCallInteger, gapRowList } = resultDict;
  const reviewRowList = callRowList.filter(({ isCleanInteger }) => isCleanInteger !== null);
  const coveredInteger = callRowList.filter(({ coverageString }) => coverageString !== "gap").length;
  const cleanInteger = reviewRowList.filter(({ isCleanInteger }) => isCleanInteger).length;
  setText("call-count", callRowList.length.toLocaleString());
  setText("call-detail", callRowList.length === maxCallInteger ? `the newest ${maxCallInteger} only` : `in ${filterForm.days.value} days`);
  setText("covered-share", getShareString(coveredInteger, callRowList.length));
  setText("covered-detail", `${coveredInteger} of ${callRowList.length} prompts`);
  setText("clean-share", getShareString(cleanInteger, reviewRowList.length));
  setText("clean-detail", `${cleanInteger} of ${reviewRowList.length} reviews`);
  setText("gap-count", String(gapRowList.length));
}

function showGaps() {
  const { gapRowList } = resultDict;
  document.getElementById("gap-rows").replaceChildren(...gapRowList.map(({ decisionString, toolString, callInteger, lastAtString }) => getRowElement([decisionString, TOOL_LABEL_DICT[toolString] ?? toolString, callInteger, getTimeString(lastAtString)])),
    ...(gapRowList.length ? [] : [getRowElement(["None: the graph had a rule for everything."])]));
}

function showSessions() {
  document.getElementById("session-list").replaceChildren(...getSessionList(resultDict.callRowList).map((sessionDict, indexInteger) => getSessionElement(sessionDict, indexInteger === 0)));
}

function getSessionElement({ visitorKeyString, clientNameString, callRowList }, isOpen) {
  const sessionElement = Object.assign(getElement("details", "session"), { open: isOpen });
  const summaryElement = getElement("summary");
  summaryElement.append(getElement("strong", "", [getVisitorLabelString(visitorKeyString), clientNameString].filter(Boolean).join(" · ")),
    getElement("div", "text-secondary", `${getTimeString(callRowList.at(-1).createdAtString)} · ${callRowList.length} ${callRowList.length === 1 ? "prompt" : "prompts"}`));
  sessionElement.append(summaryElement);
  if (callRowList.length > 1) sessionElement.append(getPromptButton("The whole session", `${callRowList.length} paths together`, callRowList));
  sessionElement.append(...callRowList.map((callRow) => getPromptButton(getPromptLabelString(callRow), getCallDetailString(callRow), [callRow])));
  return sessionElement;
}

function getPromptButton(promptString, detailString, callRowList) {
  const promptButton = getElement("button", "prompt");
  promptButton.dataset.callIds = getCallIdsString(callRowList);
  promptButton.append(getElement("span", "prompt-text", promptString), getElement("span", "text-secondary", detailString));
  promptButton.addEventListener("click", () => {
    showPickedCalls(callRowList);
    decisionGraph.showPicked();
  });
  return promptButton;
}

function showPickedCalls(callRowList) {
  pickedCallRowList = callRowList;
  document.querySelectorAll(".prompt").forEach((promptButton) => {
    const isPicked = promptButton.dataset.callIds === getCallIdsString(callRowList);
    promptButton.classList.toggle("active", isPicked);
    promptButton.setAttribute("aria-pressed", isPicked);
  });
  const walkList = getPickedWalkList();
  decisionGraph.setWalks(getStepCountDict(resultDict.callRowList), walkList.map((walkDict) => ({ stepKeyList: getStepKeyList(walkDict), isPass: walkDict.isPass })));
  document.getElementById("picked").replaceChildren(...callRowList.flatMap(getPickedNodeList));
}

function getPickedWalkList() {
  return pickedCallRowList.flatMap(({ decisionPathString }) => getWalkList(decisionPathString));
}

function getPickedNodeList(callRow) {
  const walkList = getWalkList(callRow.decisionPathString);
  const passTreeLabelList = walkList.filter(({ isPass }) => isPass).map(({ treeIdString }) => getTreeLabelString(treeIdString));
  return [getElement("div", "text-secondary mb-1", `${getTimeString(callRow.createdAtString)} · ${getCallDetailString(callRow)}`), getElement("p", "picked-prompt", getPromptLabelString(callRow)),
    ...walkList.filter(({ isPass }) => !isPass).map(getWalkElement),
    ...(passTreeLabelList.length ? [getElement("p", "text-secondary", `Nothing to fix in: ${passTreeLabelList.join(", ")}.`)] : []),
    ...(walkList.length ? [] : [getElement("p", "text-secondary", getNoPathString(callRow))])];
}

function getWalkElement({ treeIdString, stepList, leafIdString }) {
  const walkElement = getElement("div", "walk");
  const { labelString, textString = "", fileNameString } = getNodeDict(leafIdString);
  walkElement.append(getElement("strong", "", getTreeLabelString(treeIdString)), ...stepList.flatMap((stepDict) => [getElement("span", "arrow", "→"), getElement("span", "", getAnswerLabelString(stepDict))]),
    getElement("span", "arrow", "→"), fileNameString ? Object.assign(getElement("a", "", labelString), { href: `/the_torah/${fileNameString}` }) : getElement("strong", "", labelString), getElement("div", "text-secondary", textString));
  return walkElement;
}

function getNoPathString({ coverageString }) {
  return coverageString === "rules" ? "Only the rule checker looked at this one (no AI), and it found nothing to fix, so it took no path." : "No path through the graph held up, so TBC gave no judgment of its own.";
}

function getPromptLabelString({ promptString, createdAtString }) {
  if (promptString) return promptString;
  return new Date(createdAtString) < Date.now() - 30 * 86400000 ? "(prompt deleted after 30 days)" : "(prompt not kept)";
}

function getCallDetailString({ toolString, isCleanInteger, findingCountInteger, coverageString, durationMillisecondInteger }) {
  const outcomeString = isCleanInteger === null ? "" : isCleanInteger ? "clean" : findingCountInteger ? `${findingCountInteger} to fix` : "asked for more";
  return [TOOL_LABEL_DICT[toolString] ?? toolString, outcomeString, coverageString === "gap" && "something missing", `${(durationMillisecondInteger / 1000).toFixed(1)} s`].filter(Boolean).join(" · ");
}

function getVisitorLabelString(visitorKeyString) {
  const [kindString, idString] = visitorKeyString.split(":");
  if (kindString === "user") return filterForm.scope.value === "everyone" ? `Account ${idString}` : "You";
  return idString ? `Visitor ${idString.slice(0, 6)}` : "Unknown visitor";
}

function getAnswerLabelString({ decisionIdString, answerKeyString }) {
  return getNodeDict(decisionIdString).answerDictList?.find(({ keyString }) => keyString === answerKeyString)?.labelString ?? answerKeyString;
}

function getTreeLabelString(treeIdString) {
  return resultDict.treeDictList.find(({ idString }) => idString === treeIdString)?.labelString ?? treeIdString;
}

function getNodeDict(nodeIdString) {
  return resultDict.nodeDictList.find(({ idString }) => idString === nodeIdString) ?? { idString: nodeIdString, labelString: nodeIdString };
}

function getCallIdsString(callRowList) {
  return callRowList.map(({ idInteger }) => idInteger).join(",");
}

function showGraphTooltip(textString, pointDict) {
  const tooltipElement = document.getElementById("tooltip");
  tooltipElement.hidden = !textString;
  if (!textString) return;
  const { left, top } = document.getElementById("graph").getBoundingClientRect();
  tooltipElement.textContent = textString;
  tooltipElement.style.left = `${Math.min(left + pointDict.x + 14, window.innerWidth - tooltipElement.offsetWidth - 8)}px`;
  tooltipElement.style.top = `${top + pointDict.y + 14}px`;
}

function getRowElement(cellValueList) {
  const rowElement = document.createElement("tr");
  cellValueList.forEach((cellValue) => { rowElement.insertCell().textContent = cellValue; });
  return rowElement;
}

function getElement(tagString, classString = "", textString = "") {
  return Object.assign(document.createElement(tagString), { className: classString, textContent: textString, ...(tagString === "button" && { type: "button" }) });
}

function setText(idString, textString) {
  document.getElementById(idString).textContent = textString;
}

function getShareString(partInteger, wholeInteger) {
  return wholeInteger ? `${Math.round(partInteger / wholeInteger * 100)}%` : "–";
}

function getTimeString(isoString) {
  return new Date(isoString).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
