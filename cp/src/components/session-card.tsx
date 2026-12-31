import { StatusBadge } from "@/components/status-badge"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getDollarString, getMinuteString, getTestString } from "@/lib/panel-format"
import { ARM_LABEL_DICT, type SessionRow } from "@/lib/panel-types"

/**
 * One session's facts: what it is doing or did, in numbers.
 *
 * @param props.sessionRow the session
 * @param props.scoreInteger the judge's score; null before the comparison
 */
export function SessionCard({ sessionRow, scoreInteger }: { sessionRow: SessionRow; scoreInteger: number | null }) {
  const factList: [string, string][] = [
    ["Judge's score", scoreInteger === null ? "–" : `${scoreInteger} of 10`],
    ["Tests, before → after", getTestString(sessionRow)],
    ["Lines", sessionRow.added_line_count === null ? "–" : `+${sessionRow.added_line_count} −${sessionRow.removed_line_count}`],
    ["Cost", getDollarString(sessionRow.microdollar / 1e6)],
    ["Tokens", `${sessionRow.token_count.toLocaleString("en-US")} in ${sessionRow.call_count} calls`],
    ["Time", getMinuteString(sessionRow)],
    ...(sessionRow.arm === "with_tbc" ? [["Calls to TBC", String(sessionRow.tbc_call_count ?? "–")] as [string, string]] : []),
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><span className={`size-2.5 rounded-sm ${sessionRow.arm === "with_tbc" ? "bg-with-tbc" : "bg-without-tbc"}`} />{ARM_LABEL_DICT[sessionRow.arm]}</CardTitle>
        <CardAction><StatusBadge statusString={sessionRow.status} /></CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {sessionRow.activity && <p className="truncate font-mono text-xs" title={sessionRow.activity}>{sessionRow.activity}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {factList.map(([labelString, valueString]) => <div key={labelString} className="contents"><dt className="text-muted-foreground">{labelString}</dt><dd className="text-right tabular-nums">{valueString}</dd></div>)}
        </dl>
        {sessionRow.summary && <p className="max-h-40 overflow-y-auto border-t pt-3 whitespace-pre-wrap text-muted-foreground">{sessionRow.summary}</p>}
      </CardContent>
    </Card>
  )
}
