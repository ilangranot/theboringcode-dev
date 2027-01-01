const LINE_CLASS_LIST: [string, string][] = [["@@", "text-with-tbc"], ["+", "bg-green-500/15"], ["-", "bg-red-500/15"]]

/**
 * One version's change to a file, with added and removed lines colored. Long lines wrap, so the page around it does all the scrolling.
 *
 * @param props.labelString whose version it is; shown where the two stand below each other
 * @param props.fileDiffString the file's diff; undefined when this version left the file alone
 */
export function FileDiff({ labelString, fileDiffString }: { labelString: string; fileDiffString?: string }) {
  return (
    <div className="min-w-0 p-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground md:hidden">{labelString}</p>
      {fileDiffString === undefined ? <p className="text-xs text-muted-foreground">Not changed.</p> : (
        <pre className="text-xs leading-5 wrap-anywhere whitespace-pre-wrap">
          {getShownLineStringList(fileDiffString).map((lineString, indexInteger) => <div key={indexInteger} className={getLineClassString(lineString)}>{lineString || " "}</div>)}
        </pre>
      )}
    </div>
  )
}

function getShownLineStringList(fileDiffString: string): string[] {
  const lineStringList = fileDiffString.replace(/\n$/, "").split("\n").slice(1)
  const hunkIndexInteger = lineStringList.findIndex((lineString) => lineString.startsWith("@@"))
  // Before the first hunk, git repeats the file's name; what else it says (a new file, a rename, a binary) stays.
  return lineStringList.filter((lineString, indexInteger) => (hunkIndexInteger >= 0 && indexInteger >= hunkIndexInteger) || !/^(index|---|\+\+\+) /.test(lineString))
}

function getLineClassString(lineString: string): string {
  return LINE_CLASS_LIST.find(([prefixString]) => lineString.startsWith(prefixString))?.[1] ?? ""
}
