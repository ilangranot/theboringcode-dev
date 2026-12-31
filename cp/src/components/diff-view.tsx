const LINE_CLASS_LIST: [string, string][] = [["+++", "text-muted-foreground"], ["---", "text-muted-foreground"], ["diff ", "mt-3 font-semibold"], ["@@", "text-with-tbc"], ["+", "bg-green-500/15"], ["-", "bg-red-500/15"]]

/**
 * A unified diff with its added and removed lines colored.
 *
 * @param props.diffString the diff; empty for none
 */
export function DiffView({ diffString }: { diffString: string }) {
  if (!diffString) return <p className="py-6 text-center text-muted-foreground">No change to show.</p>
  return (
    <pre className="overflow-x-auto rounded-lg border p-3 text-xs leading-5">
      {diffString.split("\n").map((lineString, indexInteger) => <div key={indexInteger} className={`min-w-fit ${getLineClassString(lineString)}`}>{lineString || " "}</div>)}
    </pre>
  )
}

function getLineClassString(lineString: string): string {
  return LINE_CLASS_LIST.find(([prefixString]) => lineString.startsWith(prefixString))?.[1] ?? ""
}
