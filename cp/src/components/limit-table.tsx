import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getDollarString } from "@/lib/panel-format"
import type { Overview } from "@/lib/panel-types"

const CONTROL_FILE_URL_STRING = "https://github.com/ilangranot/theboringcode-dev/blob/develop/contributions.json"

/**
 * contributions.json as it is deployed, next to what is used of it.
 *
 * @param props.overview the panel's data
 */
export function LimitTable({ overview: { settingDict, spendDict } }: { overview: Overview }) {
  const limitList: [string, string, string][] = [
    ["Agents may run", settingDict.isOn ? "Yes" : "No", spendDict.isPaused ? "Paused here" : "Not paused"],
    ["Dollars in total", getDollarString(settingDict.maxTotalDollarNumber), `${getDollarString(spendDict.totalDollarNumber)} spent`],
    ["Dollars a day", getDollarString(settingDict.maxDailyDollarNumber), `${getDollarString(spendDict.dailyDollarNumber)} today`],
    ["Dollars a session", getDollarString(settingDict.maxSessionDollarNumber), "Two sessions per issue"],
    ["Sessions a day", String(settingDict.maxDailySessionInteger), `${spendDict.dailySessionInteger} today`],
    ["Sessions at once", String(settingDict.maxParallelSessionInteger), `${spendDict.runningSessionInteger} running`],
    ["Minutes for the agent", String(settingDict.maxSessionMinuteInteger), "Installing and testing come on top"],
    ["Open pull requests a repo", String(settingDict.maxOpenPullRequestInteger), "So no maintainer gets a flood"],
    ["Projects a search reads", String(settingDict.maxSuggestionCheckInteger), `${settingDict.suggestedLanguageString}, ${settingDict.minSuggestedStarInteger.toLocaleString("en-US")} stars or more`],
    ["Model that writes the code", settingDict.agentModelString, `Effort: ${settingDict.agentEffortString}`],
    ["Model for its small side jobs", settingDict.helperModelString, ""],
    ["Model that compares the two", settingDict.judgeModelString, `Effort: ${settingDict.judgeEffortString}`],
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle>contributions.json</CardTitle>
        <CardDescription>The control file. Limits change only there, through a reviewed pull request, so nobody can raise the spend from this page. A day is a UTC day.</CardDescription>
        <CardAction><Button asChild size="sm" variant="outline"><a href={CONTROL_FILE_URL_STRING} target="_blank" rel="noreferrer">Open the file</a></Button></CardAction>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader><TableRow><TableHead>Setting</TableHead><TableHead>Limit</TableHead><TableHead>Now</TableHead></TableRow></TableHeader>
          <TableBody>{limitList.map(([labelString, limitString, nowString]) => <TableRow key={labelString}><TableCell>{labelString}</TableCell><TableCell className="font-medium tabular-nums">{limitString}</TableCell><TableCell className="text-muted-foreground">{nowString}</TableCell></TableRow>)}</TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
