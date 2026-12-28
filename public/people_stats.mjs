// Counts what the Visitors tab of /decisions shows. No DOM, so it can be tested.
const DAY_MILLISECOND_INTEGER = 86400000;
const PAGE_LABEL_DICT = { "/": "Home", "/account": "Account", "/claude-md-ignored": "Why Claude ignores your CLAUDE.md", "/decisions": "Decisions", "/graph": "Graph", "/privacy": "Privacy" };

/**
 * Gets how far people got, from visiting to a reviewed change.
 *
 * @param {{personList: object[], signedUpInteger: number, connectedInteger: number, reviewedInteger: number}} peopleDict from /api/decisions/people
 * @returns {Array<{labelString: string, countInteger: number}>} one entry per step
 */
export function getFunnelStepList({ personList, signedUpInteger, connectedInteger, reviewedInteger }) {
  return [
    { labelString: "Visited the website", countInteger: personList.length },
    { labelString: "Opened the account page", countInteger: personList.filter(({ pathStringList }) => pathStringList.includes("/account")).length },
    { labelString: "Signed up", countInteger: signedUpInteger },
    { labelString: "Connected an agent, signed in", countInteger: connectedInteger },
    { labelString: "Got a change reviewed, signed in", countInteger: reviewedInteger },
  ];
}

/**
 * Counts people by where they came from, their country and the pages they opened.
 *
 * @param {object[]} personList the people, from /api/decisions/people
 * @returns {{sourceCountList: object[], countryCountList: object[], pageCountList: object[]}} lists of {labelString, countInteger}, the most people first; someone who opened several pages counts for each
 */
export function getPeopleCountDict(personList) {
  return {
    sourceCountList: getCountList(personList.map(({ sourceString }) => sourceString || "Typed the address, or not known")),
    countryCountList: getCountList(personList.map(({ countryString }) => getCountryNameString(countryString))),
    pageCountList: getCountList(personList.flatMap(({ pathStringList }) => [...new Set(pathStringList)].map(getPageLabelString))),
  };
}

/**
 * Counts the people whose first visit was on each day.
 *
 * @param {object[]} personList the people, from /api/decisions/people
 * @param {number} dayInteger how many days, today included
 * @param {number} [nowMillisecondInteger] the time now
 * @returns {Array<{dayString: string, countInteger: number}>} one entry per day (UTC), the oldest first, empty days included
 */
export function getDayCountList(personList, dayInteger, nowMillisecondInteger = Date.now()) {
  const personListByDayDict = Object.groupBy(personList, ({ firstAtString }) => firstAtString.slice(0, 10));
  return Array.from({ length: dayInteger }, (_, indexInteger) => new Date(nowMillisecondInteger - (dayInteger - 1 - indexInteger) * DAY_MILLISECOND_INTEGER).toISOString().slice(0, 10))
    .map((dayString) => ({ dayString, countInteger: personListByDayDict[dayString]?.length ?? 0 }));
}

/**
 * Names a page.
 *
 * @param {string} pathString its path
 * @returns {string} what to call it
 */
export function getPageLabelString(pathString) {
  return PAGE_LABEL_DICT[pathString] ?? pathString;
}

/**
 * Names a country.
 *
 * @param {string} countryString its two-letter code, or "" when unknown
 * @returns {string} its English name
 */
export function getCountryNameString(countryString) {
  return /^[A-Z]{2}$/.test(countryString) ? new Intl.DisplayNames(["en"], { type: "region" }).of(countryString) : "Not known";
}

function getCountList(labelStringList) {
  return Object.entries(Object.groupBy(labelStringList, (labelString) => labelString)).map(([labelString, sameLabelList]) => ({ labelString, countInteger: sameLabelList.length }))
    .sort((firstCountDict, secondCountDict) => secondCountDict.countInteger - firstCountDict.countInteger);
}
