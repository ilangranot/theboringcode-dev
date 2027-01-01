import { Button } from "@/components/ui/button"
import { sendChange } from "@/lib/panel-api"
import type { ChangeRunner, Contribution } from "@/lib/panel-types"

/**
 * Approves or rejects the change made with TBC; nothing for a contribution that isn't waiting, or an admin who isn't the owner.
 *
 * @param props.contribution the contribution
 * @param props.isOwner whether this admin is the owner
 * @param props.onChange runs a change and reloads
 * @param props.size the buttons' size: "sm" in a row
 */
export function DecisionButtons({ contribution, isOwner, onChange, size }: { contribution: Contribution; isOwner: boolean; onChange: ChangeRunner; size?: "sm" }) {
  if (!isOwner || contribution.status !== "ready") return null
  const sendDecision = (isApproved: boolean) => onChange(isApproved ? "Approved. The pull request goes out within the hour." : "Rejected. Nothing is sent.", () => sendChange("POST", "/decision", { contributionIdInteger: contribution.id, isApproved }))
  const hasTbcChange = contribution.sessionList.some(({ arm, added_line_count: addedInteger, removed_line_count: removedInteger }) => arm === "with_tbc" && (addedInteger || removedInteger))
  return (
    <div className="flex items-center gap-2">
      <Button size={size} disabled={!hasTbcChange} onClick={() => sendDecision(true)}>Go with TBC</Button>
      <Button size={size} variant="outline" onClick={() => sendDecision(false)}>Reject</Button>
    </div>
  )
}
