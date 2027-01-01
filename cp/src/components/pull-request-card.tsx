import { MessageQuote } from "@/components/message-quote"
import { getProgressString } from "@/lib/panel-format"
import type { Contribution } from "@/lib/panel-types"

/**
 * How far the pull request has come: the maintainers' review, the project's checks, and the last thing a maintainer wrote, unless the answer form shows it.
 *
 * @param props.contribution the contribution; nothing shows before its pull request is open
 */
export function PullRequestCard({ contribution }: { contribution: Contribution }) {
  const { pull_request_url: pullRequestUrlString, progressDict } = contribution
  if (!pullRequestUrlString) return null
  return (
    <section className="flex flex-col gap-2 rounded-xl border p-4">
      <h3 className="font-medium"><a className="underline underline-offset-4" href={pullRequestUrlString} target="_blank" rel="noreferrer">Pull request {pullRequestUrlString.split("/").at(-1)}</a></h3>
      <p>{getProgressString(contribution)}</p>
      {progressDict && progressDict.failedCheckNameStringList.length > 0 && <p className="text-muted-foreground">Failed checks: {progressDict.failedCheckNameStringList.join(", ")}</p>}
      {progressDict?.lastReplyDict && !contribution.answerRow && <MessageQuote {...progressDict.lastReplyDict} />}
      {contribution.progress_at && <p className="text-xs text-muted-foreground">As of {new Date(contribution.progress_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}. Updated every hour while it is open.</p>}
    </section>
  )
}
