from __future__ import annotations

from fastapi import APIRouter, HTTPException

from api.schemas import CreateProgramBody, MoveProgramTreeBody
from koi.laboratory.programs import (
    create_program,
    grouped_projects,
    list_programs,
    load_laboratory,
    move_tree,
    undo_tree_move,
    program_summary,
)

router = APIRouter(tags=["programs"])


@router.get("/laboratory")
def get_laboratory() -> dict:
    return load_laboratory()


@router.get("/programs")
def get_programs() -> list[dict]:
    return list_programs()


@router.get("/programs/{program_id}")
def get_program(program_id: str) -> dict:
    summary = program_summary(program_id)
    if summary is None:
        raise HTTPException(404, "Program not found")
    return summary


@router.post("/programs")
def post_program(body: CreateProgramBody) -> dict:
    return create_program(body.title, body.description)


@router.get("/projects/grouped")
def projects_grouped() -> dict:
    return grouped_projects()


@router.post("/programs/move-tree")
def post_move_tree(body: MoveProgramTreeBody) -> dict:
    try:
        return move_tree(body.tree_id, body.source_id, body.destination_id, body.before_id)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    except (KeyError, OSError) as error:
        raise HTTPException(409, "Не удалось сохранить состав программ. Проверьте доступ к файлам деревьев.") from error

@router.post("/programs/move-tree/{token}/undo")
def undo_move(token: str) -> dict:
    try:
        return undo_tree_move(token)
    except (KeyError, ValueError, OSError) as error:
        raise HTTPException(409, str(error)) from error
