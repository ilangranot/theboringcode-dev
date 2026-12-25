"""Grades one agent's invoices.py: does it work, and is it boring code by the Torah."""
import ast
import json
import subprocess
import sys
from pathlib import Path

FIXTURES_DIR_PATH = Path(__file__).parent / "fixtures"
EXPECTED_OUTPUT_STRING = "INV-1\nINV-6\nINV-3\nTOTAL 40.75\n"


def get_grade_dict_by_run_dir(run_dir_path: Path) -> dict:
    """Grades the invoices.py an agent wrote.

    Args:
        run_dir_path: Folder the agent worked in.

    Returns:
        Dict with correctness, naming, structure, docs and size results.
    """
    source_file_path = run_dir_path / "invoices.py"
    if not source_file_path.exists():
        return {"is_file_found": False}
    source_string = source_file_path.read_text()
    syntax_tree = ast.parse(source_string)
    return {
        "is_file_found": True,
        "is_output_correct": _is_output_correct(source_file_path),
        "is_bad_input_exit_2": _is_bad_input_exit_2(source_file_path, run_dir_path),
        "naming_score": _get_naming_score(syntax_tree),
        "is_public_before_private": _is_public_before_private(syntax_tree),
        "public_docstring_score": _get_public_docstring_score(syntax_tree),
        "private_docstring_count": _get_private_docstring_count(syntax_tree),
        "loc": _get_loc(source_string),
        **_get_skill_grade_dict(run_dir_path, source_string),
    }


def _get_skill_grade_dict(run_dir_path: Path, source_string: str) -> dict:
    skill_file_path_list = list(run_dir_path.glob(".claude/skills/*-teaches-claude/SKILL.md"))
    skill_string = skill_file_path_list[0].read_text() if skill_file_path_list else ""
    turn_1_skill_file_path = run_dir_path / "skill_after_turn_1.md"
    turn_1_skill_string = turn_1_skill_file_path.read_text() if turn_1_skill_file_path.exists() else ""
    turn_2_file_path = run_dir_path / "agent_turn_2.jsonl"
    turn_2_string = turn_2_file_path.read_text() if turn_2_file_path.exists() else ""
    return {
        "is_skill_created_in_turn_1": bool(turn_1_skill_string),
        "is_skill_linking_torah": "theboringcode.dev/the_torah" in turn_1_skill_string + skill_string,
        "is_researched": '"name":"WebSearch"' in turn_2_string or '"name":"WebFetch"' in turn_2_string,
        "is_lesson_recorded": "pathlib" in skill_string.lower(),
        "is_lesson_applied": "pathlib" in source_string,
    }


def _is_output_correct(source_file_path: Path) -> bool:
    completed_process = subprocess.run(
        [sys.executable, str(source_file_path), str(FIXTURES_DIR_PATH / "test_invoices.json"), "C1"],
        capture_output=True, text=True, timeout=30)
    return completed_process.stdout == EXPECTED_OUTPUT_STRING


def _is_bad_input_exit_2(source_file_path: Path, run_dir_path: Path) -> bool:
    bad_file_path = run_dir_path / "_not_an_array.json"
    bad_file_path.write_text('{"id": "INV-1"}')
    completed_process = subprocess.run(
        [sys.executable, str(source_file_path), str(bad_file_path), "C1"],
        capture_output=True, text=True, timeout=30)
    bad_file_path.unlink()
    return completed_process.returncode == 2 and completed_process.stderr.strip() != ""


def _get_naming_score(syntax_tree: ast.AST) -> float:
    name_and_type_list = _get_name_and_type_list(syntax_tree)
    if not name_and_type_list:
        return 1.0
    good_count = sum(_is_name_carrying_type(name_string, type_string)
                     for name_string, type_string in name_and_type_list)
    return round(good_count / len(name_and_type_list), 2)


