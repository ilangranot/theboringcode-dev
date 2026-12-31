import { Badge } from "@/components/ui/badge"
import { getStatusLabelString } from "@/lib/panel-format"

const DOT_CLASS_DICT: Record<string, string> = { running: "bg-with-tbc animate-pulse motion-reduce:animate-none", judging: "bg-with-tbc animate-pulse motion-reduce:animate-none", ready: "bg-amber-500", approved: "bg-amber-500", submitted: "bg-with-tbc", merged: "bg-green-600",
  finished: "bg-green-600", failed: "bg-destructive" }

/**
 * A status with a dot: moving, waiting for the owner, or done.
 *
 * @param props.statusString the database's status
 */
export function StatusBadge({ statusString }: { statusString: string }) {
  return <Badge variant="outline"><span className={`size-1.5 rounded-full ${DOT_CLASS_DICT[statusString] ?? "bg-muted-foreground"}`} />{getStatusLabelString(statusString)}</Badge>
}
