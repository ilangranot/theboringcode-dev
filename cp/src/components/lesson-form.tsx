import type { FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { sendChange } from "@/lib/panel-api"
import type { ChangeRunner, LessonRow } from "@/lib/panel-types"

const PRINCIPLE_LABEL_DICT: Record<string, string> = { naming: "Naming", minimal_loc: "Minimal LOC", structure: "Structure", docs: "Docs", standards: "Standards", self_explanatory: "Self-explanatory code" }
const STATUS_LABEL_DICT: Record<string, string> = { suggested: "Suggestion", approved: "Added, goes to the Torah's repo within the hour", proposed: "Waiting for its tests", taught: "In the Torah, live with its next release", declined: "Its pull request was closed" }

/**
 * The Torah rule a comparison teaches, to edit and add.
 *
 * @param props.lessonRow the rule and how far it is
 * @param props.isOwner whether this admin may add it
 * @param props.onChange runs a change and reloads
 */
export function LessonForm({ lessonRow, isOwner, onChange }: { lessonRow: LessonRow; isOwner: boolean; onChange: ChangeRunner }) {
  const isEditable = isOwner && lessonRow.status === "suggested"
  const addLesson = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault()
    const fieldDict = Object.fromEntries(new FormData(submitEvent.currentTarget))
    onChange("Added. It goes to the Torah's repo within the hour.", () => sendChange("POST", "/lesson", { contributionIdInteger: lessonRow.contribution_id, ...fieldDict }))
  }
  return (
    <form className="rounded-lg border p-4" onSubmit={addLesson}>
      <h3 className="flex flex-wrap items-center gap-2 font-medium">What the Torah could learn from it <Badge variant="outline">{STATUS_LABEL_DICT[lessonRow.status] ?? lessonRow.status}</Badge>
        {lessonRow.pull_request_url && <a className="text-sm font-normal underline underline-offset-4" href={lessonRow.pull_request_url} target="_blank" rel="noreferrer">Pull request</a>}</h3>
      <fieldset disabled={!isEditable} className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="grid gap-1.5"><Label htmlFor="labelString">Title</Label><Input id="labelString" name="labelString" defaultValue={lessonRow.label} maxLength={120} required autoComplete="off" /></div>
        <div className="grid gap-1.5"><Label htmlFor="principleString">Chapter</Label>
          <select id="principleString" name="principleString" defaultValue={lessonRow.principle} className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm disabled:opacity-50">
            {Object.entries(PRINCIPLE_LABEL_DICT).map(([principleString, labelString]) => <option key={principleString} value={principleString}>{labelString}</option>)}
          </select></div>
        <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="ruleString">Rule</Label><Textarea id="ruleString" name="ruleString" defaultValue={lessonRow.rule} maxLength={1200} required /></div>
        <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="problemString">What a reviewer sees when it is broken</Label><Input id="problemString" name="problemString" defaultValue={lessonRow.problem} maxLength={120} required autoComplete="off" /></div>
        {isEditable && <Button type="submit" className="justify-self-start">Add to the Torah</Button>}
      </fieldset>
    </form>
  )
}
