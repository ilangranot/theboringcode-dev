// What people wrote on a pull request: in comments, in reviews and on its lines.
import { getCommandOutputString } from "../shared/shell_command.mjs";

// GitHub calls a maintainer whose membership is private a contributor.
const PROJECT_ASSOCIATION_LIST = ["OWNER", "MEMBER", "COLLABORATOR", "CONTRIBUTOR"];
const MAX_MESSAGE_LENGTH_INTEGER = 4000;

/**
 * Reads what the project's people and we wrote on a pull request; strangers and bots are left out.
 *
 * @param {string} pullRequestUrlString its address on GitHub
 * @param {string} loginString our GitHub login
 * @returns {Promise<{authorString: string, textString: string, sentAtString: string, pathString: string|null, isOurs: boolean}[]>} the messages, oldest first; pathString is the file a message is about
 * @throws {Error} if GitHub refuses
 */
export async function getMessageDictList(pullRequestUrlString, loginString) {
  const [ownerString, nameString, , numberString] = new URL(pullRequestUrlString).pathname.slice(1).split("/");
  const pathStringList = [`issues/${numberString}/comments`, `pulls/${numberString}/reviews`, `pulls/${numberString}/comments`];
  const commentDictListList = await Promise.all(pathStringList.map((pathString) => getCommentDictList(`repos/${ownerString}/${nameString}/${pathString}`)));
  return commentDictListList.flat().filter((commentDict) => commentDict.body?.trim() && (commentDict.user?.login === loginString || isFromProject(commentDict))).map((commentDict) => getMessageDict(commentDict, loginString))
    .sort((firstMessageDict, secondMessageDict) => firstMessageDict.sentAtString.localeCompare(secondMessageDict.sentAtString));
}

/**
 * Finds the messages that wait for our answer.
 *
 * @param {object[]} messageDictList what getMessageDictList returned
 * @returns {object[]} the project's messages since our last one, oldest first
 */
export function getUnansweredMessageDictList(messageDictList) {
  return messageDictList.slice(messageDictList.findLastIndex(({ isOurs }) => isOurs) + 1);
}

async function getCommentDictList(pathString) {
  return JSON.parse(await getCommandOutputString("gh", ["api", "--paginate", "--slurp", `${pathString}?per_page=100`])).flat();
}

function getMessageDict({ user: userDict, body: bodyString, created_at: createdAtString, submitted_at: submittedAtString, path: pathString = null }, loginString) {
  return { authorString: userDict?.login ?? "ghost", textString: bodyString.trim().slice(0, MAX_MESSAGE_LENGTH_INTEGER), sentAtString: createdAtString ?? submittedAtString ?? "", pathString, isOurs: userDict?.login === loginString };
}

function isFromProject({ user: userDict, author_association: associationString }) {
  return userDict?.type !== "Bot" && PROJECT_ASSOCIATION_LIST.includes(associationString);
}
