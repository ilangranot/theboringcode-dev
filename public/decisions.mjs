// The /decisions dashboard: the prompts TBC got, by visitor and session, and the path each one took on the decision graph (public/decision_graph.mjs).
// Its other tabs: the history of messages (history_log.mjs), for admins the people who visited the website (people_report.mjs) and, for the owner, the admins (admin_list.mjs).
import { showAdminList } from "./admin_list.mjs";
import { DecisionGraph } from "./decision_graph.mjs";
import { getCallDetailString, getCallKindString, getPromptLabelString, getTimeString, getToolLabelString } from "./decision_labels.mjs";
import { DecisionPath } from "./decision_path.mjs";
import { getStepCountDict, getStepKeyList, getVisitorList, getWalkList } from "./decision_stats.mjs";
import { DetailsPane } from "./details_pane.mjs";
import { GraphHover } from "./graph_hover.mjs";
import { HistoryLog } from "./history_log.mjs";
import { getElement } from "./page_element.mjs";
import { showPeopleReport } from "./people_report.mjs";
import { startTabs } from "./page_tabs.mjs";
import { getViewFactList, showViewFacts } from "./view_facts.mjs";
import { markPicked, showVisitorList } from "./visitor_list.mjs";

const DECIDED_KIND_LIST = ["path", "rules", "gap"];
const filterForm = document.getElementById("filters");
const historyFilterForm = document.getElementById("history-filters");
const visitorListElement = document.getElementById("visitor-list");
const detailsPane = new DetailsPane(document.getElementById("details"), { onShowInGraph: showInGraph });
const graphHover = new GraphHover(document.getElementById("tooltip"), document.getElementById("graph"), (hoverDict) => detailsPane.showStep(hoverDict));
const historyLog = new HistoryLog(document.getElementById("history-log"), document.getElementById("show-older"));
const TAB_LOADER_DICT = {
  decisions: showDashboard,
  history: () => historyLog.show({ queryString: `${getFilterQueryString()}${getHistoryFilterString()}`, isEveryone: isEveryoneShown() }),
  people: () => showPeopleReport(Number(filterForm.days.value)),
  admins: () => showAdminList(document.getElementById("account-rows"), document.getElementById("admin-message")),
};
let isAdminSignedIn = false;
let openTabString;
let shownQueryString;
let resultDict;
let decisionPath;
let decisionGraph;
let pickedKindString = "";
let pickedCallRowList = [];

filterForm.addEventListener("change", () => { showFilters(); TAB_LOADER_DICT[openTabString](); });
historyFilterForm.addEventListener("change", TAB_LOADER_DICT.history);
document.getElementById("show-whole").addEventListener("click", () => decisionGraph.showWhole());
document.getElementById("show-picked").addEventListener("click", showPickedPath);
document.getElementById("zoom-in").addEventListener("click", () => decisionGraph.setZoom(true));
document.getElementById("zoom-out").addEventListener("click", () => decisionGraph.setZoom(false));
startPage();

async function startPage() {
  const accountResponse = await fetch("/api/me");
  if (!accountResponse.ok) return showNotice(getSignInNodeList());
  const { isAdmin, isOwner } = await accountResponse.json();
  isAdminSignedIn = isAdmin;
  document.querySelector("[data-tab=people]").hidden = !isAdmin;
  document.querySelector("[data-tab=admins]").hidden = !isOwner;
  document.getElementById("tabs").hidden = false;
  startTabs(document.getElementById("tabs"), (tabString) => { openTabString = tabString; showFilters(); TAB_LOADER_DICT[tabString](); });
}

function showFilters() {
  filterForm.hidden = openTabString === "admins";
  filterForm.scope.hidden = !isAdminSignedIn || openTabString === "people";
  document.getElementById("tests-filter").hidden = !isEveryoneShown() || openTabString === "people";
}

function getFilterQueryString() {
  return `days=${filterForm.days.value}&scope=${filterForm.scope.value}${filterForm.tests.checked ? "&tests=1" : ""}`;
}

function getHistoryFilterString() {
  return `&from=${historyFilterForm.from.value}${historyFilterForm.mcp.checked ? "" : "&mcp=0"}`;
}

async function showDashboard() {
  const queryString = getFilterQueryString();
  // Coming back to the tab keeps what was picked.
  if (queryString === shownQueryString) return;
  const decisionResponse = await fetch(`/api/decisions?${queryString}`);
  if (!decisionResponse.ok) return showNotice(decisionResponse.status === 401 ? getSignInNodeList() : [(await decisionResponse.json()).errorString]);
  const loadedResultDict = await decisionResponse.json();
  // The graph needs a visible panel to measure itself, so a load that ends on another tab, or after a filter change, is dropped.
  if (openTabString !== "decisions" || queryString !== getFilterQueryString()) return;
  resultDict = loadedResultDict;
  shownQueryString = queryString;
  decisionPath = new DecisionPath(resultDict);
  document.getElementById("about").hidden = false;
  if (!resultDict.callRowList.length) {
    showAbout();
    return showNotice(["No prompts in this view. Send a change to review_code_changes, or ask TBC something, and it shows up here."]);
  }
  document.getElementById("notice").hidden = true;
  document.getElementById("dashboard").hidden = false;
  showNumbers();
  showGaps();
  decisionGraph ??= new DecisionGraph(document.getElementById("graph"), resultDict, {
    onHover: (stepIdString, pointDict) => graphHover.show(stepIdString, pointDict), onLeave: () => graphHover.leave(), onClick: (stepIdString) => graphHover.openStep(stepIdString) });
  graphHover.setContext({ decisionGraph, decisionPath, callRowList: resultDict.callRowList, isEveryone: isEveryoneShown() });
  showKind("");
}

