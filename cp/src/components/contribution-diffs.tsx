import { useEffect, useState } from "react"

import { DiffView } from "@/components/diff-view"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getDiffByArmDict } from "@/lib/panel-api"
import type { Arm } from "@/lib/panel-types"

const ARM_LIST: Arm[] = ["with_tbc", "without_tbc"]
const CHANGE_LABEL_DICT: Record<Arm, string> = { with_tbc: "Change with TBC", without_tbc: "Change without TBC" }

/**
 * Both changes of a contribution, one at a time. The line that switches between them stays in sight while the code scrolls.
 *
 * @param props.contributionIdInteger the contribution
 */
export function ContributionDiffs({ contributionIdInteger }: { contributionIdInteger: number }) {
  const [diffByArmDict, setDiffByArmDict] = useState<Partial<Record<Arm, string>>>({})
  const [errorString, setErrorString] = useState("")
  useEffect(() => {
    getDiffByArmDict(contributionIdInteger).then(setDiffByArmDict, (loadError: Error) => setErrorString(loadError.message))
  }, [contributionIdInteger])
  if (errorString) return <p role="alert" className="text-destructive">{errorString}</p>
  return (
    <Tabs defaultValue="with_tbc" className="pb-4">
      <div className="sticky top-0 z-10 -mx-4 border-b bg-popover px-4 py-2"><TabsList>{ARM_LIST.map((arm) => <TabsTrigger key={arm} value={arm}>{CHANGE_LABEL_DICT[arm]}</TabsTrigger>)}</TabsList></div>
      {ARM_LIST.map((arm) => <TabsContent key={arm} value={arm}><DiffView diffString={diffByArmDict[arm] ?? ""} /></TabsContent>)}
    </Tabs>
  )
}
