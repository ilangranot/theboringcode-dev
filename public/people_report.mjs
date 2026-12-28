// The Visitors tab of /decisions, for admins: how many real people came, from where, what they opened and how far they got.
import { getTimeString } from "./decision_labels.mjs";
import { getElement, getParentElement } from "./page_element.mjs";
import { getCountryNameString, getDayCountList, getFunnelStepList, getPageLabelString, getPeopleCountDict } from "./people_stats.mjs";

const MAX_COUNT_ROW_INTEGER = 8;
const MAX_PERSON_ROW_INTEGER = 100;

/**
 * Loads the people of the last days and shows them.
 *
 * @param {number} dayInteger how many days back
 * @returns {Promise<void>}
 */
export async function showPeopleReport(dayInteger) {
  const peopleResponse = await fetch(`/api/decisions/people?days=${dayInteger}`).catch(() => null);
  if (!peopleResponse?.ok) return showNotice("The visitors couldn't be loaded. Reload the page to try again.");
  const peopleDict = await peopleResponse.json();
  const { personList } = peopleDict;
  if (!personList.length) return showNotice("Nobody new in this period yet.");
  const { sourceCountList, countryCountList, pageCountList } = getPeopleCountDict(personList);
  showNotice("");
  document.getElementById("people-report").replaceChildren(
    getCardElement("col-lg-7", `New people by day: ${personList.length} in ${dayInteger} days`, getDayChartElement(getDayCountList(personList, dayInteger))),
    getCardElement("col-lg-5", "How far they got", getCountBarListElement(getFunnelStepList(peopleDict), personList.length)),
    getCardElement("col-lg-4", "Came from", getCountBarListElement(sourceCountList, personList.length)),
    getCardElement("col-lg-4", "Country", getCountBarListElement(countryCountList, personList.length)),
    getCardElement("col-lg-4", "Pages they opened", getCountBarListElement(pageCountList, personList.length)),
    getCardElement("col-12", personList.length > MAX_PERSON_ROW_INTEGER ? `The latest ${MAX_PERSON_ROW_INTEGER} people` : "Everyone, the latest first", getPersonTableElement(personList.slice(0, MAX_PERSON_ROW_INTEGER))),
  );
}

function showNotice(noticeString) {
  document.getElementById("people-notice").hidden = !noticeString;
  document.getElementById("people-notice-text").textContent = noticeString;
  document.getElementById("people-report").hidden = Boolean(noticeString);
}

function getCardElement(columnClassString, titleString, contentElement) {
  return getParentElement("div", columnClassString, [getParentElement("div", "card h-100", [getParentElement("div", "card-header", [getElement("h2", "card-title", titleString)]), contentElement])]);
}

function getDayChartElement(dayCountList) {
  const maxCountInteger = Math.max(1, ...dayCountList.map(({ countInteger }) => countInteger));
  const columnElementList = dayCountList.map(({ dayString, countInteger }) => {
    const barElement = getElement("span", "day-bar");
    barElement.style.height = `${countInteger / maxCountInteger * 100}%`;
    const columnElement = getParentElement("div", "day-column", [barElement]);
    columnElement.title = `${dayString}: ${countInteger}`;
    return columnElement;
  });
  const chartElement = getParentElement("div", "day-chart", columnElementList);
  chartElement.setAttribute("role", "img");
  chartElement.setAttribute("aria-label", dayCountList.map(({ dayString, countInteger }) => `${dayString}: ${countInteger}`).join(", "));
  const axisElement = getParentElement("div", "d-flex justify-content-between text-secondary mt-2", [getElement("span", "", dayCountList[0].dayString), getElement("span", "", `most in a day: ${maxCountInteger}`), getElement("span", "", dayCountList.at(-1).dayString)]);
  return getParentElement("div", "card-body", [chartElement, axisElement]);
}

function getCountBarListElement(countList, wholeInteger) {
  return getParentElement("div", "card-body", countList.slice(0, MAX_COUNT_ROW_INTEGER).map(({ labelString, countInteger }) => {
    const barElement = getElement("span", "count-bar");
    barElement.style.width = `${Math.min(1, countInteger / wholeInteger) * 100}%`;
    return getParentElement("div", "count-row", [getParentElement("div", "d-flex justify-content-between gap-3", [getElement("span", "text-truncate", labelString), getElement("span", "", String(countInteger))]), getParentElement("div", "count-track", [barElement])]);
  }));
}

function getPersonTableElement(personList) {
  const headElement = getParentElement("thead", "", [getParentElement("tr", "", ["Last seen", "Came from", "Place", "Days", "Pages, in order"].map((titleString) => getElement("th", "", titleString)))]);
  const bodyElement = getParentElement("tbody", "", personList.map(({ lastAtString, sourceString, cityString, countryString, dayInteger, pathStringList }) => getParentElement("tr", "",
    [getTimeString(lastAtString), sourceString || "–", [cityString, getCountryNameString(countryString)].filter(Boolean).join(", "), String(dayInteger), getPathString(pathStringList)].map((cellString) => getElement("td", "", cellString)))));
  return getParentElement("div", "table-responsive", [getParentElement("table", "table card-table table-vcenter", [headElement, bodyElement])]);
}

function getPathString(pathStringList) {
  return pathStringList.filter((pathString, indexInteger) => pathString !== pathStringList[indexInteger - 1]).map(getPageLabelString).join(" → ");
}
