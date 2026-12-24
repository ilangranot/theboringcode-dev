// The words of /decisions: what became of a call, what a session was about, what a visitor probably is, and why a view can be empty.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getActivityLabelString, getCallKindCountList, getCallKindString, getDurationString, getSessionPurposeString, getTokenString } from "../public/decision_labels.mjs";
import { getViewFactList } from "../public/view_facts.mjs";
import { getVisitorKindDict } from "../public/visitor_kind.mjs";

const getCallRow = (callDict) => ({ statusInteger: 200, coverageString: "", outcomeString: "", toolString: "review_code_changes", isCleanInteger: null, findingCountInteger: null, ...callDict });

test("every call says what became of it", () => {
  const getKindString = (callDict) => getCallKindString(getCallRow(callDict));
  assert.equal(getKindString({ coverageString: "covered", outcomeString: "agent" }), "path");
  assert.equal(getKindString({ coverageString: "gap", outcomeString: "agent" }), "gap");
  assert.equal(getKindString({ coverageString: "rules", outcomeString: "fallback_error" }), "rules");
  assert.equal(getKindString({ coverageString: "no_decision", outcomeString: "fallback_error", toolString: "talk_to_theboringcode" }), "unanswered");
  assert.equal(getKindString({ statusInteger: 502, outcomeString: "fallback_error", toolString: "chat" }), "unanswered");
  assert.equal(getKindString({ outcomeString: "agent" }), "before");
  assert.equal(getKindString({}), "empty");
  assert.equal(getKindString({ statusInteger: 401, toolString: "chat" }), "refused");
});

test("a visitor's calls are counted by what became of them", () => {
  const callRowList = [getCallRow({}), getCallRow({ coverageString: "covered" }), getCallRow({ coverageString: "covered" })];
  assert.deepEqual(getCallKindCountList(callRowList).map(({ kindString, callInteger }) => [kindString, callInteger]), [["path", 2], ["empty", 1]]);
});

test("a session is summed up from its reviews and questions, newest first", () => {
  const cleanCallRow = getCallRow({ coverageString: "covered", isCleanInteger: 1, findingCountInteger: 0 });
  const findingCallRow = getCallRow({ coverageString: "covered", isCleanInteger: 0, findingCountInteger: 2 });
  const questionCallRow = getCallRow({ coverageString: "covered", toolString: "talk_to_theboringcode" });
  assert.equal(getSessionPurposeString([cleanCallRow, findingCallRow]), "Got a change reviewed in 2 rounds; the last one: clean");
  assert.equal(getSessionPurposeString([questionCallRow]), "Asked 1 question");
  assert.equal(getSessionPurposeString([findingCallRow, questionCallRow]), "Got a change reviewed in 1 round; the last one: 2 to fix, and asked 1 question");
  assert.match(getSessionPurposeString([getCallRow({})]), /as probes do/);
});

test("a visitor's kind comes from what its request says about itself", () => {
  const getKindLabelString = (callerDict) => getVisitorKindDict({ visitorKeyString: "anon:84cbb5", userAgentString: "", organizationString: "", clientNameString: "", isNotrackInteger: 0, ...callerDict }).labelString;
  const BROWSER_STRING = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
  assert.equal(getKindLabelString({ visitorKeyString: "user:1", isNotrackInteger: 1 }), "Account");
  assert.equal(getKindLabelString({ isNotrackInteger: 1 }), "Our own test");
  assert.equal(getKindLabelString({ userAgentString: "mcp-auth-probe/0.2" }), "Bot");
  assert.equal(getKindLabelString({ userAgentString: "Claude-User", organizationString: "Anthropic, PBC" }), "Claude's website or app");
  assert.equal(getKindLabelString({ userAgentString: BROWSER_STRING, organizationString: "Google LLC" }), "Likely bot");
  assert.equal(getKindLabelString({ userAgentString: BROWSER_STRING, organizationString: "EBOX" }), "Visitor");
  assert.equal(getKindLabelString({ userAgentString: "claude-code/3", clientNameString: "claude-code" }), "Coding agent");
  assert.equal(getKindLabelString({ userAgentString: "curl/8.7.1" }), "Script");
});

test("the view says why prompts are missing; only the owner hears about our tests, and only while they are hidden", () => {
  const factDict = { graphStartString: "2026-12-24T02:35:00.000Z", myCallInteger: 134, myLastCallString: "2026-12-23T23:15:20.000Z", myCallSinceGraphInteger: 0, testCallInteger: 24 };
  const getFactString = (isAdmin, filterDict) => getViewFactList({ isAdmin, factDict }, filterDict).join(" ");
  const hiddenDict = { isEveryone: false, isTestsShown: false };
  assert.match(getFactString(true, hiddenDict), /134 prompts in all, 0 of them since the graph went live.*24 test calls of ours in this period are hidden/);
  assert.doesNotMatch(getFactString(false, hiddenDict), /test call/);
  assert.doesNotMatch(getFactString(true, { isEveryone: true, isTestsShown: true }), /hidden/);
  assert.match(getViewFactList({ isAdmin: false, factDict: { graphStartString: null, myCallInteger: 0 } }, hiddenDict).join(" "), /hasn't decided anything.*haven't sent a prompt/);
});

test("activity, durations and tokens read as words", () => {
  const getLabelString = (activityDict) => getActivityLabelString({ sessionTypeString: "mcp", pathString: "/mcp", methodString: null, toolString: null, ...activityDict });
  assert.deepEqual([getLabelString({ toolString: "get_the_torah" }), getLabelString({ methodString: "tools/list" }), getLabelString({ sessionTypeString: "page_view", pathString: "/graph" })], ["Read the Torah", "Connected (tools/list)", "Opened /graph"]);
  assert.deepEqual([4100, 720000, 3900000].map(getDurationString), ["4.1 s", "12 min", "1 h 5 min"]);
  assert.equal(getTokenString({ inputTokenInteger: 1200, outputTokenInteger: 340, cacheReadTokenInteger: null, cacheWriteTokenInteger: 0 }), "1,200 in, 340 out");
  assert.equal(getTokenString({}), "none");
});
