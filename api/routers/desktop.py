"""Machine-local desktop application settings."""

from __future__ import annotations

from base64 import b64decode
from contextlib import ExitStack
from uuid import UUID
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from api.schemas import AgentChatAttachment, DesktopWorkspaceBody, MAX_CHAT_ATTACHMENTS, MAX_CHAT_ATTACHMENT_BYTES
from koi.adapters.desktop_onboarding import (
    connect_git_project,
    find_existing_trees,
    inspect_existing_projects,
    inspect_existing_tree,
    inspect_git_project,
)
from koi.adapters.onboarding_interview import (
    InterviewError,
    attach_program,
    finish_interview,
    interrupted_tree,
    reply_interview,
    resolve_program,
    start_interview,
)
from koi.adapters.desktop_workspace import (
    archived_tree_ids,
    save_archived_tree_ids,
    selected_workspace_root,
    set_workspace_root,
)
from koi.adapters.project_mount import tree_dir_for
from koi.adapters.workspace import reset_workspace_cache


router = APIRouter(tags=["desktop"])


class DesktopFolderBody(BaseModel):
    path: str = Field(min_length=1)
    branch: str | None = None
    workspace_root: str | None = None


class DesktopConnectBody(BaseModel):
    repo_path: str = Field(min_length=1)
    workspace_root: str = Field(min_length=1)
    require_existing: bool | None = None
    program_id: str | None = None
    program_title: str | None = None
    branch: str | None = None


class DesktopInterviewReplyBody(BaseModel):
    progress_id: UUID | None = None
    language: Literal["ru", "en"] = "ru"
    repo_path: str | None = None
    answer: str = Field(default="", max_length=12000)
    decision: str = "answer"
    branch: str | None = None
    phase: str | None = None
    session_id: str | None = None
    cli_agent: str | None = None
    cli_model: str | None = Field(default=None, max_length=300)
    codex_profile: str | None = Field(default=None, max_length=80, pattern=r"^[A-Za-z0-9_][A-Za-z0-9_.-]*$")
    codex_effort: Literal["low", "medium", "high", "xhigh"] | None = None
    attachments: list[AgentChatAttachment] = Field(default_factory=list, max_length=MAX_CHAT_ATTACHMENTS)
    node: dict | None = None


class TreeInterviewStartBody(BaseModel):
    language: Literal["ru", "en"] = "ru"
    restart: bool = False
    repo_path: str | None = None
    workspace_root: str | None = None
    program_id: str | None = None
    program_title: str | None = None
    branch: str | None = None
    project_tag: str | None = None
    title: str = "Новый проект"
    session_id: str | None = None
    onboarding: bool = False


class TreeInterviewFinishBody(BaseModel):
    program_title: str | None = None
    path: str | None = None
    branch: str | None = None
    session_id: str | None = None


@router.get("/desktop/onboarding/tree-locations")
def get_existing_tree_locations() -> dict:
    return {"trees": find_existing_trees()}


@router.get("/desktop/onboarding/default-location")
def get_default_research_location() -> dict:
    documents = Path.home() / "Documents"
    return {
        "workspace_root": str(documents),
        "research_root": str(documents / "tree"),
    }


@router.get("/desktop/workspace-root")
def get_desktop_workspace_root() -> dict:
    root = selected_workspace_root()
    return {"workspace_root": str(root) if root is not None else None}


@router.put("/desktop/workspace-root")
def put_desktop_workspace_root(body: DesktopWorkspaceBody) -> dict:
    try:
        requested = Path(body.workspace_root).expanduser().resolve(strict=True)
        if requested == (Path.home() / "Documents").resolve():
            tree_dir_for(requested).mkdir(parents=True, exist_ok=True)
        root = set_workspace_root(body.workspace_root)
    except (ValueError, OSError) as exc:
        raise HTTPException(400, str(exc)) from exc
    reset_workspace_cache()
    return {"workspace_root": str(root)}


@router.post("/desktop/onboarding/existing-projects")
def post_existing_projects(body: DesktopFolderBody) -> dict:
    try:
        return inspect_existing_projects(body.path)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/desktop/onboarding/existing-tree")
def post_existing_tree(body: DesktopFolderBody) -> dict:
    try:
        return inspect_existing_tree(body.path)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/desktop/onboarding/git-project")
def post_git_project(body: DesktopFolderBody) -> dict:
    try:
        project = inspect_git_project(body.path, workspace_raw=body.workspace_root)
        for tree in project["trees"]:
            if interrupted_tree(Path(project["repo_path"]), tree):
                tree["resume_interview"] = True
        return project
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/desktop/onboarding/connect")
def post_connect_project(body: DesktopConnectBody) -> dict:
    try:
        result = connect_git_project(
            body.repo_path, body.workspace_root, require_existing=body.require_existing, branch=body.branch
        )
        program = resolve_program(body.program_id, body.program_title)
        if program is not None:
            attach_program(body.repo_path, program)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    reset_workspace_cache()
    return result


