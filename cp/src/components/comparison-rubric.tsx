import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { sendChange } from "@/lib/panel-api"
import { ARM_LABEL_DICT, type ChangeRunner, type Contribution, type Criterion } from "@/lib/panel-types"

const TITLE_DICT: Record<string, string> = { with_tbc: "Why the change with TBC is better", without_tbc: "Why the change without TBC is better", tie: "Neither change is better" }
const COMPARED_STATUS_LIST = ["ready", "approved", "submitted", "merged", "closed", "rejected", "taken"]

/**
 * The blind judge's reason and its rubric: what each change did for each criterion, and which did better.
 *
 * @param props.contribution the contribution
 * @param props.onChange runs a change and reloads
 */
export function ComparisonRubric({ contribution, onChange }: { contribution: Contribution; onChange: ChangeRunner }) {
  const [isComparing, setIsComparing] = useState(false)
  const criterionList: Criterion[] = JSON.parse(contribution.criterion_json ?? "[]")
  const isComparable = !criterionList.length && COMPARED_STATUS_LIST.includes(contribution.status) && contribution.sessionList.every(({ added_line_count: addedInteger, removed_line_count: removedInteger }) => addedInteger || removedInteger)
  if (!contribution.judge_reason) return null
  const compareAgain = async () => {
    setIsComparing(true)
    await onChange("Compared.", () => sendChange("POST", "/comparison", { contributionIdInteger: contribution.id }))
    setIsComparing(false)
  }
  return (
    <section className="rounded-lg border p-4">
      <h3 className="font-medium">{TITLE_DICT[contribution.preferred_arm ?? ""] ?? "Comparison"}</h3>
      <p className="mt-1 text-muted-foreground">{contribution.judge_reason}</p>
      {criterionList.length > 0 && (
        <Table className="mt-3 whitespace-normal">
          <TableHeader><TableRow><TableHead>Criterion</TableHead><TableHead>With TBC</TableHead><TableHead>Without TBC</TableHead><TableHead>Better</TableHead></TableRow></TableHeader>
          <TableBody>
            {criterionList.map((criterion) => (
              <TableRow key={criterion.criterionString} className="align-top">
                <TableCell className="font-medium whitespace-normal">{criterion.criterionString}</TableCell>
                <TableCell className={`whitespace-normal ${criterion.betterArmString === "with_tbc" ? "bg-with-tbc/10" : ""}`}>{criterion.textByArmDict.with_tbc}</TableCell>
                <TableCell className={`whitespace-normal ${criterion.betterArmString === "without_tbc" ? "bg-without-tbc/10" : ""}`}>{criterion.textByArmDict.without_tbc}</TableCell>
                <TableCell>{criterion.betterArmString === "tie" ? "Equal" : ARM_LABEL_DICT[criterion.betterArmString]}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="mt-2 text-xs text-muted-foreground">The judge didn't know which change had TBC.</p>
      {isComparable && <Button className="mt-3" size="sm" variant="outline" disabled={isComparing} onClick={compareAgain}>{isComparing ? "Comparing…" : "Compare again, with a rubric"}</Button>}
    </section>
  )
}
