import { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { getIssueList, sendChange } from "@/lib/panel-api"
import type { ChangeRunner, Contribution, Issue, RepositoryRow } from "@/lib/panel-types"

type IssueSheetProps = { repositoryRow: RepositoryRow | null; contributionList: Contribution[]; onClose: () => void; onChange: ChangeRunner }

/**
 * A repo's open, unassigned GitHub issues without a linked pull request; starting one queues both sessions.
 *
 * @param props.repositoryRow the repo; null closes the sheet
 * @param props.contributionList the contributions, newest first
 * @param props.onClose called when it closes
 * @param props.onChange runs a change and reloads
 */
export function IssueSheet({ repositoryRow, contributionList, onClose, onChange }: IssueSheetProps) {
  const [issueList, setIssueList] = useState<Issue[] | null>(null)
  const [errorString, setErrorString] = useState("")
  const [searchString, setSearchString] = useState("")
  const fullNameString = repositoryRow?.full_name
  useEffect(() => {
    if (fullNameString) getIssueList(fullNameString).then(setIssueList, (loadError: Error) => setErrorString(loadError.message))
  }, [fullNameString])
  const isStarted = (issue: Issue) => contributionList.some((contribution) => contribution.repository_id === repositoryRow?.id && contribution.issue_number === issue.number && contribution.status !== "stopped" && contribution.status !== "failed")
  const shownIssueList = issueList?.filter((issue) => `${issue.title} ${issue.labels.map(({ name }) => name).join(" ")}`.toLowerCase().includes(searchString.toLowerCase()))
  return (
    <Sheet open={Boolean(repositoryRow)} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <SheetHeader className="pr-12"><SheetTitle>Pick an issue of {fullNameString}</SheetTitle><SheetDescription>Open, nobody assigned, no pull request yet, newest first; checked again when you start one. Starting one runs two sessions: with TBC and without.</SheetDescription></SheetHeader>
        <div className="px-4"><Input aria-label="Search titles and labels" placeholder="Search titles and labels, e.g. good first issue" value={searchString} onChange={(changeEvent) => setSearchString(changeEvent.target.value)} /></div>
        <div className="flex-1 overflow-y-auto px-4 pb-4">
          {errorString && <p role="alert" className="text-destructive">{errorString}</p>}
          {!issueList && !errorString && <p className="text-muted-foreground">Loading…</p>}
          {shownIssueList?.length === 0 && <p className="text-muted-foreground">No such issue.</p>}
          <ul className="divide-y">
            {repositoryRow && shownIssueList?.map((issue) => (
              <li key={issue.number} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <a className="font-medium hover:underline" href={issue.html_url} target="_blank" rel="noreferrer">{issue.title}</a>
                  <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">#{issue.number} · {issue.comments} comments {issue.labels.map(({ name }) => <Badge key={name} variant="secondary">{name}</Badge>)}</div>
                </div>
                <Button size="sm" variant="outline" disabled={isStarted(issue)} onClick={() => onChange("Queued. A runner picks it up within about half an hour.", () => sendChange("POST", "/contribution", { repositoryIdInteger: repositoryRow.id, issueInteger: issue.number, issueTitleString: issue.title }))}>{isStarted(issue) ? "Started" : "Start"}</Button>
              </li>
            ))}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  )
}
