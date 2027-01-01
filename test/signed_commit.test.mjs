// The signed commit, with real git in a throwaway repo and a stand-in for GitHub.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, mock, test } from "node:test";

const { getCommandOutputString } = await import("../scripts/shared/shell_command.mjs");
const directoryString = mkdtempSync(join(tmpdir(), "signed-commit-test-"));
let commandStringList = [];
let commitInputDict = null;
let commitAnswerDict = {};
mock.module("../scripts/shared/shell_command.mjs", { namedExports: { getCommandOutputString: async (programString, argumentList, optionDict) => {
  commandStringList.push(`${programString} ${argumentList.join(" ")}`);
  if (argumentList.includes("push")) return "";
  if (programString === "git") return getCommandOutputString(programString, argumentList, optionDict);
  commitInputDict = JSON.parse(optionDict.inputString).variables.input;
  return JSON.stringify({ data: { createCommitOnBranch: { commit: { tree: { oid: getGitString("write-tree") }, signature: { isValid: true }, ...commitAnswerDict } } } });
} } });
const { addSignedCommit } = await import("../scripts/contributions/signed_commit.mjs");
after(() => rmSync(directoryString, { recursive: true, force: true }));

getGitString("init", "-q");
writeFileSync(join(directoryString, "kept.txt"), "old\n");
writeFileSync(join(directoryString, "gone.txt"), "bye\n");
getGitString("add", "-A");
getGitString("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "base");
const baseShaString = getGitString("rev-parse", "HEAD");

test("changed, new and deleted files go to GitHub on top of the base commit", async () => {
  await addCommit(() => {
    writeFileSync(join(directoryString, "kept.txt"), "new ✓\n");
    writeFileSync(join(directoryString, "a file.txt"), "hello\n");
    rmSync(join(directoryString, "gone.txt"));
  });
  const getTextString = (pathString) => Buffer.from(commitInputDict.fileChanges.additions.find(({ path }) => path === pathString).contents, "base64").toString();
  assert.deepEqual([getTextString("kept.txt"), getTextString("a file.txt"), commitInputDict.fileChanges.deletions], ["new ✓\n", "hello\n", [{ path: "gone.txt" }]]);
  assert.deepEqual([commitInputDict.expectedHeadOid, commitInputDict.message.headline, commitInputDict.branch], [baseShaString, "Fix it (#7)", { repositoryNameWithOwner: "owner/project", branchName: "fix" }]);
  assert.ok(commandStringList.some((commandString) => commandString.endsWith(`push -q --force https://github.com/owner/project.git ${baseShaString}:refs/heads/fix`)));
});

test("a commit that isn't signed, or isn't exactly the change, is an error", async () => {
  const changeFile = () => writeFileSync(join(directoryString, "kept.txt"), "new\n");
  commitAnswerDict = { signature: null };
  await assert.rejects(addCommit(changeFile), /didn't sign/);
  commitAnswerDict = { tree: { oid: "0".repeat(40) } };
  await assert.rejects(addCommit(changeFile), /isn't exactly the change/);
  commitAnswerDict = {};
});

test("a link is never read, and nothing reaches GitHub", async () => {
  await assert.rejects(addCommit(() => symlinkSync("/etc/hosts", join(directoryString, "link"))), /link is a link/);
  assert.ok(!commandStringList.some((commandString) => commandString.includes("push") || commandString.startsWith("gh")));
});

async function addCommit(changeFiles) {
  changeFiles();
  getGitString("add", "-A");
  const diffString = execFileSync("git", ["-C", directoryString, "diff", "--cached", "--binary"]).toString();
  getGitString("reset", "-q", "--hard", baseShaString);
  commandStringList = [];
  try {
    await addSignedCommit({ directoryString, forkFullNameString: "owner/project", branchString: "fix", baseShaString, diffString, messageString: "Fix it (#7)" });
  } finally {
    getGitString("reset", "-q", "--hard", baseShaString);
  }
}

function getGitString(...argumentList) {
  return execFileSync("git", ["-C", directoryString, ...argumentList]).toString().trim();
}
