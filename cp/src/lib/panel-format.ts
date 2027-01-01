// How the panel writes numbers, statuses and test results.
import type { Contribution, PullRequestProgress, SessionRow } from "@/lib/panel-types"

const STATUS_LABEL_DICT: Record<string, string> = { queued: "Queued", running: "Running", judging: "Comparing", ready: "Needs your decision", approved: "Approved, not sent yet", submitted: "Pull request open", merged: "Merged",
  closed: "Closed by maintainers", rejected: "Rejected", taken: "Somebody else is on it", failed: "Failed", stopped: "Stopped", finished: "Finished" }
const REVIEW_LABEL_DICT: Record<PullRequestProgress["reviewString"], string> = { approved: "Approved by a maintainer", changes_requested: "Changes requested", waiting: "Waiting for review" }
const TEST_LABEL_DICT: Record<string, string> = { passed: "pass", failed: "fail", not_run: "not run" }

/**
 * Says a status in plain words.
 *
 * @param statusString the database's status
 * @returns the words
 */
export function getStatusLabelString(statusString: string): string {
  return STATUS_LABEL_DICT[statusString] ?? statusString
}

/**
 * Writes dollars.
 *
 * @param dollarNumber the amount
 * @returns e.g. "$1.25"
 */
export function getDollarString(dollarNumber: number): string {
  return dollarNumber.toLocaleString("en-US", { style: "currency", currency: "USD" })
}

/**
 * Adds up what a contribution cost.
 *
 * @param contribution the contribution
 * @returns dollars for both sessions and the comparison
 */
export function getCostDollarNumber(contribution: Contribution): number {
  return (contribution.judge_microdollar + contribution.sessionList.reduce((sumInteger, sessionRow) => sumInteger + sessionRow.microdollar, 0)) / 1e6
}

/**
 * Says how the repo's tests went before and after a session's change.
 *
 * @param sessionRow the session
 * @returns e.g. "pass → fail"
 */
export function getTestString(sessionRow: SessionRow): string {
  return sessionRow.test_after ? `${TEST_LABEL_DICT[sessionRow.test_before ?? "not_run"]} → ${TEST_LABEL_DICT[sessionRow.test_after]}` : "–"
}

/**
 * Says how long a session ran, or has been running.
 *
 * @param sessionRow the session
 * @returns e.g. "12 min"
 */
export function getMinuteString(sessionRow: SessionRow): string {
  if (!sessionRow.started_at) return "–"
  const endMillisecondInteger = sessionRow.finished_at ? Date.parse(sessionRow.finished_at) : Date.now()
  return `${Math.max(1, Math.round((endMillisecondInteger - Date.parse(sessionRow.started_at)) / 60000))} min`
}

/**
 * Says how far a contribution's pull request has come.
 *
 * @param contribution the contribution
 * @returns e.g. "Waiting for review · 1 of 2 checks failed"; empty without a pull request
 */
export function getProgressString({ status: statusString, pull_request_url: pullRequestUrlString, progressDict, answerRow }: Contribution): string {
  if (!pullRequestUrlString) return ""
  const isOpen = statusString === "submitted"
  if (!progressDict) return isOpen ? "Progress shows within an hour" : "Pull request"
  const { reviewString, isConflicting, replyInteger } = progressDict
  const reviewLabelString = isOpen || reviewString !== "waiting" ? REVIEW_LABEL_DICT[reviewString] : ""
  const conflictString = isOpen && isConflicting ? "Conflicts with newer changes" : ""
  const replyCountString = replyInteger ? `${replyInteger} ${replyInteger === 1 ? "reply" : "replies"}` : ""
  const answerWaitingLabelString = answerRow?.status === "drafted" ? "Answer waits for you" : ""
  return [answerWaitingLabelString, reviewLabelString, getCheckString(progressDict), conflictString, replyCountString].filter(Boolean).join(" · ")
}

function getCheckString({ passedCheckInteger, pendingCheckInteger, failedCheckNameStringList: { length: failedCheckInteger } }: PullRequestProgress): string {
  const checkInteger = passedCheckInteger + pendingCheckInteger + failedCheckInteger
  if (!checkInteger) return "No checks yet"
  if (failedCheckInteger) return `${failedCheckInteger} of ${checkInteger} checks failed`
  return pendingCheckInteger ? `${pendingCheckInteger} of ${checkInteger} checks running` : "Checks passed"
}
