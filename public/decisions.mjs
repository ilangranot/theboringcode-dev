// The /decisions dashboard: draws what /api/decisions returns with Tabler's CSS. Picking a call shows its walks on the graph; the graph can also be walked by hand.
import { getAnswerCountDict, getDayCountList, getLeafCountList, getWalkList } from "./decision_stats.mjs";

const TOOL_LABEL_DICT = { review_code_changes: "Review", talk_to_theboringcode: "Question", chat: "Chat" };
const MAX_LEAF_BAR_INTEGER = 7;
const filterForm = document.getElementById("filters");
let resultDict;
let selectedCallRow;
let selectedWalkDict;

filterForm.addEventListener("change", showDashboard);
document.getElementById("tree-select").addEventListener("change", ({ target }) => showPath({ treeIdString: target.value, stepList: [] }));
showDashboard();

async function showDashboard() {
  const isEveryone = filterForm.scope.value === "everyone";
  document.getElementById("tests-filter").hidden = !isEveryone;
  const response = await fetch(`/api/decisions?days=${filterForm.days.value}&scope=${filterForm.scope.value}${filterForm.tests.checked ? "&tests=1" : ""}`);
  if (!response.ok) return showNotice(response.status === 401 ? getSignInNodeList() : [(await response.json()).errorString]);
  resultDict = await response.json();
  filterForm.hidden = false;
  filterForm.scope.hidden = !resultDict.isOwner;
  if (!resultDict.callRowList.length) return showNotice(["No decisions here yet. Send a change to review_code_changes, or ask TBC something, and it shows up here."]);
  document.getElementById("notice").hidden = true;
  document.getElementById("dashboard").hidden = false;
  showNumbers();
  showDays();
  showLeafBars();
  showGaps();
  document.getElementById("tree-select").replaceChildren(...resultDict.treeDictList.map(({ idString, labelString }) => new Option(labelString, idString)));
  showCall(resultDict.callRowList[0]);
}

function showNotice(nodeList) {
  document.getElementById("dashboard").hidden = true;
  document.getElementById("notice").hidden = false;
  document.getElementById("notice-text").replaceChildren(...nodeList);
}

function getSignInNodeList() {
  return [getElement("p", "", "Sign in to see what TBC decided on your calls."), Object.assign(getElement("a", "btn btn-primary", "Sign in"), { href: "/account" })];
}

function showNumbers() {
  const { callRowList, maxCallInteger, gapRowList } = resultDict;
  const reviewRowList = callRowList.filter(({ isCleanInteger }) => isCleanInteger !== null);
  const coveredInteger = callRowList.filter(({ coverageString }) => coverageString === "covered").length;
  const cleanInteger = reviewRowList.filter(({ isCleanInteger }) => isCleanInteger).length;
  setText("call-count", callRowList.length.toLocaleString());
  setText("call-detail", callRowList.length === maxCallInteger ? `the newest ${maxCallInteger} only` : `in ${filterForm.days.value} days`);
  setText("covered-share", getShareString(coveredInteger, callRowList.length));
  setText("covered-detail", `${coveredInteger} of ${callRowList.length} calls`);
  setText("clean-share", getShareString(cleanInteger, reviewRowList.length));
  setText("clean-detail", `${cleanInteger} of ${reviewRowList.length} reviews`);
  setText("gap-count", String(gapRowList.length));
}

function showDays() {
  const dayCountList = getDayCountList(resultDict.callRowList, Number(filterForm.days.value));
  const maxInteger = Math.max(...dayCountList.map(({ coveredInteger, gapInteger }) => coveredInteger + gapInteger), 1);
  const maxLineElement = getElement("div", "max-line");
  maxLineElement.append(getElement("span", "", String(maxInteger)));
  const lastIndexInteger = dayCountList.length - 1;
  document.getElementById("day-chart").replaceChildren(maxLineElement, ...dayCountList.map(({ dayString, coveredInteger, gapInteger }, indexInteger) => {
    const barElement = getElement("div", "day-bar");
    [["gap-mark", gapInteger], ["covered", coveredInteger]].filter(([, countInteger]) => countInteger).forEach(([classString, countInteger]) => {
      const partElement = getElement("i", classString);
      partElement.style.height = `${countInteger / maxInteger * 100}%`;
      barElement.append(partElement);
    });
    if ([0, Math.floor(lastIndexInteger / 2), lastIndexInteger].includes(indexInteger)) {
      const labelElement = getElement("span", "", getDayLabelString(dayString));
      if (indexInteger === 0) labelElement.style.left = 0;
      if (indexInteger === lastIndexInteger) labelElement.style.right = 0;
      barElement.append(labelElement);
    }
    addTooltip(barElement, `${getDayLabelString(dayString)}\n${coveredInteger} on the graph\n${gapInteger} with something missing`);
    return barElement;
  }));
  document.getElementById("day-rows").replaceChildren(...dayCountList.filter(({ coveredInteger, gapInteger }) => coveredInteger + gapInteger).reverse()
    .map(({ dayString, coveredInteger, gapInteger }) => getRowElement([dayString, coveredInteger, gapInteger])));
}

