import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { sendChange } from "@/lib/panel-api"
import type { ChangeRunner, Overview } from "@/lib/panel-types"

/**
 * The switch that approves new contributions without the owner.
 *
 * @param props.overview the panel's data
 * @param props.onChange runs a change and reloads
 */
export function AutoApprovalCard({ overview, onChange }: { overview: Overview; onChange: ChangeRunner }) {
  const { isAutoApproveOn } = overview.spendDict
  const setAutoApproval = (isOn: boolean) => onChange(isOn ? "On. New contributions are sent without asking you." : "Off. Every contribution waits for you.", () => sendChange("PUT", "/auto-approval", { isAutoApproveOn: isOn }))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Approve and send automatically</CardTitle>
        <CardDescription>For contributions that finish while it is on: the change with TBC is sent when its tests pass and the judge didn't prefer the other one. Projects that ask for a person's review of AI changes always wait for you.</CardDescription>
        <CardAction><Switch aria-label="Approve and send automatically" checked={isAutoApproveOn} disabled={!overview.isOwner} onCheckedChange={setAutoApproval} /></CardAction>
      </CardHeader>
    </Card>
  )
}
