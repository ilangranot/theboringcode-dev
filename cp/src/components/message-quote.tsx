type MessageQuoteProps = { authorString: string; textString: string; pathString?: string | null }

/**
 * What somebody wrote on a pull request.
 *
 * @param props.authorString who wrote it
 * @param props.textString their words
 * @param props.pathString the file it is about, if any
 */
export function MessageQuote({ authorString, textString, pathString }: MessageQuoteProps) {
  return <blockquote className="border-l-2 pl-3 wrap-anywhere whitespace-pre-wrap"><span className="text-muted-foreground">{authorString}{pathString && ` on ${pathString}`}:</span> {textString}</blockquote>
}