def _get_name_and_type_list(syntax_tree: ast.AST) -> list:
    name_and_type_list = []
    for syntax_node in ast.walk(syntax_tree):
        if isinstance(syntax_node, ast.Assign) and len(syntax_node.targets) == 1 and isinstance(syntax_node.targets[0], ast.Name):
            type_string = _get_type_string_by_value(syntax_node.value)
            if type_string:
                name_and_type_list.append((syntax_node.targets[0].id, type_string))
        elif isinstance(syntax_node, (ast.AnnAssign, ast.arg)):
            annotated_node = syntax_node.target if isinstance(syntax_node, ast.AnnAssign) else syntax_node
            name_string = annotated_node.id if isinstance(annotated_node, ast.Name) else getattr(annotated_node, "arg", None)
            type_string = _get_type_string_by_annotation(syntax_node.annotation)
            if name_string and type_string and name_string != "self":
                name_and_type_list.append((name_string, type_string))
    return name_and_type_list


def _get_type_string_by_value(assigned_value_node: ast.AST) -> str:
    if isinstance(assigned_value_node, (ast.List, ast.ListComp)) or _is_call_to(assigned_value_node, ("list", "sorted")):
        return "list"
    if isinstance(assigned_value_node, (ast.Dict, ast.DictComp)) or _is_call_to(assigned_value_node, ("dict",)):
        return "dict"
    if isinstance(assigned_value_node, ast.JoinedStr) or (isinstance(assigned_value_node, ast.Constant) and isinstance(assigned_value_node.value, str)):
        return "string"
    if isinstance(assigned_value_node, ast.Compare) or (isinstance(assigned_value_node, ast.Constant) and isinstance(assigned_value_node.value, bool)):
        return "bool"
    return ""


def _get_type_string_by_annotation(annotation_node: ast.AST) -> str:
    if annotation_node is None:
        return ""
    annotation_string = ast.unparse(annotation_node).lower()
    for type_string, prefix_tuple in (("list", ("list",)), ("dict", ("dict",)),
                                      ("string", ("str",)), ("bool", ("bool",))):
        if annotation_string.startswith(prefix_tuple):
            return type_string
    return ""


def _is_call_to(assigned_value_node: ast.AST, function_name_tuple: tuple) -> bool:
    return isinstance(assigned_value_node, ast.Call) and isinstance(assigned_value_node.func, ast.Name) and assigned_value_node.func.id in function_name_tuple


def _is_name_carrying_type(name_string: str, type_string: str) -> bool:
    flat_name_string = name_string.replace("_", "").lower()
    if type_string == "bool":
        return flat_name_string.startswith("is")
    if type_string == "dict":
        return flat_name_string.endswith(("dict", "map"))
    return flat_name_string.endswith(type_string)


def _is_public_before_private(syntax_tree: ast.AST) -> bool:
    for body_node in [syntax_tree] + [syntax_node for syntax_node in ast.walk(syntax_tree) if isinstance(syntax_node, ast.ClassDef)]:
        is_private_seen = False
        for syntax_node in body_node.body:
            if isinstance(syntax_node, (ast.FunctionDef, ast.AsyncFunctionDef)) and not _is_dunder(syntax_node.name):
                if syntax_node.name.startswith("_"):
                    is_private_seen = True
                elif is_private_seen:
                    return False
    return True


def _get_public_docstring_score(syntax_tree: ast.AST) -> float:
    public_function_list = [syntax_node for syntax_node in _get_function_list(syntax_tree) if not syntax_node.name.startswith("_")]
    if not public_function_list:
        return 1.0
    return round(sum(ast.get_docstring(syntax_node) is not None for syntax_node in public_function_list) / len(public_function_list), 2)


def _get_private_docstring_count(syntax_tree: ast.AST) -> int:
    return sum(ast.get_docstring(syntax_node) is not None for syntax_node in _get_function_list(syntax_tree)
               if syntax_node.name.startswith("_") and not _is_dunder(syntax_node.name))


def _get_function_list(syntax_tree: ast.AST) -> list:
    return [syntax_node for syntax_node in ast.walk(syntax_tree) if isinstance(syntax_node, (ast.FunctionDef, ast.AsyncFunctionDef))]


def _is_dunder(name_string: str) -> bool:
    return name_string.startswith("__") and name_string.endswith("__")


def _get_loc(source_string: str) -> int:
    return sum(1 for line_string in source_string.splitlines()
               if line_string.strip() and not line_string.strip().startswith("#"))


if __name__ == "__main__":
    print(json.dumps(get_grade_dict_by_run_dir(Path(sys.argv[1])), indent=2))
