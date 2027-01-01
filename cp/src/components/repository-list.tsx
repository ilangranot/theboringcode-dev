import { useState } from "react"

import { AutoPickSwitch } from "@/components/auto-pick-switch"
import { IssueSheet } from "@/components/issue-sheet"
import { RepositoryForm } from "@/components/repository-form"
import { SuggestionList } from "@/components/suggestion-list"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { ChangeRunner, Overview, RepositoryRow } from "@/lib/panel-types"

/**
 * Suggested issues, and the repos we contribute to: pick an issue of one or let TBC pick, or add another.
 *
 * @param props.overview the panel's data
 * @param props.onChange runs a change and reloads
 */
export function RepositoryList({ overview, onChange }: { overview: Overview; onChange: ChangeRunner }) {
  const [openRepositoryRow, setOpenRepositoryRow] = useState<RepositoryRow | null>(null)
  return (
    <>
      <SuggestionList overview={overview} onChange={onChange} />
      <div className="grid gap-4 @3xl/main:grid-cols-2">
        {overview.repositoryRowList.map((repositoryRow) => (
          <Card key={repositoryRow.id}>
            <CardHeader>
              <CardTitle><a href={`https://github.com/${repositoryRow.full_name}`} target="_blank" rel="noreferrer">{repositoryRow.full_name}</a></CardTitle>
              <CardDescription><a className="underline underline-offset-4" href={repositoryRow.policy_url} target="_blank" rel="noreferrer">Contributing guide</a></CardDescription>
              <CardAction><Button size="sm" onClick={() => setOpenRepositoryRow(repositoryRow)}>Pick an issue</Button></CardAction>
            </CardHeader>
            <CardContent className="grid gap-4"><AutoPickSwitch repositoryRow={repositoryRow} onChange={onChange} /><pre className="overflow-x-auto text-xs text-muted-foreground">{`${repositoryRow.image}\n${repositoryRow.setup_command}\n${repositoryRow.test_command}`}</pre></CardContent>
          </Card>
        ))}
      </div>
      <RepositoryForm onChange={onChange} />
      <IssueSheet key={openRepositoryRow?.id} repositoryRow={openRepositoryRow} contributionList={overview.contributionList} onClose={() => setOpenRepositoryRow(null)} onChange={onChange} />
    </>
  )
}
