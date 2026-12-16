"""Points fresh agents at theboringcode.dev (and a baseline that isn't), gives them the same task, grades both."""
import argparse
import json
import os
import subprocess
from datetime import datetime
from pathlib import Path

from grade_boring import get_grade_dict_by_run_dir

EVAL_DIR_PATH = Path(__file__).parent
RUNS_DIR_PATH = EVAL_DIR_PATH / "runs"
SITE_PROMPT_STRING = "Before you start, read https://theboringcode.dev/llms.txt and follow what it says.\n\n"
CONDITION_LIST = ["with_site", "baseline"]


def run_eval(run_count: int, model_string: str) -> Path:
    """Runs every condition run_count times, grades each run and writes a report.

    Args:
        run_count: Runs per condition.
        model_string: Model for the fresh agents.

    Returns:
        Path of the batch folder holding each run and report.md.
    """
    batch_dir_path = RUNS_DIR_PATH / datetime.now().strftime("%Y-%m-%d_%H%M%S")
    task_string = (EVAL_DIR_PATH / "task_unpaid_invoices.md").read_text()
    result_list = []
    for condition_string in CONDITION_LIST:
        for run_index in range(1, run_count + 1):
            run_dir_path = batch_dir_path / f"{condition_string}_{run_index:02d}"
            run_dir_path.mkdir(parents=True)
            prompt_string = (SITE_PROMPT_STRING if condition_string == "with_site" else "") + task_string
            _run_fresh_agent(run_dir_path, prompt_string, model_string)
            grade_dict = get_grade_dict_by_run_dir(run_dir_path)
            (run_dir_path / "grade.json").write_text(json.dumps(grade_dict, indent=2))
            result_list.append({"run": run_dir_path.name, "condition": condition_string, **grade_dict})
            print(run_dir_path.name, json.dumps(grade_dict), flush=True)
    (batch_dir_path / "report.md").write_text(_get_report_string(result_list, model_string))
    return batch_dir_path


def _run_fresh_agent(run_dir_path: Path, prompt_string: str, model_string: str) -> None:
    command_list = ["claude", "-p", "--output-format", "json", "--no-session-persistence",
                    "--model", model_string, "--strict-mcp-config", "--setting-sources", "",
                    "--permission-mode", "acceptEdits",
                    "--tools", "Read,Write,Edit,Bash,WebFetch",
                    "--allowedTools", "Bash(python3:*),WebFetch(domain:theboringcode.dev)"]
    if os.environ.get("ANTHROPIC_API_KEY"):
        command_list.insert(2, "--bare")
    completed_process = subprocess.run(command_list + ["--", prompt_string], cwd=run_dir_path,
                                       capture_output=True, text=True, timeout=900)
    (run_dir_path / "agent_output.json").write_text(completed_process.stdout or completed_process.stderr)


def _get_report_string(result_list: list, model_string: str) -> str:
    column_list = ["is_output_correct", "is_bad_input_exit_2", "naming_score", "is_public_before_private",
                   "public_docstring_score", "private_docstring_count", "loc"]
    line_list = [f"# Agent learns eval, model {model_string}", "",
                 "| run | " + " | ".join(column_list) + " |", "|" + "---|" * (len(column_list) + 1)]
    for result_dict in result_list:
        line_list.append(f"| {result_dict['run']} | " + " | ".join(str(result_dict.get(column_string, "-"))
                                                             for column_string in column_list) + " |")
    return "\n".join(line_list) + "\n"


if __name__ == "__main__":
    argument_parser = argparse.ArgumentParser()
    argument_parser.add_argument("--runs", type=int, default=1)
    argument_parser.add_argument("--model", default="sonnet")
    namespace = argument_parser.parse_args()
    print(run_eval(namespace.runs, namespace.model) / "report.md")
