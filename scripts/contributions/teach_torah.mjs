// Takes the lessons the owner added in /cp to the Torah's repo (theboringcode-mcp): a pull request into develop for each, merged once all its checks pass. They reach users with the repo's next release.
// Usage: node scripts/contributions/teach_torah.mjs [production|staging]. One lesson at a time, so two never touch the same lines; it runs every hour (npm run jobs:hourly).
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getRowList, getSqlString, runStatements } from "../shared/d1_query.mjs";
import { getCommandOutputString } from "../shared/shell_command.mjs";
import { getTaughtGraphDict } from "./torah_rule.mjs";

const environmentString = process.argv[2] ?? "production";
const REPOSITORY_STRING = "ilangranot/theboringcode-mcp";
const PASSED_LIST = ["SUCCESS", "SKIPPED", "NEUTRAL"];
const LESSON_QUERY_STRING = "SELECT * FROM contribution_lesson WHERE status IN ('approved', 'proposed') ORDER BY status DESC, contribution_id";

const lessonRowList = await getRowList(environmentString, LESSON_QUERY_STRING);
if (lessonRowList[0]?.status === "proposed") await settleProposedLesson(lessonRowList[0]);
else if (lessonRowList.length) await proposeLesson(lessonRowList[0]);

async function settleProposedLesson({ contribution_id: contributionIdInteger, pull_request_url: pullRequestUrlString }) {
  const { state: stateString, headRefOid: headShaString, statusCheckRollup: checkDictList } = JSON.parse(await getCommandOutputString("gh", ["pr", "view", pullRequestUrlString, "--json", "state,headRefOid,statusCheckRollup"]));
  if (stateString === "CLOSED") return setLessonStatus(contributionIdInteger, "declined");
  const isPassed = checkDictList.length > 0 && checkDictList.every(({ conclusion }) => PASSED_LIST.includes(conclusion));
  if (stateString === "OPEN" && !isPassed) return console.log(`waiting for its checks: ${pullRequestUrlString}`);
  if (stateString === "OPEN") await getCommandOutputString("gh", ["pr", "merge", pullRequestUrlString, "--merge", "--match-head-commit", headShaString]);
  await setLessonStatus(contributionIdInteger, "taught");
}

async function proposeLesson(lessonRow) {
  const directoryString = await mkdtemp(join(tmpdir(), "torah-"));
  const branchString = `torah-lesson-${lessonRow.contribution_id}`;
  const gitArgumentList = ["-C", directoryString];
  const titleString = `Torah: ${lessonRow.label}`;
  try {
    await getCommandOutputString("gh", ["repo", "clone", REPOSITORY_STRING, directoryString, "--", "-q", "--branch", "develop", "--depth", "1"]);
    await writeTaughtGraph(join(directoryString, "content/ontology"), lessonRow);
    await getCommandOutputString("git", [...gitArgumentList, "checkout", "-q", "-b", branchString]);
    await getCommandOutputString("git", [...gitArgumentList, "commit", "-qam", titleString]);
    await getCommandOutputString("git", [...gitArgumentList, "push", "-q", "--force", "origin", branchString]);
    const bodyString = `${lessonRow.rule}\n\nFrom contribution ${lessonRow.contribution_id} in https://theboringcode.dev/cp, edited and added by the owner.`;
    const pullRequestUrlString = (await getCommandOutputString("gh", ["pr", "create", "--repo", REPOSITORY_STRING, "--base", "develop", "--head", branchString, "--title", titleString, "--body", bodyString])).trim();
    await setLessonStatus(lessonRow.contribution_id, "proposed", pullRequestUrlString);
  } finally {
    await rm(directoryString, { recursive: true, force: true });
  }
}

async function writeTaughtGraph(ontologyPathString, lessonRow) {
  const [torahPathString, decisionPathString] = ["torah.ttl", "decisions.ttl"].map((fileNameString) => join(ontologyPathString, fileNameString));
  const graphDict = getTaughtGraphDict({ torahString: await readFile(torahPathString, "utf8"), decisionString: await readFile(decisionPathString, "utf8") }, lessonRow);
  await writeFile(torahPathString, graphDict.torahString);
  await writeFile(decisionPathString, graphDict.decisionString);
}

async function setLessonStatus(contributionIdInteger, statusString, pullRequestUrlString) {
  const urlString = pullRequestUrlString ? `, pull_request_url = ${getSqlString(pullRequestUrlString)}` : "";
  await runStatements(environmentString, [`UPDATE contribution_lesson SET status = '${statusString}'${urlString} WHERE contribution_id = ${contributionIdInteger}`]);
  console.log(`lesson ${contributionIdInteger}: ${statusString}`);
}
