import { useEffect, useState } from "react"

import { DiffView } from "@/components/diff-view"
import { SessionCard } from "@/components/session-card"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getDiffByArmDict, sendChange } from "@/lib/panel-api"
import { type Arm, type ChangeRunner, type Contribution, type Overview } from "@/lib/panel-types"

const ARM_LIST: Arm[] = ["with_tbc", "without_tbc"]
const CHANGE_LABEL_DICT: Record<Arm, string> = { with_tbc: "Change with TBC", without_tbc: "Change without TBC" }

type ContributionSheetProps = { overview: Overview; contributionIdInteger: number | null; onClose: () => void; onChange: ChangeRunner }

/**
 * One contribution up close: both sessions, the judge's reason, both changes, and the decision.
 *
 * @param props.overview the panel's data
 * @param props.contributionIdInteger the contribution to show; null for none
 * @param props.onClose called when it closes
 * @param props.onChange runs a change and reloads
 */
export function ContributionSheet({ overview, contributionIdInteger, onClose, onChange }: ContributionSheetProps) {
  const openContribution = overview.contributionList.find(({ id }) => id === contributionIdInteger)
  const fullNameString = overview.repositoryRowList.find(({ id }) => id === openContribution?.repository_id)?.full_name
  const sendDecision = (isApproved: boolean) => onChange(isApproved ? "Approved. The pull request is sent at the next run." : "Rejected. Nothing is sent.", () => sendChange("POST", "/decision", { contributionIdInteger, isApproved }))
  return (
    <Sheet open={Boolean(openContribution)} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-5xl">
        {openContribution && (
          <>
            <SheetHeader className="pr-12">
              <SheetTitle>{openContribution.issue_title}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-2">
                <a className="underline underline-offset-4" href={`https://github.com/${fullNameString}/issues/${openContribution.issue_number}`} target="_blank" rel="noreferrer">{fullNameString} #{openContribution.issue_number}</a>
                <StatusBadge statusString={openContribution.status} />
                {openContribution.pull_request_url && <a className="underline underline-offset-4" href={openContribution.pull_request_url} target="_blank" rel="noreferrer">Pull request</a>}
              </SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
              <div className="grid gap-4 md:grid-cols-2">
                {openContribution.sessionList.map((sessionRow) => <SessionCard key={sessionRow.id} sessionRow={sessionRow} scoreInteger={sessionRow.arm === "with_tbc" ? openContribution.judge_score_with_tbc : openContribution.judge_score_without_tbc} />)}
              </div>
              {openContribution.judge_reason && <div className="rounded-lg border p-4"><h3 className="font-medium">Blind comparison</h3><p className="mt-1 text-muted-foreground">{openContribution.judge_reason}</p></div>}
              <ContributionDiffs key={`${openContribution.id} ${openContribution.status}`} contributionIdInteger={openContribution.id} />
            </div>
            <ContributionActions contribution={openContribution} isOwner={overview.isOwner} onDecide={sendDecision} onStop={() => onChange("Stopped.", () => sendChange("POST", "/stop", { contributionIdInteger }))} />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function ContributionDiffs({ contributionIdInteger }: { contributionIdInteger: number }) {
  const [diffByArmDict, setDiffByArmDict] = useState<Partial<Record<Arm, string>>>({})
  const [errorString, setErrorString] = useState("")
  useEffect(() => {
    getDiffByArmDict(contributionIdInteger).then(setDiffByArmDict, (loadError: Error) => setErrorString(loadError.message))
  }, [contributionIdInteger])
  if (errorString) return <p role="alert" className="text-destructive">{errorString}</p>
  return (
    <Tabs defaultValue="with_tbc" className="pb-4">
      <TabsList>{ARM_LIST.map((arm) => <TabsTrigger key={arm} value={arm}>{CHANGE_LABEL_DICT[arm]}</TabsTrigger>)}</TabsList>
      {ARM_LIST.map((arm) => <TabsContent key={arm} value={arm}><DiffView diffString={diffByArmDict[arm] ?? ""} /></TabsContent>)}
    </Tabs>
  )
}

function ContributionActions({ contribution, isOwner, onDecide, onStop }: { contribution: Contribution; isOwner: boolean; onDecide: (isApproved: boolean) => void; onStop: () => void }) {
  if (["queued", "running"].includes(contribution.status)) return <SheetFooter className="border-t sm:flex-row"><Button variant="destructive" onClick={onStop}>Stop both sessions</Button></SheetFooter>
  if (contribution.status !== "ready") return null
  if (!isOwner) return <SheetFooter className="border-t text-muted-foreground">Only the owner decides: the pull request comes from their GitHub account.</SheetFooter>
  return (
    <SheetFooter className="border-t sm:flex-row sm:items-center">
      <Button onClick={() => onDecide(true)}>Approve for a pull request</Button>
      <Button variant="outline" onClick={() => onDecide(false)}>Reject</Button>
      <p className="text-muted-foreground">Approving sends the change made with TBC, from your GitHub account, and says that you read it.</p>
    </SheetFooter>
  )
}
