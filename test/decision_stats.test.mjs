// The numbers behind the /decisions dashboard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getSessionList, getStepCountDict, getWalkList } from "../public/decision_stats.mjs";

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

test("a step counts every walk that took it, the tree's own first step included", () => {
  assert.deepEqual(getStepCountDict(CALL_ROW_LIST), { naming_tree: 2, "are_names_added=yes": 2, "which_name=list": 2, docs_tree: 1, "is_doc_wrong=no": 1 });
});

test("a session is one visitor's calls from one client, at most 30 minutes apart", () => {
  const getCallRow = (timeString, visitorKeyString, clientNameString = "claude-code") => ({ createdAtString: `2026-12-24T${timeString}:00.000Z`, visitorKeyString, clientNameString });
  const sessionList = getSessionList([getCallRow("12:00", "user:1"), getCallRow("11:45", "anon:a"), getCallRow("11:30", "user:1"), getCallRow("11:20", "user:1", "cursor"), getCallRow("10:59", "user:1")]);
  assert.deepEqual(sessionList.map(({ visitorKeyString, clientNameString, callRowList }) => [visitorKeyString, clientNameString, callRowList.length]),
    [["user:1", "claude-code", 2], ["anon:a", "claude-code", 1], ["user:1", "cursor", 1], ["user:1", "claude-code", 1]]);
});
