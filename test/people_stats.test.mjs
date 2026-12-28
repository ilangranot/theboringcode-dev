// What the Visitors tab counts: the funnel, where people came from, and new people by day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getCountryNameString, getDayCountList, getFunnelStepList, getPeopleCountDict } from "../public/people_stats.mjs";

const PERSON_LIST = [
  { firstAtString: "2026-12-28T09:00:00.000Z", sourceString: "news.example", countryString: "US", pathStringList: ["/", "/account", "/"] },
  { firstAtString: "2026-12-26T09:00:00.000Z", sourceString: "", countryString: "", pathStringList: ["/"] },
];

test("the funnel counts people, then accounts", () => {
  const countIntegerList = getFunnelStepList({ personList: PERSON_LIST, signedUpInteger: 1, connectedInteger: 1, reviewedInteger: 0 }).map(({ countInteger }) => countInteger);
  assert.deepEqual(countIntegerList, [2, 1, 1, 1, 0]);
});

test("a person counts once per page, whatever they opened twice", () => {
  const { sourceCountList, countryCountList, pageCountList } = getPeopleCountDict(PERSON_LIST);
  assert.deepEqual(pageCountList, [{ labelString: "Home", countInteger: 2 }, { labelString: "Account", countInteger: 1 }]);
  assert.deepEqual([sourceCountList.length, countryCountList.map(({ labelString }) => labelString)], [2, ["United States", "Not known"]]);
  assert.equal(getCountryNameString("T1"), "Not known");
});

test("days without anyone new are there too", () => {
  assert.deepEqual(getDayCountList(PERSON_LIST, 3, Date.parse("2026-12-28T12:00:00.000Z")), [{ dayString: "2026-12-26", countInteger: 1 }, { dayString: "2026-12-27", countInteger: 0 }, { dayString: "2026-12-28", countInteger: 1 }]);
});
