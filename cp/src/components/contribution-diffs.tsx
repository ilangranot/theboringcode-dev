import { useEffect, useState } from "react"

import { FileDiff } from "@/components/file-diff"
import { getFilePairList } from "@/lib/diff-files"
import { getDiffByArmDict } from "@/lib/panel-api"
import type { Arm } from "@/lib/panel-types"

const ARM_LIST: Arm[] = ["with_tbc", "without_tbc"]
const CHANGE_LABEL_DICT: Record<Arm, string> = { with_tbc: "Change with TBC", without_tbc: "Change without TBC" }

/**
 * Both changes of a contribution side by side, file by file; on a phone each file's two versions stand below each other. The line that names the sides stays in sight while the code scrolls.
 *
 * @param props.contributionIdInteger the contribution
 */
export function ContributionDiffs({ contributionIdInteger }: { contributionIdInteger: number }) {
  const [diffByArmDict, setDiffByArmDict] = useState<Record<Arm, string> | null>(null)
  const [errorString, setErrorString] = useState("")
  useEffect(() => {
    getDiffByArmDict(contributionIdInteger).then(setDiffByArmDict, (loadError: Error) => setErrorString(loadError.message))
  }, [contributionIdInteger])
  if (errorString) return <p role="alert" className="text-destructive">{errorString}</p>
  if (!diffByArmDict) return <p className="py-6 text-center text-muted-foreground">Loading the code…</p>
  const filePairList = getFilePairList(diffByArmDict)
  if (!filePairList.length) return <p className="py-6 text-center text-muted-foreground">No change to show.</p>
  return (
    <div className="pb-4">
      <div className="sticky top-0 z-10 -mx-4 hidden grid-cols-2 border-b bg-popover px-4 py-2 font-medium md:grid">{ARM_LIST.map((arm) => <h3 key={arm} className="px-3">{CHANGE_LABEL_DICT[arm]}</h3>)}</div>
      {filePairList.map(({ pathString, diffByArmDict: fileDiffByArmDict }) => (
        <section key={pathString} className="mt-3 rounded-lg border">
          <h4 className="rounded-t-lg border-b bg-muted px-3 py-1.5 font-mono text-xs font-medium break-all">{pathString}</h4>
          <div className="grid divide-y md:grid-cols-2 md:divide-x md:divide-y-0">{ARM_LIST.map((arm) => <FileDiff key={arm} labelString={CHANGE_LABEL_DICT[arm]} fileDiffString={fileDiffByArmDict[arm]} />)}</div>
        </section>
      ))}
    </div>
  )
}
