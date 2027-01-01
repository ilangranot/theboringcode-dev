import { AnswerForm } from "@/components/answer-form"
import { ComparisonRubric } from "@/components/comparison-rubric"
import { ContributionDiffs } from "@/components/contribution-diffs"
import { DecisionButtons } from "@/components/decision-buttons"
import { LessonForm } from "@/components/lesson-form"
import { PullRequestCard } from "@/components/pull-request-card"
import { SessionCard } from "@/components/session-card"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { sendChange } from "@/lib/panel-api"
import type { ChangeRunner, Contribution, Overview } from "@/lib/panel-types"

type ContributionSheetProps = { overview: Overview; contributionIdInteger: number | null; onClose: () => void; onChange: ChangeRunner }

/**
 * One contribution up close: its pull request and the answer to it, both sessions, the judge's rubric, the rule it teaches, both changes, and the decision.
 *
 * @param props.overview the panel's data
 * @param props.contributionIdInteger the contribution to show; null for none
 * @param props.onClose called when it closes
 * @param props.onChange runs a change and reloads
 */
export function ContributionSheet({ overview, contributionIdInteger, onClose, onChange }: ContributionSheetProps) {
  const openContribution = overview.contributionList.find(({ id }) => id === contributionIdInteger)
  const fullNameString = overview.repositoryRowList.find(({ id }) => id === openContribution?.repository_id)?.full_name
  return (
    <Sheet open={Boolean(openContribution)} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-[min(96vw,110rem)]" onOpenAutoFocus={focusSheet}>
        {openContribution && (
          <>
            <SheetHeader className="pr-12">
              <SheetTitle>{openContribution.issue_title}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-2">
                <a className="underline underline-offset-4" href={`https://github.com/${fullNameString}/issues/${openContribution.issue_number}`} target="_blank" rel="noreferrer">{fullNameString} #{openContribution.issue_number}</a>
                <StatusBadge statusString={openContribution.status} />
              </SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
              <PullRequestCard contribution={openContribution} />
              {openContribution.answerRow && <AnswerForm key={`${openContribution.id} ${openContribution.answerRow.last_message_at} ${openContribution.answerRow.status}`} answerRow={openContribution.answerRow} isOwner={overview.isOwner} onChange={onChange} />}
              <div className="grid gap-4 md:grid-cols-2">
                {openContribution.sessionList.map((sessionRow) => <SessionCard key={sessionRow.id} sessionRow={sessionRow} scoreInteger={sessionRow.arm === "with_tbc" ? openContribution.judge_score_with_tbc : openContribution.judge_score_without_tbc} />)}
              </div>
              {openContribution.taken_reason && <p className="rounded-lg border p-4">Not sent: {openContribution.taken_reason}</p>}
              <ComparisonRubric contribution={openContribution} onChange={onChange} />
              {openContribution.lessonRow && <LessonForm key={`${openContribution.id} ${openContribution.lessonRow.status}`} lessonRow={openContribution.lessonRow} isOwner={overview.isOwner} onChange={onChange} />}
              <ContributionDiffs key={`${openContribution.id} ${openContribution.status}`} contributionIdInteger={openContribution.id} />
            </div>
            <ContributionActions contribution={openContribution} overview={overview} onChange={onChange} />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

// Without this the focus goes to the first field, which is far down, and the sheet opens scrolled.
function focusSheet(focusEvent: Event) {
  focusEvent.preventDefault()
  ;(focusEvent.currentTarget as HTMLElement).focus()
}

function ContributionActions({ contribution, overview, onChange }: { contribution: Contribution; overview: Overview; onChange: ChangeRunner }) {
  if (["queued", "running"].includes(contribution.status)) return <SheetFooter className="border-t sm:flex-row"><Button variant="destructive" onClick={() => onChange("Stopped.", () => sendChange("POST", "/stop", { contributionIdInteger: contribution.id }))}>Stop both sessions</Button></SheetFooter>
  if (contribution.status !== "ready") return null
  if (!overview.isOwner) return <SheetFooter className="border-t text-muted-foreground">Only the owner decides: the pull request comes from their GitHub account.</SheetFooter>
  return (
    <SheetFooter className="border-t sm:flex-row sm:items-center">
      <DecisionButtons contribution={contribution} isOwner={overview.isOwner} onChange={onChange} />
      <p className="text-muted-foreground">Sends the change made with TBC from your GitHub account, and says that AI wrote it and a person approved it.</p>
    </SheetFooter>
  )
}
