// Calls to the panel's own API and, straight from the admin's browser, to GitHub's public one.
import type { Arm, Issue, Overview } from "@/lib/panel-types"

/**
 * Loads everything the panel shows.
 *
 * @returns the overview
 * @throws {Error} with the API's own words when it refuses
 */
export async function getOverview(): Promise<Overview> {
  return (await getPanelResponse("GET", "")).json()
}

/**
 * Loads both diffs of a contribution.
 *
 * @param contributionIdInteger the contribution
 * @returns each arm's diff
 * @throws {Error} with the API's own words when it refuses
 */
export async function getDiffByArmDict(contributionIdInteger: number): Promise<Record<Arm, string>> {
  return (await (await getPanelResponse("GET", `/diffs?id=${contributionIdInteger}`)).json()).diffByArmDict
}

/**
 * Sends a change.
 *
 * @param methodString the HTTP method
 * @param pathString the path under /api/cp, e.g. "/stop"
 * @param bodyDict what the endpoint takes, e.g. { contributionIdInteger: 3 }
 * @throws {Error} with the API's own words when it refuses
 */
export async function sendChange(methodString: "POST" | "PUT", pathString: string, bodyDict: object): Promise<void> {
  await getPanelResponse(methodString, pathString, bodyDict)
}

/**
 * Lists a repo's 100 newest open issues that nobody works on: no assignee and no linked pull request.
 *
 * @param fullNameString the repo, "owner/name"
 * @returns the issues
 * @throws {Error} if GitHub refuses, e.g. after 10 calls in a minute
 */
export async function getIssueList(fullNameString: string): Promise<Issue[]> {
  const issueResponse = await fetch(`https://api.github.com/search/issues?per_page=100&sort=created&q=${encodeURIComponent(`repo:${fullNameString} is:issue is:open no:assignee -linked:pr`)}`)
  if (!issueResponse.ok) throw new Error(`GitHub answered ${issueResponse.status} for ${fullNameString}.`)
  return (await issueResponse.json()).items
}

/**
 * Queues an issue for both sessions, from the repo's newest commit.
 *
 * @param repositoryIdInteger the repo's id in the panel
 * @param fullNameString the repo, "owner/name"
 * @param issue the issue
 * @throws {Error} if GitHub or the panel refuses
 */
export async function startContribution(repositoryIdInteger: number, fullNameString: string, issue: Issue): Promise<void> {
  const commitResponse = await fetch(`https://api.github.com/repos/${fullNameString}/commits/HEAD`)
  if (!commitResponse.ok) throw new Error(`GitHub answered ${commitResponse.status} for ${fullNameString}.`)
  const { sha: baseShaString } = await commitResponse.json()
  await sendChange("POST", "/contribution", { repositoryIdInteger, issueInteger: issue.number, issueTitleString: issue.title, baseShaString })
}

async function getPanelResponse(methodString: string, pathString: string, bodyDict?: object): Promise<Response> {
  const panelResponse = await fetch(`/api/cp${pathString}`, { method: methodString, body: bodyDict && JSON.stringify(bodyDict) })
  if (!panelResponse.ok) throw new Error((await panelResponse.json().catch(() => ({}))).errorString ?? `The panel answered ${panelResponse.status}.`)
  return panelResponse
}
