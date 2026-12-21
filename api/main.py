"""FastAPI application — thin HTTP layer over koi services."""

from __future__ import annotations

from typing import Annotated

from fastapi import FastAPI, HTTPException, Query
from koi import experiments
from fastapi.middleware.cors import CORSMiddleware

from api.routers import agents, collaboration, composites, glossary, cursor, desktop, knowledge, library, meta, pages, paper, programs, projects, review, sync, voice, widgets

app = FastAPI(
    title="KOI API",
    description="Agile for Science — hypothesis tree + kanban, persisted as Markdown",
    version="0.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

for router in (
    meta.router,
    glossary.router,
    library.router,
    programs.router,
    composites.router,
    projects.router,
    pages.router,
    knowledge.router,
    paper.router,
    collaboration.router,
    review.router,
    agents.router,
    voice.router,
    cursor.router,
    desktop.router,
    sync.router,
    widgets.router,
):
    app.include_router(router)


@app.get("/projects/{project_id}/experiments/{run_id}/journal")
def experiment_journal(project_id: str, run_id: str):
    try:
        return experiments.journal(project_id, run_id)
    except (ValueError, KeyError, OSError):
        raise HTTPException(404, "Не удалось открыть журнал запуска") from None


@app.get("/projects/{project_id}/experiments/panel")
def experiment_panel(project_id: str):
    return experiments.panel(project_id)


@app.get("/projects/{project_id}/experiments")
def experiment_runs(
    project_id: str,
    run: Annotated[list[str] | None, Query()] = None,
    metric: Annotated[list[str] | None, Query()] = None,
):
    return experiments.snapshot(project_id, chart_runs=run, chart_metrics=metric)


@app.on_event("startup")
def _startup() -> None:
    from koi.adapters.project_discovery_watch import start_project_discovery_watch
    from koi.adapters.project_install import repair_installed_research_links
    from koi.adapters.settings_store import load_env_file
    from koi.agent_chat.interrupt import interrupt_open_turns

    load_env_file()
    interrupt_open_turns()
    repair_installed_research_links()
    start_project_discovery_watch()
    from koi.agent_chat.git_changes import start as start_git_changes

    start_git_changes()
    from koi.projects.done_research_auto import kick_recent

    kick_recent()
    from koi.agent_chat.setup_pipeline import resume_pending

    resume_pending()
    experiments.start()
    from koi.agent_chat import workflows
    workflows.start()


@app.on_event("shutdown")
def _shutdown() -> None:
    from koi.agent_chat import workflows
    workflows.STOP.set()
    experiments.STOP.set()
    from koi.agent_chat.interrupt import interrupt_open_turns

    try:
        interrupt_open_turns()
    except Exception:
        pass
    from koi.adapters.project_discovery_watch import stop_project_discovery_watch

    stop_project_discovery_watch()
    from koi.agent_chat.git_changes import stop as stop_git_changes

    stop_git_changes()
    from koi.paper.collaboration.session import shutdown_all_sessions

    shutdown_all_sessions()
