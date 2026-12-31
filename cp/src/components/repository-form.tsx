import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { sendChange } from "@/lib/panel-api"
import type { ChangeRunner } from "@/lib/panel-types"

const FIELD_LIST = [
  { name: "fullNameString", label: "Repo on GitHub", placeholder: "owner/name" },
  { name: "imageString", label: "Docker image, Debian-based", placeholder: "node:24 or python:3.14" },
  { name: "setupCommandString", label: "Install command", placeholder: "npm ci" },
  { name: "testCommandString", label: "Test command", placeholder: "npm test" },
  { name: "policyUrlString", label: "Link to its contributing guide", placeholder: "https://github.com/owner/name/blob/main/CONTRIBUTING.md" },
]

/**
 * Adds a repo, or changes one that is already there under the same name.
 *
 * @param props.onChange runs a change and reloads
 */
export function RepositoryForm({ onChange }: { onChange: ChangeRunner }) {
  const [isAiWelcome, setIsAiWelcome] = useState(false)
  const addRepository = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault()
    const formElement = submitEvent.currentTarget
    onChange("Saved.", async () => {
      await sendChange("POST", "/repository", { ...Object.fromEntries(new FormData(formElement)), isAiWelcome })
      formElement.reset()
      setIsAiWelcome(false)
    })
  }
  return (
    <Card>
      <CardHeader><CardTitle>Add a repo</CardTitle><CardDescription>Its code and tests run in a throwaway container that holds none of our keys.</CardDescription></CardHeader>
      <CardContent>
        <form className="grid gap-4 @3xl/main:grid-cols-2" onSubmit={addRepository}>
          {FIELD_LIST.map(({ name, label, placeholder }) => <div key={name} className="grid gap-2"><Label htmlFor={name}>{label}</Label><Input id={name} name={name} placeholder={placeholder} required autoComplete="off" /></div>)}
          <div className="flex items-start gap-2 @3xl/main:col-span-2"><Checkbox id="is-ai-welcome" checked={isAiWelcome} onCheckedChange={(checkedState) => setIsAiWelcome(checkedState === true)} />
            <Label htmlFor="is-ai-welcome" className="leading-snug">I read the guide, and this project accepts contributions made with AI</Label></div>
          <Button type="submit" className="justify-self-start">Save the repo</Button>
        </form>
      </CardContent>
    </Card>
  )
}
