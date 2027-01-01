import { DecisionButtons } from "@/components/decision-buttons"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getCostDollarNumber, getDollarString, getProgressString, getTestString } from "@/lib/panel-format"
import { ARM_LABEL_DICT, type Arm, type ChangeRunner, type Contribution, type Overview } from "@/lib/panel-types"

/**
 * Every contribution, newest first; a row opens its two sessions, and one that waits can be decided right there.
 *
 * @param props.overview the panel's data
 * @param props.onOpen called with the id of the contribution to open
 * @param props.onChange runs a change and reloads
 */
export function ContributionTable({ overview, onOpen, onChange }: { overview: Overview; onOpen: (contributionIdInteger: number) => void; onChange: ChangeRunner }) {
  const { contributionList, repositoryRowList } = overview
  const getFullNameString = (contribution: Contribution) => repositoryRowList.find(({ id }) => id === contribution.repository_id)?.full_name
  return (
    <Card>
      <CardHeader><CardTitle>Contributions</CardTitle><CardDescription>Each issue is solved twice by the same model on the same budget: with TBC and without.</CardDescription></CardHeader>
      <CardContent>
        {contributionList.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Nothing yet. <a className="text-foreground underline underline-offset-4" href="#repos">Add a repo and pick an issue</a>.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Issue</TableHead><TableHead>Status</TableHead><TableHead>Preferred</TableHead><TableHead>Tests, with TBC</TableHead><TableHead>Tests, without</TableHead><TableHead className="text-right">Cost</TableHead><TableHead><span className="sr-only">Decision</span></TableHead></TableRow></TableHeader>
            <TableBody>
              {contributionList.map((contribution) => (
                <TableRow key={contribution.id}>
                  <TableCell className="max-w-72">
                    <Button variant="link" className="h-auto max-w-full justify-start p-0 text-foreground" onClick={() => onOpen(contribution.id)}><span className="truncate">{contribution.issue_title}</span></Button>
                    <div className="truncate text-xs text-muted-foreground">{getFullNameString(contribution)} #{contribution.issue_number}</div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge statusString={contribution.status} />
                    {contribution.pull_request_url && <a className="mt-1 block max-w-44 text-xs whitespace-normal text-muted-foreground underline-offset-4 hover:underline" href={contribution.pull_request_url} target="_blank" rel="noreferrer">{getProgressString(contribution)}</a>}
                  </TableCell>
                  <TableCell>{getPreferredString(contribution)}</TableCell>
                  <TableCell>{getArmTestString(contribution, "with_tbc")}</TableCell>
                  <TableCell>{getArmTestString(contribution, "without_tbc")}</TableCell>
                  <TableCell className="text-right tabular-nums">{getDollarString(getCostDollarNumber(contribution))}</TableCell>
                  <TableCell><DecisionButtons size="sm" contribution={contribution} isOwner={overview.isOwner} onChange={onChange} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

function getPreferredString({ preferred_arm: preferredArm }: Contribution): string {
  if (!preferredArm) return "–"
  return preferredArm === "tie" ? "Tie" : ARM_LABEL_DICT[preferredArm]
}

function getArmTestString(contribution: Contribution, arm: Arm): string {
  const sessionRow = contribution.sessionList.find((candidateRow) => candidateRow.arm === arm)
  return sessionRow ? getTestString(sessionRow) : "–"
}
