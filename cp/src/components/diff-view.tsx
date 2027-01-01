const LINE_CLASS_LIST: [string, string][] = [["@@", "text-with-tbc"], ["+", "bg-green-500/15"], ["-", "bg-red-500/15"]]

/**
 * A unified diff, every changed file under its name, with added and removed lines colored. Long lines wrap, so the page around it does all the scrolling.
 *
 * @param props.diffString the diff; empty for none
 */
export function DiffView({ diffString }: { diffString: string }) {
  if (!diffString) return <p className="py-6 text-center text-muted-foreground">No change to show.</p>
  return <div className="flex flex-col gap-3">{diffString.split(/^(?=diff --git )/m).map((fileDiffString) => <FileDiff key={fileDiffString} fileDiffString={fileDiffString} />)}</div>
}

function FileDiff({ fileDiffString }: { fileDiffString: string }) {
  const [headerString, ...lineStringList] = fileDiffString.replace(/\n$/, "").split("\n")
  const hunkIndexInteger = lineStringList.findIndex((lineString) => lineString.startsWith("@@"))
  // Before the first hunk, git repeats the file's name; what else it says (a new file, a rename, a binary) stays.
  const shownLineStringList = lineStringList.filter((lineString, indexInteger) => (hunkIndexInteger >= 0 && indexInteger >= hunkIndexInteger) || !/^(index|---|\+\+\+) /.test(lineString))
  return (
    <section className="rounded-lg border">
      <h4 className="rounded-t-lg border-b bg-muted px-3 py-1.5 font-mono text-xs font-medium break-all">{headerString.replace(/^diff --git a\/.* b\//, "")}</h4>
      <pre className="p-3 text-xs leading-5 wrap-anywhere whitespace-pre-wrap">
        {shownLineStringList.map((lineString, indexInteger) => <div key={indexInteger} className={getLineClassString(lineString)}>{lineString || " "}</div>)}
      </pre>
    </section>
  )
}

function getLineClassString(lineString: string): string {
  return LINE_CLASS_LIST.find(([prefixString]) => lineString.startsWith(prefixString))?.[1] ?? ""
}
