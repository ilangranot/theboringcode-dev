import type { FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { sendChange } from "@/lib/panel-api"
import type { AnswerRow, ChangeRunner } from "@/lib/panel-types"

const STATUS_LABEL_DICT: Record<string, string> = { new: "An answer is drafted within the hour.", approved: "Approved. It goes out within the hour.", sent: "Answered.", dismissed: "No answer was sent." }

/**
 * What the project's people wrote since our last message, and the drafted answer for the owner to edit, send or dismiss.
 *
 * @param props.answerRow the messages and the draft
 * @param props.isOwner whether this admin may decide
 * @param props.onChange runs a change and reloads
 */
export function AnswerForm({ answerRow, isOwner, onChange }: { answerRow: AnswerRow; isOwner: boolean; onChange: ChangeRunner }) {
  const sendDecision = (isApproved: boolean, answerString: string) => onChange(isApproved ? "Approved. The answer goes out within the hour." : "Dismissed. Nothing is sent.",
    () => sendChange("POST", "/answer", { contributionIdInteger: answerRow.contribution_id, lastMessageAtString: answerRow.last_message_at, isApproved, answerString }))
  const approveAnswer = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault()
    sendDecision(true, String(new FormData(submitEvent.currentTarget).get("answerString")))
  }
  return (
    <form className="flex flex-col gap-3 rounded-xl border p-4" onSubmit={approveAnswer}>
      <h3 className="font-medium">What the project wrote</h3>
      {answerRow.messageDictList.map(({ authorString, textString, sentAtString, pathString }) => (
        <blockquote key={`${sentAtString} ${authorString} ${textString}`} className="border-l-2 pl-3 wrap-anywhere whitespace-pre-wrap"><span className="text-muted-foreground">{authorString}{pathString && ` on ${pathString}`}:</span> {textString}</blockquote>
      ))}
      {answerRow.is_code_change_asked === 1 && <p className="text-muted-foreground">They ask for a change to the pull request. The answer alone doesn't make it.</p>}
      {answerRow.status === "drafted" && isOwner ? (
        <>
          <Label htmlFor="answerString">{answerRow.draft ? "Drafted answer" : "Nothing seems to need an answer. Write one if you like."}</Label>
          <Textarea id="answerString" name="answerString" defaultValue={answerRow.draft ?? ""} maxLength={10000} required />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit">Send answer</Button>
            <Button type="button" variant="outline" onClick={() => sendDecision(false, answerRow.draft ?? "")}>Dismiss</Button>
            <p className="text-muted-foreground">Goes out from your GitHub account and says that AI drafted it and a person approved it.</p>
          </div>
        </>
      ) : <p className="text-muted-foreground">{STATUS_LABEL_DICT[answerRow.status] ?? "The owner decides about the drafted answer."}</p>}
    </form>
  )
}
