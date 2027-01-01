// Splits both changes of a contribution into files, so the same file can stand side by side.
import type { Arm } from "@/lib/panel-types"

export type FilePair = { pathString: string; diffByArmDict: Partial<Record<Arm, string>> }

/**
 * Pairs the files of both changes by their path.
 *
 * @param diffByArmDict each arm's unified diff; empty for none
 * @returns every changed file, by path, with the diff of each arm that changed it
 */
export function getFilePairList(diffByArmDict: Record<Arm, string>): FilePair[] {
  const filePairByPathMap = new Map<string, FilePair>()
  for (const [arm, diffString] of Object.entries(diffByArmDict) as [Arm, string][]) {
    for (const fileDiffString of diffString.split(/^(?=diff --git )/m).filter(Boolean)) {
      const pathString = getPathString(fileDiffString)
      const filePair = filePairByPathMap.get(pathString) ?? { pathString, diffByArmDict: {} }
      filePairByPathMap.set(pathString, { pathString, diffByArmDict: { ...filePair.diffByArmDict, [arm]: fileDiffString } })
    }
  }
  return [...filePairByPathMap.values()].sort((firstPair, secondPair) => firstPair.pathString.localeCompare(secondPair.pathString))
}

function getPathString(fileDiffString: string): string {
  return fileDiffString.split("\n", 1)[0].replace(/^diff --git a\/.* b\//, "")
}
