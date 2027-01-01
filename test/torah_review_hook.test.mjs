// The Claude Code Stop hook, run in a throwaway git repo with a stubbed curl: likely secret files never reach curl, normal ones do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

const HOOK_PATH_STRING = resolve("plugin/scripts/torah_review.sh");
const SECRET_FILE_NAME_LIST = [".env", ".env.local", ".ENV", "server.pem", "server.key", "id_rsa", "id_rsa.pub", "id_ed25519", "id_ed25519.pub",
  "credentials.json", "credentials-test.json", ".npmrc", ".netrc"];
const NORMAL_FILE_NAME_LIST = ["normal.js", ".env.example", "environment.js", "credentials.js"];
const FOLDER_NAME_LIST = ["", "sub/folder", "folder with spaces"];

test("new secret files never reach curl, normal new files do", (testContext) => {
  const testRepoDict = getTestRepoDict(testContext);
  commitAll(testRepoDict);
  appendToEveryFile(testRepoDict, "new");
  assertOnlyNormalFilesSent(testRepoDict, "new");
});

test("changes to tracked secret files never reach curl, changes to normal tracked files do", (testContext) => {
  const testRepoDict = getTestRepoDict(testContext);
  appendToEveryFile(testRepoDict, "committed");
  commitAll(testRepoDict);
  appendToEveryFile(testRepoDict, "changed");
  assertOnlyNormalFilesSent(testRepoDict, "changed");
});

test("a repo without a commit yet skips secret files too", (testContext) => {
  const testRepoDict = getTestRepoDict(testContext);
  appendToEveryFile(testRepoDict, "staged");
  runGit(testRepoDict, "add", "--all");
  appendToEveryFile(testRepoDict, "changed");
  assertOnlyNormalFilesSent(testRepoDict, "changed");
});

test("run from a subfolder, secret files anywhere in the repo never reach curl, and new files above it aren't sent", (testContext) => {
  const testRepoDict = getTestRepoDict(testContext);
  appendToEveryFile(testRepoDict, "committed");
  commitAll(testRepoDict);
  appendToEveryFile(testRepoDict, "changed");
  for (const filePathString of ["new_above.js", "sub/new_below.js", "sub/.env.test"]) {
    writeFileSync(join(testRepoDict.repoPathString, filePathString), `<${filePathString}>\n`);
  }
  const sentString = assertOnlyNormalFilesSent(testRepoDict, "changed", "sub");
  assert.deepEqual(["<new_above.js>", "<sub/new_below.js>", "<sub/.env.test>"].map((lineString) => sentString.includes(lineString)), [false, true, false]);
});

test("curl is not called when only secret files changed", (testContext) => {
  const testRepoDict = getTestRepoDict(testContext);
  writeFileSync(join(testRepoDict.repoPathString, ".env"), "FAKE_SECRET=fake\n");
  assert.equal(runHook(testRepoDict).status, 0);
  assert.equal(existsSync(testRepoDict.sentPathString), false);
});

test("the review token goes along as one header, and only when TBC_TOKEN is set", (testContext) => {
  const testRepoDict = getTestRepoDict(testContext);
  writeFileSync(join(testRepoDict.repoPathString, "normal.js"), "changed\n");
  const getArgumentList = (tokenString) => {
    assert.equal(runHook({ ...testRepoDict, environmentDict: { ...testRepoDict.environmentDict, TBC_TOKEN: tokenString } }).status, 2);
    return readFileSync(`${testRepoDict.sentPathString}.arguments`, "utf8").split("\n");
  };
  assert.ok(getArgumentList("tbc_test").includes("Authorization: Bearer tbc_test"));
  assert.ok(!getArgumentList("").some((argumentString) => argumentString.includes("Authorization")));
});

function getTestRepoDict(testContext) {
  const testPathString = mkdtempSync(join(tmpdir(), "torah_review_hook_"));
  testContext.after(() => rmSync(testPathString, { recursive: true, force: true }));
  const [repoPathString, stubPathString, sentPathString] = ["repo", "stub", "sent.txt"].map((nameString) => join(testPathString, nameString));
  mkdirSync(repoPathString);
  mkdirSync(stubPathString);
  writeFileSync(join(stubPathString, "curl"), '#!/bin/sh\ncat > "$SENT_PATH_STRING"\nprintf "%s\\n" "$@" > "$SENT_PATH_STRING.arguments"\necho "stub finding"\n', { mode: 0o755 });
  const environmentDict = { ...process.env, PATH: `${stubPathString}${delimiter}${process.env.PATH}`, SENT_PATH_STRING: sentPathString, TBC_TOKEN: "",
    GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const testRepoDict = { repoPathString, sentPathString, environmentDict };
  runGit(testRepoDict, "init", "--quiet");
  return testRepoDict;
}

function appendToEveryFile({ repoPathString }, stageString) {
  for (const filePathString of getFilePathList([...SECRET_FILE_NAME_LIST, ...NORMAL_FILE_NAME_LIST])) {
    mkdirSync(dirname(join(repoPathString, filePathString)), { recursive: true });
    appendFileSync(join(repoPathString, filePathString), `${getFakeLineString(filePathString, stageString)}\n`);
  }
}

function assertOnlyNormalFilesSent(testRepoDict, stageString, folderNameString = "") {
  const hookResult = runHook(testRepoDict, folderNameString);
  assert.deepEqual([hookResult.status, hookResult.stderr], [2, "stub finding\n"]);
  const sentString = readFileSync(testRepoDict.sentPathString, "utf8");
  for (const filePathString of getFilePathList(SECRET_FILE_NAME_LIST)) assert.ok(!sentString.includes(`<${filePathString}>`), `${filePathString} was sent`);
  for (const filePathString of getFilePathList(NORMAL_FILE_NAME_LIST)) {
    assert.ok(sentString.includes(`+${getFakeLineString(filePathString, stageString)}`), `${filePathString} was not sent`);
  }
  return sentString;
}

function runHook({ repoPathString, environmentDict }, folderNameString = "") {
  return spawnSync("sh", [HOOK_PATH_STRING], { cwd: join(repoPathString, folderNameString), env: environmentDict, input: "{}", encoding: "utf8" });
}

function commitAll(testRepoDict) {
  runGit(testRepoDict, "add", "--all");
  runGit(testRepoDict, "-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "--quiet", "--allow-empty", "--message", "test");
}

function runGit({ repoPathString, environmentDict }, ...argumentList) {
  execFileSync("git", argumentList, { cwd: repoPathString, env: environmentDict });
}

function getFilePathList(fileNameList) {
  return FOLDER_NAME_LIST.flatMap((folderNameString) => fileNameList.map((fileNameString) => join(folderNameString, fileNameString)));
}

function getFakeLineString(filePathString, stageString) {
  return `FAKE_VALUE=<${filePathString}> ${stageString}`;
}
