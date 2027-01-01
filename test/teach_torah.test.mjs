// The way of a lesson from /cp into the Torah: the edit of the real graph, the pull request, and the merge once its checks pass.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { mock, test } from "node:test";
import { ONTOLOGY_DIR_STRING } from "theboringcode-mcp/scripts/ontology/torah_graph.mjs";
import { getRuleIdString, getTaughtGraphDict } from "../scripts/contributions/torah_rule.mjs";

const PULL_REQUEST_URL_STRING = "https://github.com/ilangranot/theboringcode-mcp/pull/30";
const LESSON_ROW = { contribution_id: 4, status: "approved", principle: "standards", label: "Test the empty case", rule: 'Test "nothing" too.', problem: "No test for an empty list" };
const [torahString, decisionString] = await Promise.all(["torah.ttl", "decisions.ttl"].map((fileNameString) => readFile(`${ONTOLOGY_DIR_STRING}/${fileNameString}`, "utf8")));
let lessonRowList = [];
let pullRequestDict = {};
let commandStringList = [];
let statementStringList = [];
let taughtTorahString = "";

mock.module("../scripts/shared/d1_query.mjs", { namedExports: { getRowList: async () => lessonRowList, getSqlString: (textString) => `'${textString}'`, runStatements: async (environmentString, sqlStringList) => { statementStringList.push(...sqlStringList); } } });
mock.module("../scripts/shared/shell_command.mjs", { namedExports: { getCommandOutputString: async (programString, argumentList) => {
  const commandString = `${programString} ${argumentList.join(" ")}`;
  commandStringList.push(commandString);
  if (commandString.startsWith("gh repo clone")) await writeClonedGraph(`${argumentList[3]}/content/ontology`);
  if (commandString.includes(" commit ")) taughtTorahString = await readFile(`${argumentList[1]}/content/ontology/torah.ttl`, "utf8");
  if (commandString.startsWith("gh pr view")) return JSON.stringify(pullRequestDict);
  return commandString.startsWith("gh pr create") ? `${PULL_REQUEST_URL_STRING}\n` : "";
} } });

test("a rule joins its chapter and is reachable by questions and by reviews", () => {
  for (const principleString of ["naming", "minimal_loc", "structure", "docs", "standards", "self_explanatory"]) {
    const graphDict = getTaughtGraphDict({ torahString, decisionString }, { ...LESSON_ROW, principle: principleString });
    assert.ok(graphDict.torahString.replace(/t:order \d+/g, "t:order N").includes(getExpectedRuleString(principleString)));
    assert.match(graphDict.decisionString, /t:key "test_the_empty_case" ; rdfs:label "No test for an empty list" ; t:next t:test_the_empty_case \./);
  }
  assert.equal(getRuleIdString("Don't repeat: 2 times!"), "don_t_repeat_times");
  assert.throws(() => getTaughtGraphDict({ torahString, decisionString }, { ...LESSON_ROW, label: "No short names" }), /already/);
});

test("an added lesson becomes a pull request into develop", async () => {
  await runTeacher([LESSON_ROW]);
  assert.match(taughtTorahString, /t:test_the_empty_case a t:Rule/);
  assert.match(commandStringList.at(-1), /^gh pr create --repo ilangranot\/theboringcode-mcp --base develop --head torah-lesson-4 --title Torah: Test the empty case/);
  assert.deepEqual(statementStringList, [`UPDATE contribution_lesson SET status = 'proposed', pull_request_url = '${PULL_REQUEST_URL_STRING}' WHERE contribution_id = 4`]);
});

test("it is merged only once every check passed, and the next lesson waits for it", async () => {
  const proposedLessonRow = { ...LESSON_ROW, status: "proposed", pull_request_url: PULL_REQUEST_URL_STRING };
  for (const [stateString, conclusionStringList, expectedStatusString] of [["OPEN", [], null], ["OPEN", ["SUCCESS", ""], null], ["OPEN", ["SUCCESS", "FAILURE"], null], ["OPEN", ["SUCCESS", "SKIPPED"], "taught"], ["MERGED", ["SUCCESS"], "taught"], ["CLOSED", ["SUCCESS"], "declined"]]) {
    await runTeacher([proposedLessonRow, { ...LESSON_ROW, contribution_id: 5 }], { state: stateString, headRefOid: "abc", statusCheckRollup: conclusionStringList.map((conclusion) => ({ conclusion })) });
    assert.deepEqual(statementStringList, expectedStatusString ? [`UPDATE contribution_lesson SET status = '${expectedStatusString}' WHERE contribution_id = 4`] : []);
    assert.equal(commandStringList.some((commandString) => commandString.startsWith("gh pr merge") && commandString.endsWith("--match-head-commit abc")), stateString === "OPEN" && expectedStatusString === "taught");
  }
});

function getExpectedRuleString(principleString) {
  return `
t:test_the_empty_case a t:Rule ;
  rdfs:label "Test the empty case" ;
  t:partOf t:${principleString} ;
  t:order N ;
  t:text "Test \\"nothing\\" too." .
`;
}

async function runTeacher(rowList, viewedPullRequestDict = {}) {
  [lessonRowList, pullRequestDict, commandStringList, statementStringList] = [rowList, viewedPullRequestDict, [], []];
  await import(`../scripts/contributions/teach_torah.mjs?run=${Math.random()}`);
}

async function writeClonedGraph(ontologyPathString) {
  await mkdir(ontologyPathString, { recursive: true });
  await writeFile(`${ontologyPathString}/torah.ttl`, torahString);
  await writeFile(`${ontologyPathString}/decisions.ttl`, decisionString);
}
