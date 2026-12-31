import { PauseIcon, PlayIcon } from "lucide-react"

import { SECTION_LIST, type SectionKey } from "@/components/panel-sidebar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import type { Overview } from "@/lib/panel-types"

/**
 * The section's name, whether agents may start now, and the switch that stops everything.
 *
 * @param props.sectionKey the open section
 * @param props.overview the panel's data
 * @param props.onPause called with true to pause and false to resume
 */
export function PanelHeader({ sectionKey, overview, onPause }: { sectionKey: SectionKey; overview: Overview | null; onPause: (isPaused: boolean) => void }) {
  const isPaused = overview?.spendDict.isPaused
  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b px-4 lg:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mx-1 data-vertical:h-4 data-vertical:self-center" />
      <h1 className="truncate text-base font-medium">{SECTION_LIST.find(({ key }) => key === sectionKey)?.title}</h1>
      {overview && (
        <div className="ml-auto flex items-center gap-2">
          <Badge variant="outline" className="hidden sm:inline-flex">{overview.startRefusalString || "Ready to start sessions"}</Badge>
          <Button size="sm" variant={isPaused ? "default" : "outline"} onClick={() => onPause(!isPaused)}>{isPaused ? <PlayIcon /> : <PauseIcon />}{isPaused ? "Resume" : "Pause all"}</Button>
        </div>
      )}
    </header>
  )
}
