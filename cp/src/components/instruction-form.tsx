import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { sendChange } from "@/lib/panel-api"
import type { ChangeRunner } from "@/lib/panel-types"

/**
 * The owner's words on which projects and issues to look for, to edit and save.
 *
 * @param props.savedInstructionString the saved text
 * @param props.onChange runs a change and reloads
 */
export function InstructionForm({ savedInstructionString, onChange }: { savedInstructionString: string; onChange: ChangeRunner }) {
  const [instructionString, setInstructionString] = useState(savedInstructionString)
  const isSaved = instructionString.trim() === savedInstructionString
  const saveInstruction = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault()
    onChange("Saved. The next search follows it.", () => sendChange("PUT", "/instruction", { instructionString }))
  }
  return (
    <form className="grid gap-2" onSubmit={saveInstruction}>
      <Label htmlFor="instruction">What to look for</Label>
      <Textarea id="instruction" className="max-h-72" value={instructionString} maxLength={10000} placeholder="Which projects and issues to look for, in your own words" onChange={(changeEvent) => setInstructionString(changeEvent.target.value)} />
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="outline" disabled={isSaved}>Save</Button>
        <span className="text-xs text-muted-foreground">{isSaved ? "Searches and automatic picks follow this text." : "Not saved yet."}</span>
      </div>
    </form>
  )
}
