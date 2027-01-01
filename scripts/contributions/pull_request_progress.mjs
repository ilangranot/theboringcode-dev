// How far a pull request we sent has come: what the maintainers said, and how the project's checks went.
const MAINTAINER_ASSOCIATION_LIST = ["OWNER", "MEMBER", "COLLABORATOR"];
const PASSED_RESULT_LIST = ["SUCCESS", "NEUTRAL", "SKIPPED"];
const PENDING_RESULT_LIST = ["PENDING", "EXPECTED", ""];
const MAX_REPLY_LENGTH_INTEGER = 500;

/** The fields of `gh pr view --json` that getProgressDict reads. */
export const PROGRESS_FIELD_STRING = "state,mergeable,latestReviews,comments,statusCheckRollup";

/**
 * Sums up a pull request for /cp.
 *
 * @param {object} pullRequestDict what gh pr view answers for PROGRESS_FIELD_STRING
 * @returns {{reviewString: string, passedCheckInteger: number, pendingCheckInteger: number, failedCheckNameStringList: string[], isConflicting: boolean, replyInteger: number, lastReplyDict: {authorString: string, textString: string}|null}} reviewString is "approved", "changes_requested" or "waiting"; only maintainers' reviews and replies count
 */
export function getProgressDict({ mergeable: mergeableString, latestReviews: reviewDictList, comments: commentDictList, statusCheckRollup: checkDictList }) {
  const maintainerReviewDictList = reviewDictList.filter(isByMaintainer);
  const replyDictList = [...commentDictList, ...maintainerReviewDictList].filter((replyDict) => isByMaintainer(replyDict) && replyDict.body)
    .sort((firstReplyDict, secondReplyDict) => getSentAtString(firstReplyDict).localeCompare(getSentAtString(secondReplyDict)));
  const failedCheckDictList = checkDictList.filter((checkDict) => ![...PASSED_RESULT_LIST, ...PENDING_RESULT_LIST].includes(getCheckResultString(checkDict)));
  return {
    reviewString: getReviewString(maintainerReviewDictList.map(({ state: stateString }) => stateString)),
    passedCheckInteger: checkDictList.filter((checkDict) => PASSED_RESULT_LIST.includes(getCheckResultString(checkDict))).length,
    pendingCheckInteger: checkDictList.filter((checkDict) => PENDING_RESULT_LIST.includes(getCheckResultString(checkDict))).length,
    failedCheckNameStringList: failedCheckDictList.map(({ name: nameString, context: contextString }) => nameString ?? contextString),
    isConflicting: mergeableString === "CONFLICTING",
    replyInteger: replyDictList.length,
    lastReplyDict: replyDictList.length ? { authorString: replyDictList.at(-1).author.login, textString: replyDictList.at(-1).body.slice(0, MAX_REPLY_LENGTH_INTEGER) } : null,
  };
}

function isByMaintainer({ authorAssociation: associationString }) {
  return MAINTAINER_ASSOCIATION_LIST.includes(associationString);
}

function getReviewString(reviewStateStringList) {
  if (reviewStateStringList.includes("CHANGES_REQUESTED")) return "changes_requested";
  return reviewStateStringList.includes("APPROVED") ? "approved" : "waiting";
}

// GitHub Actions' checks have a conclusion, empty until they finish; other services have a state.
function getCheckResultString({ conclusion: conclusionString, state: stateString }) {
  return conclusionString ?? stateString ?? "";
}

function getSentAtString({ createdAt: createdAtString, submittedAt: submittedAtString }) {
  return createdAtString ?? submittedAtString ?? "";
}
