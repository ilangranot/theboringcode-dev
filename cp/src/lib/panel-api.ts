// Calls to the panel's own API and, straight from the admin's browser, to GitHub's public one.
import type { Arm, Issue, Overview } from "@/lib/panel-types"

/** Loads everything the panel shows. Throws with the API's own words when it refuses. */
export async function getOverview(): Promise<Overview> {
  return (await getPanelResponse("GET", "")).json()
}

/** Loads both diffs of a contribution. */
export async function getDiffByArmDict(contributionIdInteger: number): Promise<Record<Arm, string>> {
  return (await (await getPanelResponse("GET", `/diffs?id=${contributionIdInteger}`)).json()).diffByArmDict
}

/** Sends a change, e.g. ("POST", "/stop", { contributionIdInteger: 3 }). Throws with the API's own words when it refuses. */
export async function sendChange(methodString: "POST" | "PUT", pathString: string, bodyDict: object): Promise<void> {
  await getPanelResponse(methodString, pathString, bodyDict)
}

/** Lists a repo's newest open issues that nobody has a pull request or an assignee for. */
export async function getIssueList(fullNameString: string): Promise<Issue[]> {
  const issueResponse = await fetch(`https://api.github.com/repos/${fullNameString}/issues?state=open&assignee=none&per_page=100`)
  if (!issueResponse.ok) throw new Error(`GitHub answered ${issueResponse.status} for ${fullNameString}.`)
  return ((await issueResponse.json()) as Issue[]).filter((issue) => !issue.pull_request)
}

/** Queues an issue for both sessions, from the repo's newest commit. */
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
