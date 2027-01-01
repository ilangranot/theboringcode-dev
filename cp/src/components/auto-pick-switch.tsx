import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { sendChange } from "@/lib/panel-api"
import type { ChangeRunner, RepositoryRow } from "@/lib/panel-types"

/**
 * The switch that lets TBC pick a repo's issues, one at a time.
 *
 * @param props.repositoryRow the repo
 * @param props.onChange runs a change and reloads
 */
export function AutoPickSwitch({ repositoryRow, onChange }: { repositoryRow: RepositoryRow; onChange: ChangeRunner }) {
  const { id: repositoryIdInteger, is_auto_pick_on: autoPickInteger, auto_pick_empty_at: emptyAtString } = repositoryRow
  const isOn = autoPickInteger === 1
  const switchIdString = `auto-pick-${repositoryIdInteger}`
  const setAutoPick = (isNowOn: boolean) => onChange(isNowOn ? "On. It picks an issue within the hour." : "Off. What already started goes on.", () => sendChange("PUT", "/auto-pick", { repositoryIdInteger, isOn: isNowOn }))
  return (
    <div className="flex items-start gap-3">
      <Switch id={switchIdString} checked={isOn} onCheckedChange={setAutoPick} />
      <div className="grid gap-1">
        <Label htmlFor={switchIdString}>Pick issues automatically</Label>
        <p className="text-xs text-muted-foreground">{isOn && emptyAtString ? `Found no fitting issue on ${new Date(emptyAtString).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}; looks again a day later, or after 90 days if the project turns AI away.` : "One at a time: the next one when the last is merged or dropped, or a week after one failed or was closed."}</p>
      </div>
    </div>
  )
}
