"""Language is attached to each queued turn, never to the worker process."""
from pathlib import Path

ENGLISH = """Use English for replies, progress, questions, new cards, reports and conclusions unless
the user explicitly requests another language. This takes precedence over default Russian
language preferences. Preserve existing data, quotations, identifiers, machine-readable
headings and required output formats. For built-in skills read SKILL.en.md and the matching
.en.md references when present. Use the original for English-only files. All permissions,
approval requirements, safety rules and project constraints still apply."""

SKILL_POLICY = """When asked to create, install, modify or attach a skill, read skill_creator_path.
Confirm the level only if unspecified. Card skills are available on every project card but
may only work on the open task. Method skills may change cards in the current method's board.
Tree skills are limited to the current tree. Do not ask for a list of cards. A prior agent's
answer does not count as user selection. Save files in project_skills_root and use
project_skill_command from engine_root for bindings. Choose applicable_project_skills only
by task or explicit command. Read the chosen skill. Opening a card alone never runs one.
Built-in run-monitor needs no project binding. Respect skill_execution_scope and read-only
mode. Skills cannot grant permission to write or execute. For skill_errors report the exact
path and reason and do not claim successful installation."""

INTERVIEW = """Plan the whole experiment for this card, starting with the selected idea.
Read available project files, history and the current report first. Ask one unresolved
question per turn in exactly one fenced question block with a Recommended answer line.
A short reply continues this interview. Cover data, controls, run parameters, metrics,
decision rules, tables and plots. Never invent answers or results. Do not run experiments,
change status, write files or show drafts, report-setup blocks or reviewer feedback.
A separate writer and reviewer handle the first three sections in the background.
Return only the next question, recommendation and any essential context."""


def localized(path: Path, item: dict) -> Path:
    if item.get("language") == "en":
        candidate = path.with_suffix(".en.md")
        if candidate.is_file():
            return candidate
    return path


def adapt_context(ctx: dict) -> None:
    if "project_skill_instructions" in ctx:
        ctx["project_skill_instructions"] = SKILL_POLICY
    for key in ("skill", "skill_creator_path"):
        if ctx.get(key):
            ctx[key] = str(localized(Path(ctx[key]), {"language": "en"}))
    for skill in ctx.get("applicable_project_skills", []):
        if skill.get("source") == "application" and skill.get("path"):
            from koi.agent_chat.project_skills import _metadata
            skill.update(_metadata(localized(Path(skill["path"]), {"language": "en"}), skill["name"]))
            if skill["name"] == "run-monitor":
                skill["display_name"] = "Research with monitoring"
    if "interview_policy" in ctx:
        ctx["interview_policy"] = INTERVIEW
    if "answer_policy" in ctx:
        ctx["answer_policy"] = ctx.get("interview_policy") or (
            "Answer in clear English. Explain evidence and limitations using narrative and answer "
            "from research_database. Consult reports for missing detail. End research answers "
            "with Sources listing each method and experiment used.")
    if ctx.get("purpose") == "make_report":
        ctx["task"] = "Prepare the report for this task following koi-execute-card."
