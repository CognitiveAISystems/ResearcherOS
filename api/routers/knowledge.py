from __future__ import annotations

import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock

from pydantic import BaseModel

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse

from api.deps import get_project
from koi.knowledge import (
    knowledge_log_path,
    knowledge_summary,
    render_project_knowledge,
    write_project_knowledge,
)
from koi.adapters.repository import load_project
from koi.adapters.paths import koi_root, repo_root
from koi.knowledge.store import GENERATED_DOC
from koi.agent_chat.conversations import move_document_chats

router = APIRouter(tags=["knowledge"])
MAX_DOCUMENT_BYTES = 5 * 1024 * 1024


def _check_agent_document(project_id, filename):
    from koi.agent_chat.editing import active_edits
    if any(edit["area"] == "knowledge" and edit["project_id"] == project_id
           and (not edit["knowledge_paths"] or f"knowledge/{filename}" in edit["knowledge_paths"]) for edit in active_edits()):
        raise HTTPException(409, "Агент работает с документом. Дождитесь завершения.")


def _document_directory(project_id: str) -> Path:
    root = koi_root(project_id).resolve()
    directory = root / "knowledge"
    if directory.resolve() != directory:
        raise HTTPException(400, "Каталог документации находится вне проекта.")
    directory.mkdir(exist_ok=True)
    return directory


def _document_name(name: str) -> str:
    if not name.strip() or name.startswith(".") or any(
        c in '<>:"/\\|?*' or ord(c) < 32 for c in name
    ):
        raise HTTPException(400, "Недопустимое имя файла.")
    source = Path(name)
    if source.suffix.lower() not in {".md", ".markdown", ".txt", ".html", ".htm"}:
        raise HTTPException(415, "Выберите файл Markdown, HTML или TXT.")
    target_name = source.with_suffix(".html" if source.suffix.lower() in {".html", ".htm"} else ".md").name
    if len(target_name.encode("utf-8")) > 255:
        raise HTTPException(400, "Сократите имя файла.")
    if target_name.casefold() == GENERATED_DOC.casefold():
        raise HTTPException(409, "Это имя использует автоматическая сводка. Переименуйте файл.")
    return target_name


@router.post("/projects/{project_id}/knowledge/documents", status_code=201)
def upload_knowledge_document(project_id: str, file: UploadFile = File(...)):
    get_project(project_id, sync_reports=False)
    name = file.filename or ""
    target_name = _document_name(name)
    data = file.file.read(MAX_DOCUMENT_BYTES + 1)
    if len(data) > MAX_DOCUMENT_BYTES:
        raise HTTPException(413, "Максимальный размер документа — 5 МБ.")
    try:
        content = data.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise HTTPException(400, "Сохраните текстовый файл в кодировке UTF-8.") from error
    if "\0" in content:
        raise HTTPException(400, "В файле должен быть текст документа.")
    directory = _document_directory(project_id)
    # Publish a complete file without overwriting concurrent imports.
    with NamedTemporaryFile(dir=directory, delete=False) as temporary:
        staging = Path(temporary.name)
    try:
        staging.write_text(content, encoding="utf-8")
        os.link(staging, directory / target_name)
    except FileExistsError as error:
        raise HTTPException(409, "Документ с таким именем уже есть. Переименуйте файл.") from error
    finally:
        staging.unlink(missing_ok=True)
    return {"path": f"knowledge/{target_name}"}


@router.post("/projects/{project_id}/knowledge/documents/blank", status_code=201)
def create_blank_document(project_id: str):
    get_project(project_id, sync_reports=False)
    directory = _document_directory(project_id)
    number = 1
    while True:
        name = "Без названия.md" if number == 1 else f"Без названия ({number}).md"
        try:
            (directory / name).touch(exist_ok=False)
            return {"path": f"knowledge/{name}"}
        except FileExistsError:
            number += 1


class DocumentEdit(BaseModel):
    name: str
    content: str
    previous_content: str


_document_edit_lock = Lock()


@router.delete("/projects/{project_id}/knowledge/documents/{filename}")
def delete_document(project_id: str, filename: str):
    _check_agent_document(project_id, filename)
    get_project(project_id, sync_reports=False)
    if _document_name(filename) != filename:
        raise HTTPException(400, "Требуется название файла Markdown.")
    target = _document_directory(project_id) / filename
    with _document_edit_lock:
        if target.is_symlink() or not target.is_file():
            raise HTTPException(404, "Документ не найден.")
        move_document_chats(project_id, f"knowledge/{filename}", None)
        target.unlink()
    return {"path": f"knowledge/{filename}"}


