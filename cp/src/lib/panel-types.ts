// What /api/cp answers with (src/contributions/control_panel_routes.js). Names with underscores are database columns.
export type Arm = "with_tbc" | "without_tbc"

export type SessionRow = {
  id: number
  arm: Arm
  status: string
  model: string | null
  started_at: string | null
  finished_at: string | null
  activity: string | null
  call_count: number
  token_count: number
  microdollar: number
  test_before: string | null
  test_after: string | null
  tbc_call_count: number | null
  added_line_count: number | null
  removed_line_count: number | null
  summary: string | null
}

export type Contribution = {
  id: number
  repository_id: number
  issue_number: number
  issue_title: string
  status: string
  preferred_arm: Arm | "tie" | null
  judge_reason: string | null
  judge_score_with_tbc: number | null
  judge_score_without_tbc: number | null
  judge_microdollar: number
  criterion_json: string | null
  taken_reason: string | null
  lessonRow: LessonRow | null
  answerRow: AnswerRow | null
  pull_request_url: string | null
  progressDict: PullRequestProgress | null
  progress_at: string | null
  created_at: string
  sessionList: SessionRow[]
}

export type PullRequestProgress = {
  reviewString: "approved" | "changes_requested" | "waiting"
  passedCheckInteger: number
  pendingCheckInteger: number
  failedCheckNameStringList: string[]
  isConflicting: boolean
  replyInteger: number
  lastReplyDict: { authorString: string; textString: string } | null
}

export type Criterion = { criterionString: string; betterArmString: Arm | "tie"; textByArmDict: Record<Arm, string> }

export type LessonRow = { contribution_id: number; principle: string; label: string; rule: string; problem: string; status: string; pull_request_url: string | null }

export type AnswerRow = {
  contribution_id: number
  last_message_at: string
  draft: string | null
  is_code_change_asked: number
  status: string
  messageDictList: { authorString: string; textString: string; sentAtString: string; pathString: string | null }[]
}

export type SuggestionRow = { id: number; full_name: string; star_count: number; issue_number: number; issue_title: string; reason: string; policy_url: string; policy_summary: string }

export type SuggestionCount = { checkedInteger: number; foundInteger: number }

export type RepositoryRow = {
  id: number
  full_name: string
  image: string
  setup_command: string
  test_command: string
  policy_url: string
  is_auto_pick_on: number
  auto_pick_empty_at: string | null
}

export type Setting = {
  isOn: boolean
  agentModelString: string
  agentEffortString: string
  helperModelString: string
  judgeModelString: string
  judgeEffortString: string
  maxSessionDollarNumber: number
  maxDailyDollarNumber: number
  maxTotalDollarNumber: number
  maxDailySessionInteger: number
  maxParallelSessionInteger: number
  maxSessionMinuteInteger: number
  maxOpenPullRequestInteger: number
  suggestedLanguageString: string
  minSuggestedStarInteger: number
  maxSuggestionCheckInteger: number
}

export type Overview = {
  isOwner: boolean
  usernameString: string
  settingDict: Setting
  startRefusalString: string
  spendDict: { totalDollarNumber: number; dailyDollarNumber: number; dailySessionInteger: number; runningSessionInteger: number; isPaused: boolean; isAutoApproveOn: boolean }
  repositoryRowList: RepositoryRow[]
  contributionList: Contribution[]
  suggestionRowList: SuggestionRow[]
  instructionString: string
}

export type Issue = { number: number; title: string; html_url: string; comments: number; labels: { name: string }[] }

/** Runs a change, says how it went, and reloads the overview. */
export type ChangeRunner = <Result>(doneString: string | ((changeResult: Result) => string), runChange: () => Promise<Result>) => Promise<void>

export const ARM_LABEL_DICT: Record<Arm, string> = { with_tbc: "With TBC", without_tbc: "Without TBC" }
