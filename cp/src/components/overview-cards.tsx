// The four numbers that answer "does TBC make Claude's code better?", and what it costs to find out.
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { getDollarString } from "@/lib/panel-format"
import type { Arm, Overview } from "@/lib/panel-types"

// Below this many compared issues, a lead can easily be luck.
const PROOF_INTEGER = 20

export function OverviewCards({ overview }: { overview: Overview }) {
  const { contributionList, spendDict, settingDict } = overview
  const judgedList = contributionList.filter((contribution) => contribution.judge_score_with_tbc !== null)
  const preferredInteger = judgedList.filter((contribution) => contribution.preferred_arm === "with_tbc").length
  const tieInteger = judgedList.filter((contribution) => contribution.preferred_arm === "tie").length
  const countByStatus = (statusString: string) => contributionList.filter((contribution) => contribution.status === statusString).length
  const cardList = [
    { label: "Blind judge prefers TBC", value: `${preferredInteger} of ${judgedList.length}`, detail: `Ties: ${tieInteger}.${judgedList.length < PROOF_INTEGER ? " Too few yet to prove anything." : ""}` },
    { label: "Tests pass after the change", value: `${getPassString(overview, "with_tbc")} with TBC`, detail: `${getPassString(overview, "without_tbc")} without TBC` },
    { label: "Merged by maintainers", value: String(countByStatus("merged")), detail: `${countByStatus("submitted")} open, ${countByStatus("closed")} closed without merging` },
    { label: "Spent today", value: getDollarString(spendDict.dailyDollarNumber), detail: `${getDollarString(spendDict.totalDollarNumber)} of ${getDollarString(settingDict.maxTotalDollarNumber)} in total` },
  ]
  return (
    <div className="grid grid-cols-1 gap-4 *:data-[slot=card]:bg-gradient-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      {cardList.map(({ label, value, detail }) => (
        <Card key={label}>
          <CardHeader><CardDescription>{label}</CardDescription><CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle></CardHeader>
          <CardFooter className="text-sm text-muted-foreground">{detail}</CardFooter>
        </Card>
      ))}
    </div>
  )
}

function getPassString({ contributionList }: Overview, arm: Arm): string {
  const testedList = contributionList.flatMap((contribution) => contribution.sessionList).filter((sessionRow) => sessionRow.arm === arm && sessionRow.status === "finished")
  return `${testedList.filter((sessionRow) => sessionRow.test_after === "passed").length} of ${testedList.length}`
}
