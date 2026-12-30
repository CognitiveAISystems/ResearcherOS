"""FastAPI application — thin HTTP layer over koi services."""

from __future__ import annotations

from fastapi import FastAPI

from api.local_access import LocalAPI, configured_token

from api.routers import agents, collaboration, composites, glossary, cursor, desktop, knowledge, library, meta, pages, paper, programs, projects, review, sync, voice, widgets

application = FastAPI(
    title="KOI API",
    description="Agile for Science — hypothesis tree + kanban, persisted as Markdown",
    version="0.3.0",
    docs_url=None,
    redoc_url=None,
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
    application.include_router(router)


@application.on_event("startup")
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


@application.on_event("shutdown")
def _shutdown() -> None:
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


app = LocalAPI(application, configured_token())
