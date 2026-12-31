import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { ARM_LABEL_DICT, type Contribution } from "@/lib/panel-types"

const MAX_SHOWN_CONTRIBUTION_INTEGER = 20
const CHART_CONFIG = { with_tbc: { label: ARM_LABEL_DICT.with_tbc, color: "var(--with-tbc)" }, without_tbc: { label: ARM_LABEL_DICT.without_tbc, color: "var(--without-tbc)" } } satisfies ChartConfig

/**
 * The judge's two scores for each compared issue, side by side.
 *
 * @param props.contributionList the contributions, newest first
 */
export function ScoreChart({ contributionList }: { contributionList: Contribution[] }) {
  const scoreList = contributionList.filter((contribution) => contribution.judge_score_with_tbc !== null).slice(0, MAX_SHOWN_CONTRIBUTION_INTEGER).reverse()
    .map((contribution) => ({ issue: `#${contribution.issue_number}`, with_tbc: contribution.judge_score_with_tbc, without_tbc: contribution.judge_score_without_tbc }))
  return (
    <Card>
      <CardHeader><CardTitle>Judge's score per issue</CardTitle><CardDescription>From 1, would close it, to 10, would merge as is. The judge doesn't know which change had TBC.</CardDescription></CardHeader>
      <CardContent>
        {scoreList.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No issue has been compared yet.</p> : (
          <ChartContainer config={CHART_CONFIG} className="aspect-auto h-60 w-full">
            <BarChart data={scoreList} barGap={2} maxBarSize={28}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="issue" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis domain={[0, 10]} ticks={[0, 5, 10]} tickLine={false} axisLine={false} width={24} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="with_tbc" fill="var(--color-with_tbc)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="without_tbc" fill="var(--color-without_tbc)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