function showLeafBars() {
  const leafCountList = getLeafCountList(resultDict.callRowList).slice(0, MAX_LEAF_BAR_INTEGER);
  document.getElementById("leaf-bars").replaceChildren(...leafCountList.map(({ leafIdString, callInteger }) => {
    const barElement = getElement("div", "leaf-bar");
    const labelElement = getElement("div", "d-flex justify-content-between mb-1");
    labelElement.append(getElement("span", "", getNodeDict(leafIdString).labelString), getElement("span", "text-secondary", String(callInteger)));
    const fillElement = getElement("div", "bar");
    fillElement.style.width = `${callInteger / leafCountList[0].callInteger * 100}%`;
    barElement.append(labelElement, fillElement);
    addTooltip(barElement, `${callInteger} calls ended here`);
    return barElement;
  }), ...(leafCountList.length ? [] : [getElement("p", "text-secondary", "No rule came up yet.")]));
}

function showGaps() {
  const { gapRowList } = resultDict;
  document.getElementById("gap-rows").replaceChildren(...gapRowList.map(({ decisionString, toolString, callInteger, lastAtString }) => getRowElement([decisionString, TOOL_LABEL_DICT[toolString] ?? toolString, callInteger, getTimeString(lastAtString)])),
    ...(gapRowList.length ? [] : [getRowElement(["None: the graph had a rule for everything."])]));
}

function showCall(callRow) {
  selectedCallRow = callRow;
  const walkList = getWalkList(callRow.decisionPathString);
  showCallList();
  if (walkList.length) showPath(walkList.find(({ isPass }) => !isPass) ?? walkList[0]);
  else showPath({ treeIdString: resultDict.treeDictList[0].idString, stepList: [] });
}

function showCallList() {
  document.getElementById("call-list").replaceChildren(...resultDict.callRowList.map((callRow) => {
    const itemElement = getElement("button", `list-group-item list-group-item-action${callRow === selectedCallRow ? " active" : ""}`);
    const topElement = getElement("div", "d-flex justify-content-between");
    topElement.append(getElement("strong", "", TOOL_LABEL_DICT[callRow.toolString] ?? callRow.toolString), getElement("span", "text-secondary", getTimeString(callRow.createdAtString)));
    const detailElement = getElement("div", "text-secondary");
    detailElement.append(getElement("i", `swatch ${callRow.coverageString === "covered" ? "covered" : "gap-mark"}`), getCallDetailString(callRow));
    itemElement.append(topElement, detailElement);
    itemElement.addEventListener("click", () => {
      const listElement = document.getElementById("call-list");
      const scrollTopNumber = listElement.scrollTop;
      showCall(callRow);
      listElement.scrollTop = scrollTopNumber;
    });
    return itemElement;
  }));
}

function getCallDetailString({ toolString, isCleanInteger, findingCountInteger, coverageString, decisionPathString, durationMillisecondInteger }) {
  const leafIdList = getWalkList(decisionPathString).map(({ leafIdString }) => leafIdString);
  const resultString = toolString === "review_code_changes" ? (isCleanInteger ? "clean" : findingCountInteger ? `${findingCountInteger} to fix` : "asked for more") : leafIdList.map((leafIdString) => getNodeDict(leafIdString).labelString).join(", ");
  return [resultString, coverageString === "gap" && "something missing", `${(durationMillisecondInteger / 1000).toFixed(1)} s`].filter(Boolean).join(" · ");
}

function showPath(walkDict) {
  selectedWalkDict = walkDict;
  document.getElementById("tree-select").value = walkDict.treeIdString;
  showWalkButtons();
  const { startIdString } = resultDict.treeDictList.find(({ idString }) => idString === walkDict.treeIdString) ?? {};
  const answerCountDict = getAnswerCountDict(resultDict.callRowList, walkDict.treeIdString);
  const columnElementList = [];
  let nodeDict = getNodeDict(startIdString);
  walkDict.stepList.forEach(({ decisionIdString, answerKeyString }, indexInteger) => {
    // A path saved before the graph changed may no longer be on it.
    if (nodeDict.idString !== decisionIdString) return;
    columnElementList.push(getDecisionElement(nodeDict, answerKeyString, walkDict.stepList.slice(0, indexInteger), answerCountDict));
    nodeDict = getNodeDict(nodeDict.answerDictList.find(({ keyString }) => keyString === answerKeyString)?.nextIdString);
  });
  columnElementList.push(nodeDict.questionString ? getDecisionElement(nodeDict, "", walkDict.stepList, answerCountDict) : getLeafElement(nodeDict));
  const pathElement = document.getElementById("path-columns");
  pathElement.replaceChildren(...columnElementList);
  pathElement.scrollTo({ left: pathElement.scrollWidth });
}