@router.post("/desktop/onboarding/interview/start")
def post_start_interview(body: TreeInterviewStartBody) -> dict:
    try:
        return start_interview(
            body.repo_path,
            body.workspace_root,
            resolve_program(body.program_id, body.program_title),
            branch=body.branch,
            project_tag=body.project_tag,
            title=body.title,
            session_id=body.session_id,
            onboarding=body.onboarding,
            restart=body.restart,
            language=body.language,
        )
    except (ValueError, InterviewError, OSError) as exc:
        raise HTTPException(400, str(exc)) from exc


# Only the caller knows this per-turn ID. Never retain CLI output or tool arguments.
_interview_progress: dict[UUID, dict] = {}


def _interview_update(event: dict) -> dict | None:
    kind = event.get("type")
    item = event.get("item") or {}
    if kind == "draft_requested":
        return {"urgent": True, "stage": "draft", "message": ""}
    if kind in ("item.started", "item.completed") and item.get("type") == "command_execution":
        if kind == "item.started":
            return {"stage": "command"}
        return {"stage": "done" if item.get("exit_code") == 0 else "failed"}
    if kind in ("tool_call", "tool_use") or item.get("type") == "mcp_tool_call":
        return {"stage": "tool"}
    if kind == "assistant":
        parts = event.get("message", {}).get("content", [])
        text = "".join(p.get("text", "") for p in parts if p.get("type") == "text")
        if not text and any(p.get("type") == "tool_use" for p in parts):
            return {"stage": "tool"}
    elif kind == "item.completed" and item.get("type") == "agent_message":
        text = item.get("text")
    elif kind == "text":
        text = (event.get("part") or {}).get("text")
    else:
        return None
    if not isinstance(text, str) or not text.strip():
        return None
    if any(mark in text for mark in ("{", "}", "`" * 3)):
        return {"stage": "building", "message": ""}
    return {"stage": "message", "message": text.strip()[:500]}


@router.get("/desktop/onboarding/interview/progress/{progress_id}")
async def interview_progress(progress_id: UUID) -> dict:
    return _interview_progress.get(progress_id, {})


@router.post("/desktop/onboarding/interview/reply")
def post_interview_reply(body: DesktopInterviewReplyBody) -> dict:
    try:
        with ExitStack() as stack:
            paths = []
            if body.attachments:
                folder = Path(stack.enter_context(TemporaryDirectory(prefix="researchos-interview-")))
                size = 0
                for index, file in enumerate(body.attachments):
                    data = b64decode(file.data, validate=True)
                    size += len(data)
                    if size > MAX_CHAT_ATTACHMENT_BYTES:
                        raise ValueError("Общий размер вложений превышает 10 МБ.")
                    name = Path(file.name.replace("\\", "/")).name
                    target = folder / f"{index + 1}-{name}"
                    target.write_bytes(data)
                    paths.append(str(target))
            codex = {key: getattr(body, key) for key in ("codex_profile", "codex_effort") if getattr(body, key)}
            progress = None
            if body.progress_id:
                key = body.progress_id
                if key in _interview_progress:
                    raise ValueError("Этот запрос уже выполняется.")
                _interview_progress[key] = {}
                stack.callback(_interview_progress.pop, key, None)

                def progress(event):
                    update = _interview_update(event)
                    if update:
                        _interview_progress[key] = {**_interview_progress[key], **update}

            return reply_interview(body.repo_path, body.answer, body.decision, branch=body.branch,
                                   phase=body.phase, session_id=body.session_id, cli_agent=body.cli_agent,
                                   cli_model=body.cli_model, node_payload=body.node,
                                   attachment_paths=paths, codex_options=codex, language=body.language, progress=progress)

    except (ValueError, InterviewError, OSError) as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/desktop/onboarding/interview/finish")
def post_finish_interview(body: TreeInterviewFinishBody) -> dict:
    try:
        result = finish_interview(body.path, branch=body.branch, session_id=body.session_id, program_title=body.program_title)
    except (ValueError, InterviewError, OSError) as exc:
        raise HTTPException(400, str(exc)) from exc
    reset_workspace_cache()
    return result


class ArchivedTreesBody(BaseModel):
    ids: list[str] = Field(max_length=10000)


@router.get("/desktop/archived-trees")
def get_archived_trees() -> dict:
    try:
        return {"ids": archived_tree_ids()}
    except (OSError, ValueError) as exc:
        raise HTTPException(500, "Cannot read archived projects settings") from exc


@router.put("/desktop/archived-trees")
def put_archived_trees(body: ArchivedTreesBody) -> dict:
    try:
        return {"ids": save_archived_tree_ids(body.ids)}
    except OSError as exc:
        raise HTTPException(500, "Cannot save archived projects settings") from exc