function showKind(kindString) {
  pickedKindString = kindString;
  showAbout();
  const shownCallRowList = resultDict.callRowList.filter((callRow) => !kindString || getCallKindString(callRow) === kindString);
  detailsPane.setContext({ decisionPath, visitorList: getVisitorList(shownCallRowList), isEveryone: isEveryoneShown() });
  showVisitorList(visitorListElement, shownCallRowList, isEveryoneShown(), {
    onVisitor: (visitorDict) => { pickCalls(visitorDict.callRowList); detailsPane.showVisitor(visitorDict); },
    onSession: (sessionDict) => { pickCalls(sessionDict.callRowList); detailsPane.showSession(sessionDict); },
    onCall: (callRow) => { pickCalls([callRow]); detailsPane.showCall(callRow); },
  });
  showPickedCalls([shownCallRowList[0]]);
}

function showAbout() {
  const factList = getViewFactList(resultDict, { isEveryone: isEveryoneShown(), isTestsShown: filterForm.tests.checked });
  showViewFacts({ factListElement: document.getElementById("fact-list"), kindListElement: document.getElementById("kind-list") }, factList, resultDict.callRowList, pickedKindString, showKind);
}

function pickCalls(callRowList) {
  markPicked(visitorListElement, document.activeElement?.closest(".entry"));
  showPickedCalls(callRowList);
  showPickedPath();
}

function showInGraph(callRow) {
  markPicked(visitorListElement, null);
  showPickedCalls([callRow]);
  showPickedPath();
  document.getElementById("graph").scrollIntoView({ block: "center" });
}

function showPickedPath() {
  // Without a path there is nothing to zoom to, and the graph throws.
  if (pickedCallRowList.some(({ decisionPathString }) => decisionPathString)) decisionGraph.showPicked();
  else decisionGraph.showWhole();
}

function showPickedCalls(callRowList) {
  pickedCallRowList = callRowList;
  const walkList = callRowList.flatMap(({ decisionPathString }) => getWalkList(decisionPathString));
  decisionGraph.setWalks(getStepCountDict(resultDict.callRowList), walkList.map((walkDict) => ({ stepKeyList: getStepKeyList(walkDict), isPass: walkDict.isPass })));
  document.getElementById("picked").replaceChildren(...callRowList.flatMap((callRow) => [
    getElement("div", "text-secondary mb-1", `${getTimeString(callRow.createdAtString)} · ${getCallDetailString(callRow)}`), getElement("p", "picked-prompt", getPromptLabelString(callRow)), ...decisionPath.getLineElementList(callRow)]));
}

function isEveryoneShown() {
  return filterForm.scope.value === "everyone";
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
  const decidedRowList = callRowList.filter((callRow) => DECIDED_KIND_LIST.includes(getCallKindString(callRow)));
  const coveredInteger = decidedRowList.filter(({ coverageString }) => coverageString !== "gap").length;
  const cleanInteger = reviewRowList.filter(({ isCleanInteger }) => isCleanInteger).length;
  setText("call-count", callRowList.length.toLocaleString());
  setText("call-detail", callRowList.length === maxCallInteger ? `the newest ${maxCallInteger} only` : `in ${filterForm.days.value} days`);
  setText("covered-share", getShareString(coveredInteger, decidedRowList.length));
  setText("covered-detail", `${coveredInteger} of ${decidedRowList.length} decided prompts`);
  setText("clean-share", getShareString(cleanInteger, reviewRowList.length));
  setText("clean-detail", `${cleanInteger} of ${reviewRowList.length} reviews`);
  setText("gap-count", String(gapRowList.length));
}

function showGaps() {
  const { gapRowList } = resultDict;
  document.getElementById("gap-rows").replaceChildren(...gapRowList.map(({ decisionString, toolString, callInteger, lastAtString }) => getRowElement([decisionString, getToolLabelString(toolString), callInteger, getTimeString(lastAtString)])),
    ...(gapRowList.length ? [] : [getRowElement(["None: the graph had a rule for everything."])]));
}

function getRowElement(cellValueList) {
  const rowElement = document.createElement("tr");
  cellValueList.forEach((cellValue) => { rowElement.insertCell().textContent = cellValue; });
  return rowElement;
}

function setText(idString, textString) {
  document.getElementById(idString).textContent = textString;
}

function getShareString(partInteger, wholeInteger) {
  return wholeInteger ? `${Math.round(partInteger / wholeInteger * 100)}%` : "–";
}
