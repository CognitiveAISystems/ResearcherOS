"""Pydantic request/response bodies for the HTTP API."""

from __future__ import annotations

from typing import Annotated, Optional, Literal

from pydantic import AfterValidator, BaseModel, Field

from koi.core.models import EdgeType, NodeType, ResearchQuestionCertainty
from koi.adapters.env_file import is_single_line


class CreateProjectBody(BaseModel):
    root_type: NodeType = NodeType.PROBLEM
    title: str = Field(min_length=1)
    description: str = ""
    tag: str = Field(min_length=1, max_length=48)
    program_id: Optional[str] = None
    program_title: Optional[str] = None


class DesktopWorkspaceBody(BaseModel):
    workspace_root: str = Field(min_length=1)


class CreateProgramBody(BaseModel):
    title: str = Field(min_length=1)
    description: str = ""


class MoveProgramTreeBody(BaseModel):
    tree_id: str = Field(min_length=1)
    source_id: str
    destination_id: str
    before_id: str | None = None


class CreateNodeBody(BaseModel):
    edge_type: EdgeType = EdgeType.DIRECTION
    edge_label: str = ""
    parent_id: str
    node_type: NodeType
    title: str = Field(min_length=1)
    description: str = ""


class ResearchQuestionBody(BaseModel):
    id: Optional[str] = None
    question: str = Field(min_length=1)
    answer: str = ""
    narrative: str = ""
    certainty: ResearchQuestionCertainty = ResearchQuestionCertainty.DEFINITE
    importance: int = Field(default=3, ge=1, le=5)
    card_id: Optional[str] = None


class UpdateNodeBody(BaseModel):
    root_type: Optional[NodeType] = None
    edge_type: Optional[EdgeType] = None
    edge_label: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    research_questions: Optional[list[ResearchQuestionBody]] = None


class UpdateTagBody(BaseModel):
    name: str
    color: str