@router.put("/projects/{project_id}/knowledge/documents/{filename}")
def save_document(project_id: str, filename: str, edit: DocumentEdit):
    _check_agent_document(project_id, filename)
    get_project(project_id, sync_reports=False)
    directory = _document_directory(project_id)
    for name in (filename, edit.name):
        if not name.endswith(".md") or _document_name(name) != name:
            raise HTTPException(400, "Требуется название файла Markdown.")
    if len(edit.content.encode()) > MAX_DOCUMENT_BYTES or "\0" in edit.content:
        raise HTTPException(400, "Документ должен содержать текст объёмом до 5 МБ.")
    source = directory / filename
    target = directory / edit.name
    with _document_edit_lock:
        if source.is_symlink() or not source.is_file():
            raise HTTPException(404, "Документ не найден.")
        if source.read_text(encoding="utf-8") != edit.previous_content:
            raise HTTPException(409, "Документ изменился. Скопируйте правки перед повторным открытием.")
        with NamedTemporaryFile(dir=directory, delete=False) as temp:
            staging = Path(temp.name)
        try:
            staging.write_text(edit.content, encoding="utf-8")
            if filename == edit.name:
                os.replace(staging, source)
            else:
                os.link(staging, target)
                try:
                    move_document_chats(project_id, f"knowledge/{filename}", f"knowledge/{edit.name}")
                    source.unlink()
                except OSError:
                    target.unlink()
                    raise
        except FileExistsError as error:
            raise HTTPException(409, "Файл с таким названием уже есть.") from error
        finally:
            staging.unlink(missing_ok=True)
    return {"path": f"knowledge/{edit.name}"}


def _resolve_project_markdown_path(project_id: str, path: str) -> Path:
    """Markdown under ``koi-structure/`` or repo ``docs/*.md``."""
    raw = path.strip().lstrip("/")
    if not raw or ".." in Path(raw).parts:
        raise HTTPException(status_code=400, detail="Invalid path")
    koi = koi_root(project_id).resolve()
    repo = repo_root(project_id).resolve()

    target = (koi / raw).resolve()
    if target.parent == koi / "knowledge" and target.suffix == ".html" and target.is_file():
        return target
    if target.is_relative_to(koi) and target.suffix == ".md":
        if target.is_file():
            return target

    if raw.startswith("docs/"):
        doc_target = (repo / raw).resolve()
        if (
            doc_target.is_relative_to(repo)
            and doc_target.suffix == ".md"
            and doc_target.is_file()
        ):
            return doc_target

    raise HTTPException(status_code=404, detail=f"Файл не найден: {path}")


def _resolve_project_asset_path(project_id: str, path: str) -> Path:
    raw = path.strip().lstrip("/")
    if not raw or ".." in Path(raw).parts:
        raise HTTPException(status_code=400, detail="Invalid path")
    koi = koi_root(project_id).resolve()
    repo = repo_root(project_id).resolve()

    target = (koi / raw).resolve()
    if target.is_relative_to(koi) and target.is_file():
        return target

    if raw.startswith("docs/"):
        doc_target = (repo / raw).resolve()
        if doc_target.is_relative_to(repo) and doc_target.is_file():
            return doc_target

    raise HTTPException(status_code=404, detail=f"Файл не найден: {path}")


@router.get("/projects/{project_id}/knowledge")
def get_project_knowledge(project_id: str):
    project = get_project(project_id, sync_reports=False)
    try:
        write_project_knowledge(project)
    except Exception:  # noqa: BLE001
        pass
    return PlainTextResponse(
        render_project_knowledge(project),
        media_type="text/markdown; charset=utf-8",
    )


@router.get("/projects/{project_id}/knowledge/summary")
def get_project_knowledge_summary(project_id: str):
    project = load_project(project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    try:
        write_project_knowledge(project)
    except Exception:  # noqa: BLE001
        pass
    return knowledge_summary(project)


@router.get("/projects/{project_id}/knowledge/log")
def get_project_knowledge_log(project_id: str):
    get_project(project_id, sync_reports=False)
    path = knowledge_log_path(project_id)
    text = path.read_text(encoding="utf-8") if path.exists() else (
        "# Журнал базы знаний\n\n_Записей пока нет — журнал наполняется автоматически "
        "при сохранении проекта (вердикты, инсайты, новые документы)._\n"
    )
    return PlainTextResponse(text, media_type="text/markdown; charset=utf-8")


@router.get("/projects/{project_id}/knowledge/file")
def get_project_knowledge_file(project_id: str, path: str):
    get_project(project_id, sync_reports=False)
    target = _resolve_project_markdown_path(project_id, path)
    return PlainTextResponse(
        target.read_text(encoding="utf-8"), media_type="text/markdown; charset=utf-8"
    )


@router.get("/projects/{project_id}/knowledge/asset")
def get_project_knowledge_asset(project_id: str, path: str) -> FileResponse:
    get_project(project_id, sync_reports=False)
    target = _resolve_project_asset_path(project_id, path)
    return FileResponse(target)
