import { useCallback, useEffect, useState, type CSSProperties } from "react"
import { toast } from "sonner"

import { ContributionSheet } from "@/components/contribution-sheet"
import { ContributionTable } from "@/components/contribution-table"
import { LimitTable } from "@/components/limit-table"
import { OverviewCards } from "@/components/overview-cards"
import { PanelHeader } from "@/components/panel-header"
import { PanelSidebar, SECTION_LIST, type SectionKey } from "@/components/panel-sidebar"
import { RepositoryList } from "@/components/repository-list"
import { ScoreChart } from "@/components/score-chart"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { getOverview, sendChange } from "@/lib/panel-api"
import type { Overview } from "@/lib/panel-types"

const RELOAD_MILLISECOND_INTEGER = 10000

/**
 * The control panel: which section is open (kept in the address), and the overview it reloads every 10 seconds.
 */
export function ControlPanel() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [errorString, setErrorString] = useState("")
  const [sectionKey, setSectionKey] = useState<SectionKey>(getSectionKeyFromAddress)
  const [openIdInteger, setOpenIdInteger] = useState<number | null>(null)

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await getOverview())
      setErrorString("")
    } catch (loadError) {
      setErrorString((loadError as Error).message)
    }
  }, [])

  // Every change is followed by a reload, so the panel never shows a guess.
  const runReportedChange = useCallback(async (doneString: string, runChange: () => Promise<void>) => {
    try {
      await runChange()
      toast.success(doneString)
    } catch (changeError) {
      toast.error((changeError as Error).message)
    }
    await loadOverview()
  }, [loadOverview])

  useEffect(() => {
    const showSection = () => setSectionKey(getSectionKeyFromAddress())
    const firstLoadTimer = setTimeout(loadOverview, 0)
    const reloadTimer = setInterval(loadOverview, RELOAD_MILLISECOND_INTEGER)
    window.addEventListener("hashchange", showSection)
    return () => { clearTimeout(firstLoadTimer); clearInterval(reloadTimer); window.removeEventListener("hashchange", showSection) }
  }, [loadOverview])

  return (
    <TooltipProvider>
      <SidebarProvider style={{ "--sidebar-width": "calc(var(--spacing) * 60)", "--header-height": "calc(var(--spacing) * 14)" } as CSSProperties}>
        <PanelSidebar variant="inset" sectionKey={sectionKey} usernameString={overview?.usernameString ?? ""} />
        <SidebarInset>
          <PanelHeader sectionKey={sectionKey} overview={overview} onPause={(isPaused) => runReportedChange(isPaused ? "Paused. Running agents are cut off from Claude." : "Resumed.", () => sendChange("PUT", "/pause", { isPaused }))} />
          <main className="@container/main flex flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6">
            {errorString && <p role="alert" className="rounded-lg border border-destructive/50 p-3 text-sm text-destructive">{errorString}</p>}
            {!overview && !errorString && <p className="text-sm text-muted-foreground">Loading…</p>}
            {overview && sectionKey === "overview" && <><OverviewCards overview={overview} /><ScoreChart contributionList={overview.contributionList} /></>}
            {overview && (sectionKey === "overview" || sectionKey === "contributions") && <ContributionTable overview={overview} onOpen={setOpenIdInteger} />}
            {overview && sectionKey === "repos" && <RepositoryList overview={overview} onChange={runReportedChange} />}
            {overview && sectionKey === "limits" && <LimitTable overview={overview} />}
          </main>
        </SidebarInset>
        {overview && <ContributionSheet overview={overview} contributionIdInteger={openIdInteger} onClose={() => setOpenIdInteger(null)} onChange={runReportedChange} />}
        <Toaster />
      </SidebarProvider>
    </TooltipProvider>
  )
}

function getSectionKeyFromAddress(): SectionKey {
  return SECTION_LIST.find(({ key }) => `#${key}` === location.hash)?.key ?? "overview"
}
