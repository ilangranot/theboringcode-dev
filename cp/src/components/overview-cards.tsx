import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { getDollarString } from "@/lib/panel-format"
import type { Arm, Overview } from "@/lib/panel-types"

// Below this many compared issues, a lead can easily be luck.
const MIN_JUDGED_CONTRIBUTION_INTEGER = 20

/**
 * The four numbers that answer "does TBC make Claude's code better?", and what it costs to find out.
 *
 * @param props.overview the panel's data
 */
export function OverviewCards({ overview }: { overview: Overview }) {
  const { contributionList, spendDict, settingDict } = overview
  const judgedContributionList = contributionList.filter((contribution) => contribution.judge_score_with_tbc !== null)
  const tbcPreferredInteger = judgedContributionList.filter((contribution) => contribution.preferred_arm === "with_tbc").length
  const tieInteger = judgedContributionList.filter((contribution) => contribution.preferred_arm === "tie").length
  const getStatusCountInteger = (statusString: string) => contributionList.filter((contribution) => contribution.status === statusString).length
  const cardList = [
    { labelString: "Blind judge prefers TBC", valueString: `${tbcPreferredInteger} of ${judgedContributionList.length}`, detailString: `Ties: ${tieInteger}.${judgedContributionList.length < MIN_JUDGED_CONTRIBUTION_INTEGER ? " Too few yet to prove anything." : ""}` },
    { labelString: "Tests pass after the change", valueString: `${getPassString(overview, "with_tbc")} with TBC`, detailString: `${getPassString(overview, "without_tbc")} without TBC` },
    { labelString: "Merged by maintainers", valueString: String(getStatusCountInteger("merged")), detailString: `${getStatusCountInteger("submitted")} open, ${getStatusCountInteger("closed")} closed without merging` },
    { labelString: "Spent today", valueString: getDollarString(spendDict.dailyDollarNumber), detailString: `${getDollarString(spendDict.totalDollarNumber)} of ${getDollarString(settingDict.maxTotalDollarNumber)} in total` },
  ]
  return (
    <div className="grid grid-cols-1 gap-4 *:data-[slot=card]:bg-gradient-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      {cardList.map(({ labelString, valueString, detailString }) => (
        <Card key={labelString}>
          <CardHeader><CardDescription>{labelString}</CardDescription><CardTitle className="text-2xl font-semibold tabular-nums">{valueString}</CardTitle></CardHeader>
          <CardFooter className="text-sm text-muted-foreground">{detailString}</CardFooter>
        </Card>
      ))}
    </div>
  )
}

function getPassString({ contributionList }: Overview, arm: Arm): string {
  const finishedSessionRowList = contributionList.flatMap((contribution) => contribution.sessionList).filter((sessionRow) => sessionRow.arm === arm && sessionRow.status === "finished")
  return `${finishedSessionRowList.filter((sessionRow) => sessionRow.test_after === "passed").length} of ${finishedSessionRowList.length}`
}