class UpdateCardBody(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    column_id: Optional[str] = None
    tags: Optional[list[str]] = None
    depends_on: Optional[list[str]] = None
    pinned: Optional[bool] = None
    favorite: Optional[bool] = None


class CreateCardBody(BaseModel):
    column_id: str = "backlog"
    title: str = Field(min_length=1)
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    depends_on: list[str] = Field(default_factory=list)


class CardReportBody(BaseModel):
    content: str = ""


class BoardPayload(BaseModel):
    id: str
    owner_node_id: str
    columns: list
    cards: list


class LiteratureSearchBody(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=10, ge=1, le=50)


class LibraryDiscoverBody(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=10, ge=1, le=50)


class ReviewSetBody(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=10, ge=1, le=50)
    papers: list[dict] = Field(default_factory=list)


class ProjectPaperReviewBody(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=10, ge=1, le=50)
    papers: list[dict] = Field(default_factory=list)


class ReviewAgentBody(BaseModel):
    query: Optional[str] = None
    limit: int = Field(default=10, ge=1, le=50)
    refresh: bool = False
    download_pdfs: bool = True
    papers: list[dict] = Field(default_factory=list)


class PaperQuestionAgentBody(BaseModel):
    question: str = Field(min_length=1)
    limit: int = Field(default=10, ge=1, le=50)
    refresh: bool = False
    download_pdfs: bool = True
    papers: list[dict] = Field(default_factory=list)


class CliSettings(BaseModel):
    cli_agent: Optional[str] = None
    cli_model: Optional[str] = None
    codex_profile: Optional[str] = Field(default=None, max_length=80, pattern=r"^[A-Za-z0-9_][A-Za-z0-9_.-]*$")
    codex_effort: Optional[Literal["low", "medium", "high", "xhigh"]] = None


class LiteratureClusterBody(CliSettings):
    question: str = Field(min_length=1)
    refresh: bool = False
    download_pdfs: bool = True
    papers: list[dict] = Field(default_factory=list)


class RelatedWorksAnswerBody(BaseModel):
    markdown: str = Field(min_length=1)


class RelatedWorksBody(BaseModel):
    problem: str = Field(min_length=1)
    cluster_keys: list[str] = Field(default_factory=list)


class TranslateToEnglishBody(BaseModel):
    text: str = Field(min_length=1)


class ZoteroConnectBody(BaseModel):
    api_key: str = Field(min_length=1)
    user_id: Optional[str] = None


class ZoteroCollectionsBody(BaseModel):
    api_key: str = Field(min_length=1)
    user_id: Optional[str] = None


class ZoteroImportBody(BaseModel):
    api_key: str = Field(min_length=1)
    user_id: Optional[str] = None
    limit: int = Field(default=50, ge=1, le=100)
    collection_key: Optional[str] = None


class ZoteroLinkBody(BaseModel):
    api_key: str = Field(min_length=1)
    user_id: str = ""
    username: str = ""
    collection_key: str = ""
    collection_name: str = ""


class LiteratureSelectionPaper(BaseModel):
    url: str = Field(min_length=1, max_length=500)
    title: str = ""
    authors: str = ""
    year: str = ""


class LiteratureSelectionBody(BaseModel):
    papers: list[LiteratureSelectionPaper] = Field(default_factory=list, max_length=400)


class ConversationReadBody(BaseModel):
    answer_id: str = Field(min_length=1)


MAX_CHAT_ATTACHMENTS = 5
MAX_CHAT_ATTACHMENT_BYTES = 10 * 1024 * 1024
MAX_CHAT_ATTACHMENT_BASE64 = 4 * ((MAX_CHAT_ATTACHMENT_BYTES + 2) // 3)


class AgentChatAttachment(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    data: str = Field(max_length=MAX_CHAT_ATTACHMENT_BASE64)


class AgentChatBody(CliSettings):
    trusted_opencode: bool = Field(default=False, strict=True)
    language: Literal["ru", "en"] = "ru"
    research_scope: Optional[Literal["tree", "method"]] = None
    project_id: Optional[str] = Field(default=None, min_length=1)
    question: str = Field(min_length=1)
    method_id: Optional[str] = None
    node_id: Optional[str] = None
    purpose: Literal["agent", "question", "report_grill", "grill_me", "make_report", "prose", "compress", "run"] = "agent"
    board_id: Optional[str] = None
    card_id: Optional[str] = None
    report_markdown: str = ""
    conversation_id: Optional[str] = None
    git_selection: Optional[list[str]] = None
    git_snapshot: Optional[str] = None
    attachments: list[AgentChatAttachment] = Field(default_factory=list, max_length=MAX_CHAT_ATTACHMENTS)


class ConversationScopeBody(BaseModel):
    project_id: Optional[str] = Field(default=None, min_length=1)
    board_id: Optional[str] = None
    card_id: Optional[str] = None


class ConversationCreateBody(ConversationScopeBody):
    review_id: Optional[str] = Field(default=None, pattern=r"^[a-zA-Z0-9_-]{1,128}$")
    kind: Optional[Literal["knowledge", "paper", "literature_chat", "report", "canvas"]] = None
    paper_slug: Optional[str] = Field(default=None, pattern=r"^[a-z0-9][a-z0-9_-]{0,63}$")
    document_path: Optional[str] = Field(default=None, min_length=1)
    title: str = Field(default="Новый чат", min_length=1, max_length=80)
    backend: Optional[str] = None
    program_id: Optional[str] = Field(default=None, min_length=1)
    focus_project_id: Optional[str] = Field(default=None, min_length=1)


class ConversationContextChoiceBody(BaseModel):
    item_id: str = Field(min_length=1)
    option: Optional[int] = Field(default=None, ge=0, le=1)


class PermissionBody(BaseModel):
    permission_id: str
    option_id: str


class AgentChatAnswerBody(BaseModel):
    answer: str = Field(min_length=1)


def _validate_cursor_key(value: str) -> str:
    if not is_single_line(value):
        raise ValueError("Cursor API key must fit on one line")
    return value


CursorKey = Annotated[str, AfterValidator(_validate_cursor_key)]


class CursorApiKeyBody(BaseModel):
    cursor_api_key: CursorKey = ""


class AgentChatSettingsBody(BaseModel):
    ui_variant: Optional[Literal["quick"]] = None
    chat_panel_width: Optional[int] = Field(default=None, ge=280, le=10000)
    chat_list_main_width: Optional[int] = Field(default=None, ge=160, le=440)
    chat_list_card_width: Optional[int] = Field(default=None, ge=160, le=440)
    agent_chat_mode: Optional[str] = None
    cursor_api_key: Optional[CursorKey] = None


class InboxConfiguredBody(BaseModel):
    configured: bool = True
    inbox_kind: str = "chat"
