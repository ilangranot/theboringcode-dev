import { useState } from "react"
import { LoaderCircleIcon, SearchIcon } from "lucide-react"

import { InstructionForm } from "@/components/instruction-form"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { findSuggestions, sendChange } from "@/lib/panel-api"
import type { ChangeRunner, Overview, SuggestionRow } from "@/lib/panel-types"

/**
 * Issues worth solving that nobody works on, and the button that finds more.
 *
 * @param props.overview the panel's data
 * @param props.onChange runs a change and reloads
 */
export function SuggestionList({ overview, onChange }: { overview: Overview; onChange: ChangeRunner }) {
  const [isSearching, setIsSearching] = useState(false)
  const { suggestedLanguageString, minSuggestedStarInteger, maxSuggestionCheckInteger } = overview.settingDict
  const projectDescriptionString = overview.instructionString ? "Projects that fit your text below" : `${suggestedLanguageString} projects with ${minSuggestedStarInteger.toLocaleString("en-US")} stars or more`
  const addSuggestions = async () => {
    setIsSearching(true)
    await onChange(({ checkedInteger, foundInteger }) => `Looked at ${checkedInteger} projects, found ${foundInteger}.`, findSuggestions)
    setIsSearching(false)
  }
  const sendSuggestionDecision = (suggestionRow: SuggestionRow, isStarted: boolean) => onChange(isStarted ? "Queued. A runner picks it up within about half an hour." : "Dismissed.", () => sendChange("POST", "/suggestion", { suggestionIdInteger: suggestionRow.id, isStarted }))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Suggested issues</CardTitle>
        <CardDescription>{projectDescriptionString}, if they don't forbid AI-written changes. Nobody is assigned to these issues, and nobody has a pull request for them.</CardDescription>
        <CardAction><Button size="sm" disabled={isSearching} onClick={addSuggestions}>{isSearching ? <LoaderCircleIcon className="animate-spin" /> : <SearchIcon />}{isSearching ? `Reading ${maxSuggestionCheckInteger} projects…` : "Find new suggestions"}</Button></CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        <InstructionForm savedInstructionString={overview.instructionString} onChange={onChange} />
        {overview.suggestionRowList.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">None yet.</p>}
        <ul className="divide-y text-sm">
          {overview.suggestionRowList.map((suggestionRow) => (
            <li key={suggestionRow.id} className="flex flex-col gap-3 py-3 @3xl/main:flex-row @3xl/main:items-start">
              <div className="min-w-0 flex-1">
                <a className="font-medium hover:underline" href={`https://github.com/${suggestionRow.full_name}/issues/${suggestionRow.issue_number}`} target="_blank" rel="noreferrer">{suggestionRow.issue_title}</a>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{suggestionRow.full_name} #{suggestionRow.issue_number} <Badge variant="secondary">★ {suggestionRow.star_count.toLocaleString("en-US")}</Badge></div>
                <p className="mt-2 text-muted-foreground">{suggestionRow.reason}</p>
                <p className="mt-1 text-muted-foreground">AI policy: {suggestionRow.policy_summary} <a className="underline underline-offset-4" href={suggestionRow.policy_url} target="_blank" rel="noreferrer">Source</a></p>
              </div>
              <div className="flex gap-2"><Button size="sm" onClick={() => sendSuggestionDecision(suggestionRow, true)}>Start</Button><Button size="sm" variant="outline" onClick={() => sendSuggestionDecision(suggestionRow, false)}>Dismiss</Button></div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
