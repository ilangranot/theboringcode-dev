// Whether an issue is still free. The site asks before it starts one, and scripts/contributions/send_approved.mjs again right before it sends a pull request.

const PULL_REQUEST_FIELD_STRING = "url state author { login }";
/** What a GraphQL query must ask of an issue for getTakenReasonString. */
export const WORK_FIELD_STRING = `state assignees(first: 1) { totalCount } closedByPullRequestsReferences(first: 10) { nodes { ${PULL_REQUEST_FIELD_STRING} } }
  timelineItems(itemTypes: [CROSS_REFERENCED_EVENT], last: 50) { nodes { ... on CrossReferencedEvent { isCrossRepository source { ... on PullRequest { ${PULL_REQUEST_FIELD_STRING} } } } } }`;

/**
 * Says why an issue isn't free: it is closed, somebody is assigned, or somebody else's pull request that isn't closed is linked to it, or mentions it in the issue's own repo. Other repos mention issues they don't fix.
 *
 * @param {object} issueDict the issue, with WORK_FIELD_STRING's fields
 * @param {string} [ownLoginString] our own GitHub account, whose pull requests don't count
 * @returns {string} the reason in plain words, or "" when it is free
 */
export function getTakenReasonString({ state: stateString, assignees: assigneeDict, closedByPullRequestsReferences: linkedDict, timelineItems: timelineDict }, ownLoginString) {
  if (stateString !== "OPEN") return "The issue is closed.";
  if (assigneeDict.totalCount) return "Somebody is assigned to it.";
  const pullRequestDictList = [...linkedDict.nodes, ...timelineDict.nodes.filter(({ isCrossRepository }) => !isCrossRepository).map(({ source }) => source)];
  const otherPullRequestDict = pullRequestDictList.find((sourceDict) => sourceDict?.url && sourceDict.state !== "CLOSED" && !(ownLoginString && sourceDict.author?.login === ownLoginString));
  return otherPullRequestDict ? `Somebody else already has a pull request for it: ${otherPullRequestDict.url}` : "";
}
