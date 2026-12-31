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
  pull_request_url: string | null
  created_at: string
  sessionList: SessionRow[]
}

export type RepositoryRow = {
  id: number
  full_name: string
  image: string
  setup_command: string
  test_command: string
  policy_url: string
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
}

export type Overview = {
  isOwner: boolean
  usernameString: string
  settingDict: Setting
  startRefusalString: string
  spendDict: { totalDollarNumber: number; dailyDollarNumber: number; dailySessionInteger: number; runningSessionInteger: number; isPaused: boolean }
  repositoryRowList: RepositoryRow[]
  contributionList: Contribution[]
}

export type Issue = { number: number; title: string; html_url: string; comments: number; labels: { name: string }[]; pull_request?: object }

/** Runs a change, says how it went, and reloads the overview. */
export type ChangeRunner = (doneString: string, runChange: () => Promise<void>) => Promise<void>

export const ARM_LABEL_DICT: Record<Arm, string> = { with_tbc: "With TBC", without_tbc: "Without TBC" }
