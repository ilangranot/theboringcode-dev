// The numbers behind the /decisions dashboard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getAnswerCountDict, getDayCountList, getLeafCountList, getWalkList } from "../public/decision_stats.mjs";

const NAMING_PATH_STRING = "naming_tree: are_names_added=yes > which_name=list > list_name";
const CALL_ROW_LIST = [
  { createdAtString: "2026-12-24T10:00:00.000Z", coverageString: "covered", decisionPathString: `${NAMING_PATH_STRING}\n${NAMING_PATH_STRING}\ndocs_tree: is_doc_wrong=no > nothing_to_fix` },
  { createdAtString: "2026-12-22T10:00:00.000Z", coverageString: "gap", decisionPathString: "" },
];

test("a saved path splits into walks, and a call without a path has none", () => {
  const walkList = getWalkList(CALL_ROW_LIST[0].decisionPathString);
  assert.deepEqual(walkList[0], { treeIdString: "naming_tree", stepList: [{ decisionIdString: "are_names_added", answerKeyString: "yes" }, { decisionIdString: "which_name", answerKeyString: "list" }], leafIdString: "list_name", isPass: false });
  assert.equal(walkList[2].isPass, true);
  assert.deepEqual(getWalkList(""), []);
});

test("days without calls are there, with zeros", () => {
  assert.deepEqual(getDayCountList(CALL_ROW_LIST, 3, new Date("2026-12-24T23:00:00Z")), [
    { dayString: "2026-12-22", coveredInteger: 0, gapInteger: 1 }, { dayString: "2026-12-23", coveredInteger: 0, gapInteger: 0 }, { dayString: "2026-12-24", coveredInteger: 1, gapInteger: 0 }]);
});

test("a rule counts once per call and nothing_to_fix doesn't count; answers count every walk", () => {
  assert.deepEqual(getLeafCountList(CALL_ROW_LIST), [{ leafIdString: "list_name", callInteger: 1 }]);
  assert.deepEqual(getAnswerCountDict(CALL_ROW_LIST, "naming_tree"), { "are_names_added=yes": 2, "which_name=list": 2 });
});