function showWalkButtons() {
  const walkList = getWalkList(selectedCallRow.decisionPathString);
  const isWalkSelected = (walkDict) => JSON.stringify([walkDict.treeIdString, walkDict.stepList]) === JSON.stringify([selectedWalkDict.treeIdString, selectedWalkDict.stepList]);
  document.getElementById("walk-list").replaceChildren(...walkList.map((walkDict) => {
    const treeLabelString = resultDict.treeDictList.find(({ idString }) => idString === walkDict.treeIdString)?.labelString ?? walkDict.treeIdString;
    const buttonElement = getElement("button", `btn btn-sm me-1 mb-1 ${isWalkSelected(walkDict) ? "btn-primary" : walkDict.isPass ? "btn-ghost-secondary" : ""}`, walkDict.isPass ? `✓ ${treeLabelString}` : `${treeLabelString} → ${getNodeDict(walkDict.leafIdString).labelString}`);
    buttonElement.addEventListener("click", () => showPath(walkDict));
    return buttonElement;
  }), ...(walkList.length ? [] : [getElement("span", "text-secondary", "This call was answered from the whole Torah, so it has no path. The graph is here to explore.")]));
}

function getDecisionElement({ idString, questionString, answerDictList }, activeKeyString, earlierStepList, answerCountDict) {
  const columnElement = getElement("div", "path-column");
  columnElement.append(getElement("p", "fw-bold pe-3", questionString), ...answerDictList.map(({ keyString, labelString }) => {
    const answerElement = getElement("button", `answer${keyString === activeKeyString ? " active" : ""}`);
    answerElement.setAttribute("aria-pressed", keyString === activeKeyString);
    answerElement.append(getElement("span", "", labelString), getElement("span", "text-secondary", String(answerCountDict[`${idString}=${keyString}`] ?? "")));
    answerElement.addEventListener("click", () => showPath({ treeIdString: selectedWalkDict.treeIdString, stepList: [...earlierStepList, { decisionIdString: idString, answerKeyString: keyString }] }));
    return answerElement;
  }));
  return columnElement;
}

function getLeafElement({ labelString, textString = "", fileNameString }) {
  const columnElement = getElement("div", "path-column");
  const leafElement = getElement("div", "leaf");
  leafElement.append(getElement("div", "fw-bold mb-2", labelString), getElement("div", "text-secondary", textString));
  if (fileNameString) leafElement.append(Object.assign(getElement("a", "d-block mt-2", "Read the rule"), { href: `/the_torah/${fileNameString}` }));
  columnElement.append(leafElement);
  return columnElement;
}

function getNodeDict(nodeIdString) {
  return resultDict.nodeDictList.find(({ idString }) => idString === nodeIdString) ?? { idString: nodeIdString, labelString: nodeIdString ?? "No longer in the graph" };
}

function getRowElement(cellValueList) {
  const rowElement = document.createElement("tr");
  cellValueList.forEach((cellValue) => { rowElement.insertCell().textContent = cellValue; });
  return rowElement;
}

function getElement(tagString, classString = "", textString = "") {
  return Object.assign(document.createElement(tagString), { className: classString, textContent: textString, ...(tagString === "button" && { type: "button" }) });
}

function addTooltip(hoverElement, textString) {
  const tooltipElement = document.getElementById("tooltip");
  hoverElement.addEventListener("pointermove", ({ clientX, clientY }) => {
    tooltipElement.textContent = textString;
    tooltipElement.hidden = false;
    tooltipElement.style.left = `${Math.min(clientX + 12, window.innerWidth - tooltipElement.offsetWidth - 8)}px`;
    tooltipElement.style.top = `${clientY + 12}px`;
  });
  hoverElement.addEventListener("pointerleave", () => { tooltipElement.hidden = true; });
}

function setText(idString, textString) {
  document.getElementById(idString).textContent = textString;
}

function getShareString(partInteger, wholeInteger) {
  return wholeInteger ? `${Math.round(partInteger / wholeInteger * 100)}%` : "–";
}

function getDayLabelString(dayString) {
  return new Date(`${dayString}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
}

function getTimeString(isoString) {
  return new Date(isoString).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
