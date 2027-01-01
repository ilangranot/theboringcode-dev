// A commit that GitHub makes and signs for the owner, so projects that refuse unsigned commits take it, and no signing key lies on this Mac. It carries the address from the owner's GitHub settings, the private no-reply one.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getCommandOutputString } from "../shared/shell_command.mjs";

const COMMIT_MUTATION_STRING = "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { tree { oid } signature { isValid } } } }";
const DELETED_STATUS_STRING = "D";
const FILE_MODE_PREFIX_STRING = "100";

/**
 * Puts a change on a branch of the fork as one signed commit; a branch of that name is replaced.
 *
 * @param {object} commitDict
 * @param {string} commitDict.directoryString a clone of the project, with the base commit checked out
 * @param {string} commitDict.forkFullNameString the owner's fork, "owner/name"
 * @param {string} commitDict.branchString the branch's name
 * @param {string} commitDict.baseShaString the commit the change was made on
 * @param {string} commitDict.diffString the change
 * @param {string} commitDict.messageString the commit's message, one line
 * @returns {Promise<void>}
 * @throws {Error} if the change doesn't apply or holds a link or a submodule, or GitHub's commit isn't signed or isn't exactly the change
 */
export async function addSignedCommit({ directoryString, forkFullNameString, branchString, baseShaString, diffString, messageString }) {
  await getGitOutputString(directoryString, ["apply", "--index", "-"], diffString);
  const fileChangeDict = await getFileChangeDict(directoryString);
  // The project's own hooks are someone else's code, so they don't run on this Mac.
  await getGitOutputString(directoryString, ["-c", "core.hooksPath=/dev/null", "push", "-q", "--force", `https://github.com/${forkFullNameString}.git`, `${baseShaString}:refs/heads/${branchString}`]);
  const commitInputDict = { branch: { repositoryNameWithOwner: forkFullNameString, branchName: branchString }, expectedHeadOid: baseShaString, message: { headline: messageString }, fileChanges: fileChangeDict };
  const answerString = await getCommandOutputString("gh", ["api", "graphql", "--input", "-"], { inputString: JSON.stringify({ query: COMMIT_MUTATION_STRING, variables: { input: commitInputDict } }) });
  const { tree, signature } = JSON.parse(answerString).data.createCommitOnBranch.commit;
  if (!signature?.isValid) throw new Error(`GitHub didn't sign the commit on ${forkFullNameString} ${branchString}.`);
  // GitHub can't set a file's mode this way, for one.
  if (tree.oid !== (await getGitOutputString(directoryString, ["write-tree"])).trim()) throw new Error(`GitHub's commit on ${forkFullNameString} ${branchString} isn't exactly the change.`);
}

async function getFileChangeDict(directoryString) {
  const changeDictList = await getChangeDictList(directoryString);
  const isDeleted = ({ statusString }) => statusString === DELETED_STATUS_STRING;
  return { deletions: changeDictList.filter(isDeleted).map(({ pathString }) => ({ path: pathString })),
    additions: await Promise.all(changeDictList.filter((changeDict) => !isDeleted(changeDict)).map((changeDict) => getAdditionDict(directoryString, changeDict))) };
}

async function getChangeDictList(directoryString) {
  const changeDictList = [];
  const fieldStringList = (await getGitOutputString(directoryString, ["diff", "--cached", "--raw", "--no-renames", "-z"])).split("\0").slice(0, -1);
  // git prints each change as two fields: what happened to the file, then its path.
  while (fieldStringList.length) {
    const [modeAndStatusString, pathString] = fieldStringList.splice(0, 2);
    const [, newModeString, , , statusString] = modeAndStatusString.split(" ");
    changeDictList.push({ newModeString, statusString, pathString });
  }
  return changeDictList;
}

async function getAdditionDict(directoryString, { newModeString, pathString }) {
  // A link could point at a file of this Mac, whose contents would then be published.
  if (!newModeString.startsWith(FILE_MODE_PREFIX_STRING)) throw new Error(`${pathString} is a link or a submodule, which is never sent.`);
  return { path: pathString, contents: await readFile(join(directoryString, pathString), "base64") };
}

function getGitOutputString(directoryString, argumentList, inputString) {
  return getCommandOutputString("git", ["-C", directoryString, ...argumentList], { inputString });
}
