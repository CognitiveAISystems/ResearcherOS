import { gitAreaIndex } from "./git-area-index.js";
import { workflowAttachment } from "./workflows.js";
import { formatAgentChatReply } from "./chat-markdown.js";
import { activeVoiceRecording, initVoiceInput, readChatAttachment } from "./chat-input-tools.js";
import { mountKnowledgeEditor } from "./knowledge-editor.js";
import { mountKnowledgeDashboard } from "./knowledge-dashboard.js";
import { uploadKnowledgeDocument } from "./knowledge-upload.js";
import { bindModelSettings, codexOptions, trustOpenCode } from "./chat-model-settings.js";
import { layoutDraftTree } from "./lab-draft-layout.js";
import { organizer, commitCanvas } from "./lab-organizer.js";
import { openGlossary } from "./glossary.js";
import { projectTreeNodes } from "./tree-projection.js";
import { EDGE_LABELS, edgeCaption, edgeLabelHeight, treeEdgeDefs, appendTreeEdge } from "./tree-edges.js";
import { conversationDisplayTitle, renderMessageCard, ChatConversations } from "./chat-conversations.js";
import { ResearchChatNavigation } from "./research-chat-navigation.js";
import { initAppVariant, usesChatNavigation, preserveVariantDrafts, restoreVariantDrafts } from "./app-variant.js?v=20261214";
import { attachReportChatResize, attachMainChatResize } from "./report-chat-resize.js";
import { createPaperPreview } from "./paper-pdf-preview.js";
import { bindPaperSelectionActions, formatPaperReferences, paperSourceReference, parsePaperRange } from "./paper-selection.js";
import { bindPaperResizers } from "./paper-resize.js";
import { createPaperFiles } from "./paper-files.js";
import { attachSkillMenu, reportChatCommand } from "./chat-skills.js";
import { confirmResearchScope, isResearchStart } from "./research-scope.js";
import { ReportEditor, emptyReport, applySetup, setupWouldShrink } from "./report-editor.js";
import {
  bindCardLiveModal,
  bindLiveInspectButtons,
  cardHasLiveHints,
  cardHasLiveHintsFromSources,
  runningCardContextsFromProjects,
  setRunningSeedProvider,
} from "./card-live.js";
import {
  computeCostBadgeHtml,
  computeCostChipHtml,
  mergeComputeCost,
} from "./compute-cost.js";
import { experimentsPanel, syncQuestion } from "./experiments.js";
import { KoiApi } from "./api.js?v=20261021paper-edits";
import { openNewProjectWizard, openLocalTreeInterview } from "./desktop-onboarding.js";
import { createPaperCollabClient, localUserName } from "./paper-collab.js?v=20260829d";
import {
  refreshInlineLoaderHints,
  clearInlineLoaderHints,
  showKoiLoader,
  hideKoiLoader,
} from "./koi-loader.js";
import { ProjectAttention, projectProximity } from "./project-attention.js";
import { mountChildOutlet, canvasTools, bindCanvasTitle, showChildTypes, canvasChildForm, MindmapCamera, openNodeMenu, treeNodeSize } from "./lab-canvas.js";
import { LabNavigation } from "./lab-navigation.js";
import { renderMarkdown } from "./markdown.js";
import { initImageLightbox } from "./image-lightbox.js?v=20260703b";
import {
  METHOD_ACTIVITY_H,
  bindMethodActivityZoomPreview,
  getMethodActivityState,
  isMapZoomedOut,
  shouldUseActivityOverlay,
  syncMethodActivity,
  syncMethodActivityOverlay,
  syncMethodActivityZoomMode,
  subtasksFromDescription,
} from "./method-activity.js";
import {
  NODE_TYPE_HELP,
  formatAddChildContextHint,
  formatAddChildFormatHint,
  formatAddParentIntro,
  mountNodeTypeHelp,
} from "./node-tree-help.js";

function isHubMode() {
  return Boolean(window.__HUB__?.slug);
}

function escapeHubHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bindHubAccountMenu(root) {
  const trigger = root.querySelector("#hub-account-trigger");
  const menu = root.querySelector("#hub-account-menu");
  if (!trigger || !menu) return;

  function closeMenu() {
    menu.classList.add("hidden");
    trigger.setAttribute("aria-expanded", "false");
  }

  function openMenu() {
    menu.classList.remove("hidden");
    trigger.setAttribute("aria-expanded", "true");
  }

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.classList.contains("hidden")) openMenu();
    else closeMenu();
  });

  menu.querySelector('[data-action="logout"]')?.addEventListener("click", async () => {
    closeMenu();
    await fetch("/auth/logout", { method: "POST", credentials: "same-origin" });
    location.href = "/";
  });

  document.addEventListener("click", (e) => {
    if (!root.contains(e.target)) closeMenu();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });
}

function renderHubViewerAccount(slot, me) {
  if (!slot) return;
  if (!me?.authenticated || !me.user) {
    slot.innerHTML =
      '<a class="hub-nav-link hub-nav-link--accent" href="/auth/github">Войти</a>';
    return;
  }
  const u = me.user;
  slot.innerHTML =
    '<div class="hub-account">' +
    '<button type="button" class="user-chip hub-account__trigger" id="hub-account-trigger" aria-expanded="false" aria-haspopup="menu" aria-controls="hub-account-menu">' +
    '<img src="' +
    escapeHubHtml(u.avatar_url) +
    '" alt="" width="22" height="22" />' +
    "<span>@" +
    escapeHubHtml(u.login) +
    "</span>" +
    '<span class="hub-account__chevron" aria-hidden="true">▾</span>' +
    "</button>" +
    '<div class="hub-account__menu hidden" id="hub-account-menu" role="menu">' +
    '<a class="hub-account__item" href="/connect" role="menuitem">Подключить репозиторий</a>' +
    '<button type="button" class="hub-account__item hub-account__item--danger" data-action="logout" role="menuitem">Выйти</button>' +
    "</div>" +
    "</div>";
  bindHubAccountMenu(slot);
}

async function hydrateHubViewerAccount() {
  const slot = document.getElementById("hub-viewer-account");
  if (!slot) return;
  try {
    const res = await fetch("/api/me", { credentials: "same-origin" });
    if (!res.ok) throw new Error("auth");
    renderHubViewerAccount(slot, await res.json());
  } catch {
    renderHubViewerAccount(slot, null);
  }
}

function applyHubReadonlyChrome() {
  document.body.classList.add("hub-readonly");
  for (const id of [
    "btn-sync",
    "btn-new-project",
    "btn-agent-chat",
    "btn-knowledge",
    "btn-related-work",
    "btn-paper",
    "btn-rq-bell",
    "card-live-modal",
  ]) {
    document.getElementById(id)?.classList.add("hidden");
  }
  document.querySelector(".workspace-dock")?.classList.add("hidden");
  document.querySelector(".projects-sidebar__footer")?.classList.add("hidden");
  document.querySelector(".agent-chat-panel")?.classList.add("hidden");
  const toolbar = document.querySelector(".toolbar");
  if (toolbar) {
    let wrap = document.getElementById("hub-toolbar-links");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "hub-toolbar-links";
      toolbar.prepend(wrap);
    }
    wrap.className = "hub-toolbar-links";
    wrap.innerHTML =
      '<a class="hub-nav-link" href="/" title="К каталогу Hub">← Каталог</a>' +
      '<span class="hub-toolbar-sep" aria-hidden="true"></span>' +
      '<div id="hub-viewer-account" class="hub-viewer-account">' +
      '<span class="hub-nav-link hub-nav-link--muted">…</span>' +
      "</div>";
    void hydrateHubViewerAccount();
  }
  const tagline = document.getElementById("brand-tagline");
  if (tagline && window.__HUB__?.meta?.owner_login) {
    tagline.textContent =
      "Hub · @" + window.__HUB__.meta.owner_login + " · только просмотр";
  }
}

async function resolveHubProjectId() {
  const slug = window.__HUB__.slug;
  const token = new URLSearchParams(window.location.search).get("token");
  const url =
    "/api/projects/" +
    encodeURIComponent(slug) +
    (token ? "?token=" + encodeURIComponent(token) : "");
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    const detail = res.status === 403 ? "Нет доступа к проекту" : "Проект не найден";
    throw new Error(detail);
  }
  const snap = await res.json();
  window.__HUB__.meta = snap.meta || {};
  return snap.project?.id || null;
}

/** Бейдж вердикта на узле-гипотезе (cause): подтверждена / опровергнута. */
const VERDICT_BADGES = {
  supported: { mark: "✔", label: "Гипотеза подтверждена" },
  refuted: { mark: "✗", label: "Гипотеза опровергнута" },
};

const TYPE_LABELS = {
  topic: "Тема",
  direction: "Направление",
  program: "Инженерное решение",
  problem: "Проблема",
  cause: "Причина",
  cause_evidence: "Доказательство",
  remediation: "Гипотеза",
  method: "Метод",
  experiment: "Эксперимент",
};

const LAYOUT = {
  vGap: 88,
  hGap: 44,
  edgeCurve: 12,
  pad: 48,
  topPad: 52,
  kanbanExtra: 28,
};

/** Высота блока «канбан» + статистика + progress bar под карточкой (вне узла). */
const KANBAN_BELOW_H = 34;
const KANBAN_BELOW_W = 88;

const TYPE_ORDER = {
  topic: -1,
  direction: 0,
  program: 1,
  problem: 0,
  cause: 1,
  cause_evidence: 2,
  remediation: 3,
  method: 4,
  experiment: 5,
};

function canShowAddButton(node) {
  return allowedChildTypes(node.node_type).length > 0;
}

function shouldShowAddSlot(node) {
  return canShowAddButton(node) && allowedChildTypes(node.node_type).length > 0;
}

const RQ_IMPORTANCE_FILTER_KEY = "koi-rq-importance-min";
const RQ_IMPORTANCE_FILTER_OPTIONS = [
  { min: 1, label: "Все", title: "Показать все выводы" },
  { min: 2, label: "≥2", title: "Важность 2 и выше" },
  { min: 3, label: "≥3", title: "Важность 3 и выше" },
  { min: 4, label: "≥4", title: "Важность 4 и выше" },
  { min: 5, label: "★5", title: "Только ключевые выводы" },
];

const RESEARCH_CERTAINTY_LABELS = {
  definite: "С чётким ответом",
  tentative: "Предварительные выводы",
};

let state = {
  project: null,
  meta: null,
  lab: null,
  activeNodeId: null,
  kanbanNodeId: null,
  kanbanSelectedTags: [],
  kanbanDateFilter: "all",
  kanbanFavoritesOnly: false,
  questionsNodeId: null,
  reportCardId: null,
  reportBoardId: null,
  reportRelativePath: null,
  reportDirty: false,
  nodeSizes: {},
  literatureResults: [],
  /** Explicit tree/ branch project id for Related Work (when composite is focused). */
  literatureBranchId: null,
};

let labCamera = null;
let labNavigation = null;
let labNavigationFrame = 0;
/** @type {string | null} projectId:nodeId pinned by fly-to-method */
let labWorldLayoutFull = null;
/** @type {Map<string, Record<string, string>>} */
const runningAuthorsByProject = new Map();
let labWorldLayout = null;

function computeNodeSize(node) {
  return treeNodeSize(node.node_type, displayTitle(node));
}

function buildSizeCache() {
  const sizes = {};
  for (const n of projectTreeNodes(state.project.nodes)) {
    sizes[n.id] = computeNodeSize(n);
  }
  state.nodeSizes = sizes;
}

function nodeSize(node) {
  return state.nodeSizes[node.id] || computeNodeSize(node);
}

function escapeHtml(s) {
  const d = document.createElement("div");
  d.textContent = s ?? "";
  return d.innerHTML;
}

/** Drop redundant «Причина:» / «Доказательство:» prefix when label is already shown. */
function getBoard(project, boardId) {
  if (!project?.boards || !boardId) return null;
  const boards = project.boards;
  if (Array.isArray(boards)) return boards.find((b) => b.id === boardId) || null;
  return boards[boardId] || null;
}

function getBoardForNode(project, node) {
  if (node.board_id) return getBoard(project, node.board_id);
  if (!project?.boards) return null;
  const list = Array.isArray(project.boards)
    ? project.boards
    : Object.values(project.boards);
  return list.find((b) => b.owner_node_id === node.id) || null;
}

function nodeHasKanban(node) {
  if (node.node_type !== "method") return false;
  return !!getBoardForNode(state.project, node);
}

function hasResearchQuestions(node) {
  return (node.research_questions?.length ?? 0) > 0;
}

function researchQuestionCounts(node) {
  const qs = node.research_questions || [];
  let definite = 0;
  let tentative = 0;
  for (const q of qs) {
    if (q.certainty === "definite") definite += 1;
    else tentative += 1;
  }
  return { definite, tentative, total: qs.length };
}

function researchQuestionNarrative(q) {
  const narrative = (q.narrative || "").trim();
  if (narrative) return narrative;
  return (q.answer || "").trim();
}

function methodRegionKey(projectId, nodeId) {
  return `${projectId}:${nodeId}`;
}

function estimateKanbanBelowSize(board, nodeSizes, node) {
  const size = nodeSizes?.[node.id] || computeNodeSize(node);
  const inProc = (board?.cards || []).filter((c) => c.column_id === "running").length;
  const belowH = inProc > 0 ? KANBAN_BELOW_H + METHOD_ACTIVITY_H : KANBAN_BELOW_H;
  return {
    w: Math.max(size.w, KANBAN_BELOW_W),
    h: belowH,
  };
}

function computeMethodRegions(placements) {
  const regions = {};
  for (const placement of placements) {
    const { project, positions, nodeSizes } = placement;
    for (const node of project.nodes || []) {
      if (node.node_type !== "method") continue;
      const board = getBoardForNode(project, node);
      if (!board) continue;
      const pos = positions[node.id];
      if (!pos) continue;
      const size = nodeSizes?.[node.id] || computeNodeSize(node);
      const below = estimateKanbanBelowSize(board, nodeSizes, node);
      const w = Math.max(size.w, below.w) + 16;
      const h = size.h + 10 + below.h;
      const key = methodRegionKey(project.id, node.id);
      regions[key] = {
        projectId: project.id,
        nodeId: node.id,
        title: node.title,
        x: pos.x - w / 2,
        y: pos.y - size.h / 2,
        width: w,
        height: h,
      };
    }
  }
  return regions;
}

function findMethodRegion(projectId, nodeId) {
  return labCameraLayout()?.methodRegions?.[methodRegionKey(projectId, nodeId)] ?? null;
}

function flyToMethodNode(project, node) {
  const region = findMethodRegion(project.id, node.id);
  if (!region || !labCamera) return;
  labCamera.flyToRegion(region, 380, 8);
}

function activityContextForProject(project) {
  const pid = project?.id;
  const people = pid ? runningAuthorsByProject.get(pid) || {} : {};
  const authors = Object.fromEntries(Object.entries(people).map(([id, names]) => [id, names.join(", ")]));
  const hubOwner = window.__HUB__?.meta?.owner_login || "";
  return {
    projectTitle: project?.title || pid || "",
    authors,
    author: hubOwner || Object.values(authors)[0] || "",
    hideInspect: isHubMode(),
  };
}

const cardLiveUi = { showModal, hideModal };

function isMonitorProjectAllowed(projectId) {
  if (isTreeArchived(projectId)) return false;
  return !(state.lab?.grouped?.groups || []).some((group) =>
    (group.composites || []).some((composite) =>
      isTreeArchived(compositeVirtualId(composite.id)) &&
      (composite.member_ids || []).includes(projectId)
    )
  );
}

function syncRunningSeedProvider() {
  const byId = state.lab?.projectsById;
  if (byId && Object.keys(byId).length) {
    setRunningSeedProvider(() => runningCardContextsFromProjects(state.lab.projectsById), isMonitorProjectAllowed);
    return;
  }
  if (state.project?.id) {
    setRunningSeedProvider(() =>
      runningCardContextsFromProjects({ [state.project.id]: state.project }),
      isMonitorProjectAllowed
    );
    return;
  }
  setRunningSeedProvider(() => [], isMonitorProjectAllowed);
}

function bindMethodLiveInspect(root, node, board, project) {
  if (!root || !board?.id || !project?.id) return;
  const running = (board.cards || []).filter((c) => c.column_id === "running");
  if (!running.length) return;
  bindLiveInspectButtons(
    root,
    {
      projectId: nodeWriteProjectId(node) || project.id,
      projectTitle: project.title || project.id,
      boardId: board.id,
      cards: running,
      card: running[0],
      methodTitle: node?.title || "",
    },
    cardLiveUi
  );
}

async function ensureRunningAuthors(projectId, { force = false } = {}) {
  if (!projectId || (!force && runningAuthorsByProject.has(projectId))) {
    return runningAuthorsByProject.get(projectId) || {};
  }
  try {
    let authors = {};
    if (isCompositeVirtualId(projectId)) {
      const project =
        state.lab?.projectsById?.[projectId] ||
        (state.project?.id === projectId ? state.project : null);
      const memberIds = [
        ...new Set(
          (project?.members || [])
            .map((m) => m.project_id || m.id)
            .filter((id) => id && !isCompositeVirtualId(id))
        ),
      ];
      const maps = await Promise.all(
        memberIds.map((id) => ensureRunningAuthors(id, { force }))
      );
      for (const map of maps) Object.assign(authors, map);
    } else {
      const data = await KoiApi.getKanbanRunningActivity(projectId);
      authors = Object.fromEntries(
        (data.items || []).map((item) => [
          item.card_id,
          Array.isArray(item.authors) ? item.authors : (item.author ? [item.author] : []),
        ])
      );
    }
    runningAuthorsByProject.set(projectId, authors);
    return authors;
  } catch {
    // Cache miss so we do not retry a failing endpoint on every paint.
    runningAuthorsByProject.set(projectId, {});
    return {};
  }
}

function formatRunningAuthorHint(author, task) {
  const who = String(author || "коллега").trim() || "коллега";
  const what = String(task || "эксперимент").trim() || "эксперимент";
  return `${who} и агент работают над задачей «${what}»`;
}

function applyRunningCardAuthorTitles(root, projectId) {
  if (!root || !projectId) return;
  const authors = runningAuthorsByProject.get(projectId) || {};
  const project =
    state.lab?.projectsById?.[projectId] ||
    (state.project?.id === projectId ? state.project : null);
  if (!project) return;

  const cardsById = new Map();
  for (const board of Object.values(project.boards || {})) {
    for (const card of board.cards || []) cardsById.set(card.id, card);
  }

  root.querySelectorAll(".kanban-card[data-card-id]").forEach((el) => {
    el.querySelector(":scope > .kanban-card-author")?.remove();
    const cardId = el.dataset.cardId;
    const card = cardsById.get(cardId);
    if (!card || card.column_id !== "running") return;
    const author = (authors[cardId] || []).join(", ");
    if (!author) return;
    let task = card.title;
    const body = String(card.description || "").replace(/\\n/g, "\n");
    const m = body.match(/-\s*\[ \]\s*([^\n]+)/);
    if (m?.[1]?.trim()) task = m[1].trim();
    el.title = formatRunningAuthorHint(author, task);
    el.classList.add("kanban-card--running-active");
  });


}

/** @type {HTMLElement | null} */
let nodeWorkersPanelEl = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let nodeWorkersHideTimer = null;
/** @type {HTMLElement | null} */
let nodeWorkersAnchor = null;

function descendantNodeIds(project, rootId) {
  const children = new Map();
  for (const node of project?.nodes || []) {
    const parent = node.parent_id;
    if (!parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(node.id);
  }
  const out = new Set([rootId]);
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop();
    for (const child of children.get(id) || []) {
      if (out.has(child)) continue;
      out.add(child);
      stack.push(child);
    }
  }
  return out;
}

function authorMapsForProject(project) {
  const maps = [];
  const seen = new Set();
  const push = (id) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    maps.push(runningAuthorsByProject.get(id) || {});
  };
  push(project?.id);
  for (const m of project?.members || []) {
    push(m.project_id || m.id);
  }
  return maps;
}

function resolveRunningAuthors(project, cardId) {
  const authors = authorMapsForProject(project).flatMap((map) => map[cardId] || []);
  return [...new Map(authors.filter(Boolean).map((name) => [name.toLowerCase(), name])).values()];
}

/**
 * People with running cards under this node (self + descendants).
 * @returns {Array<{ login: string, tasks: string[] }>}
 */
function runningWorkersUnderNode(project, nodeId) {
  if (!project || !nodeId) return [];
  const scope = descendantNodeIds(project, nodeId);
  /** @type {Map<string, string[]>} */
  const byAuthor = new Map();

  for (const node of project.nodes || []) {
    if (!scope.has(node.id) || node.node_type !== "method") continue;
    const board = getBoardForNode(project, node);
    for (const card of board?.cards || []) {
      if (card.column_id !== "running") continue;
      const authors = resolveRunningAuthors(project, card.id);
      const task = String(card.title || card.id).trim();
      for (const login of authors.length ? authors : [""]) {
        if (!byAuthor.has(login)) byAuthor.set(login, []);
        if (task && !byAuthor.get(login).includes(task)) byAuthor.get(login).push(task);
      }
    }
  }

  return [...byAuthor.entries()].map(([login, tasks]) => ({ login, tasks }));
}

function runningWorkersForCard(project, cardId) {
  if (!project || !cardId) return [];
  let card = null;
  for (const board of Object.values(project.boards || {})) {
    card = (board.cards || []).find((c) => c.id === cardId) || null;
    if (card) break;
  }
  if (!card || card.column_id !== "running") return [];
  const authors = resolveRunningAuthors(project, cardId);
  return (authors.length ? authors : [""]).map((login) => ({
    login, tasks: [String(card.title || cardId).trim()].filter(Boolean),
  }));
}

function ensureNodeWorkersPanel() {
  if (nodeWorkersPanelEl) return nodeWorkersPanelEl;
  nodeWorkersPanelEl = document.createElement("aside");
  nodeWorkersPanelEl.id = "node-workers-panel";
  nodeWorkersPanelEl.className = "node-workers-panel hidden";
  nodeWorkersPanelEl.setAttribute("aria-live", "polite");
  document.body.appendChild(nodeWorkersPanelEl);
  nodeWorkersPanelEl.addEventListener("mouseenter", () => {
    if (nodeWorkersHideTimer) {
      clearTimeout(nodeWorkersHideTimer);
      nodeWorkersHideTimer = null;
    }
  });
  nodeWorkersPanelEl.addEventListener("mouseleave", () => hideNodeWorkersPanel());
  return nodeWorkersPanelEl;
}

function positionNodeWorkersPanel(anchor) {
  const panel = ensureNodeWorkersPanel();
  if (!anchor) return;
  const node = anchor.querySelector(".map-node") || anchor;
  const rect = node.getBoundingClientRect();
  const viewport = anchor.closest(".mindmap-viewport")?.getBoundingClientRect();
  const bounds = {
    left: Math.max(8, (viewport?.left || 0) + 8),
    top: Math.max(8, (viewport?.top || 0) + 8),
    right: Math.min(innerWidth, viewport?.right ?? innerWidth) - 8,
    bottom: Math.min(innerHeight, viewport?.bottom ?? innerHeight) - 8,
  };
  panel.style.width = `${Math.min(240, bounds.right - bounds.left)}px`;
  panel.style.maxHeight = `${Math.min(240, Math.max(80, (bounds.bottom - bounds.top) / 3))}px`;
  const { width, height } = panel.getBoundingClientRect();
  const obstacles = [...document.querySelectorAll(".map-node, .mindmap-view-chrome")]
    .map(el => ({ rect: el.getBoundingClientRect(), weight: el === node ? 20 : 1 }))
    .filter(({rect: r}) => r.right > bounds.left && r.left < bounds.right && r.bottom > bounds.top && r.top < bounds.bottom);
  const candidates = [
    [rect.right + 10, rect.top], [rect.left - width - 10, rect.top],
    [rect.left, rect.bottom + 10], [rect.left, rect.top - height - 10],
  ].map(([x, y]) => {
    const left = Math.max(bounds.left, Math.min(x, bounds.right - width));
    const top = Math.max(bounds.top, Math.min(y, bounds.bottom - height));
    const score = obstacles.reduce((sum, {rect: r, weight}) => sum + weight *
      Math.max(0, Math.min(left + width, r.right) - Math.max(left, r.left)) *
      Math.max(0, Math.min(top + height, r.bottom) - Math.max(top, r.top)), 0);
    return { left, top, score };
  });
  const best = candidates.reduce((a, b) => a.score <= b.score ? a : b);
  panel.style.left = `${best.left}px`;
  panel.style.top = `${best.top}px`;
}

function githubAvatarUrl(login) {
  const who = String(login || "").trim().replace(/^@/, "");
  if (!who || who === "коллега") return "";
  // Direct avatars host (no redirect). github.com/{user}.png is flaky with no-referrer.
  return `https://avatars.githubusercontent.com/${encodeURIComponent(who)}?s=64&v=4`;
}

function resolveWorkerAvatar(login) {
  const who = String(login || "").trim().replace(/^@/, "");
  const hubLogin = String(window.__HUB__?.meta?.owner_login || "").trim();
  const hubAvatar = String(window.__HUB__?.meta?.owner_avatar_url || "").trim();
  if (hubAvatar && who && who.toLowerCase() === hubLogin.toLowerCase()) {
    return hubAvatar;
  }
  return githubAvatarUrl(who);
}

function workerInitials(login) {
  const who = String(login || "·").trim().replace(/^@/, "");
  return (who.slice(0, 1) || "·").toUpperCase();
}

function renderNodeWorkersPanel(workers, _scopeLabel) {
  const panel = ensureNodeWorkersPanel();
  panel.innerHTML =
    `<p class="node-workers-panel__head">Тут работают:</p>` +
    `<ul class="node-workers-panel__list" role="list">` +
    workers
      .map((w) => {
        const login = String(w.login || "").trim().replace(/^@/, "");
        const avatar = resolveWorkerAvatar(login);
        const initials = escapeHtml(workerInitials(login));
        const avatarHtml = avatar
          ? `<img class="node-workers-panel__avatar" src="${escapeHtml(avatar)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback="${initials}" />`
          : `<span class="node-workers-panel__avatar node-workers-panel__avatar--fallback" aria-hidden="true">${initials}</span>`;
        return (
          `<li class="node-workers-panel__item">` +
          avatarHtml +
          `<span class="node-workers-panel__nick">${login ? `@${escapeHtml(login)}` : "Автор не указан"}</span>` +
          `</li>`
        );
      })
      .join("") +
    `</ul>`;

  panel.querySelectorAll("img.node-workers-panel__avatar").forEach((img) => {
    img.addEventListener(
      "error",
      () => {
        const fallback = document.createElement("span");
        fallback.className = "node-workers-panel__avatar node-workers-panel__avatar--fallback";
        fallback.setAttribute("aria-hidden", "true");
        fallback.textContent = img.dataset.fallback || "·";
        img.replaceWith(fallback);
      },
      { once: true }
    );
  });
}

function showNodeWorkersPanel(anchor, workers, scopeLabel) {
  if (!anchor || !workers?.length) {
    hideNodeWorkersPanel(true);
    return;
  }
  if (nodeWorkersHideTimer) {
    clearTimeout(nodeWorkersHideTimer);
    nodeWorkersHideTimer = null;
  }
  nodeWorkersAnchor = anchor;
  renderNodeWorkersPanel(workers, scopeLabel);
  const panel = ensureNodeWorkersPanel();
  panel.classList.remove("hidden", "is-leaving");
  panel.classList.add("is-entering");
  positionNodeWorkersPanel(anchor);
  requestAnimationFrame(() => {
    positionNodeWorkersPanel(anchor);
    panel.classList.add("is-visible");
    panel.classList.remove("is-entering");
  });
}

function hideNodeWorkersPanel(immediate = false) {
  const panel = ensureNodeWorkersPanel();
  const hide = () => {
    nodeWorkersHideTimer = null;
    nodeWorkersAnchor = null;
    panel.classList.remove("is-visible", "is-entering", "is-leaving");
    panel.classList.add("hidden");
  };
  if (immediate) {
    if (nodeWorkersHideTimer) clearTimeout(nodeWorkersHideTimer);
    hide();
    return;
  }
  if (nodeWorkersHideTimer) clearTimeout(nodeWorkersHideTimer);
  panel.classList.add("is-leaving");
  panel.classList.remove("is-visible");
  nodeWorkersHideTimer = setTimeout(hide, 180);
}

function wireNodeWorkersHover(wrap, project, node) {
  if (!wrap || !project || !node || wrap.dataset.workersBound === "1") return;
  wrap.dataset.workersBound = "1";
  const scopeLabel = TYPE_LABELS[node.node_type] || "узел";

  const show = () => {
    const reveal = () => {
      if (document.querySelector(".node-action-menu:popover-open") || wrap.querySelector(".node-actions:hover")) {
        hideNodeWorkersPanel(true);
        return;
      }
      const workers = runningWorkersUnderNode(project, node.id);
      if (!workers.length) {
        hideNodeWorkersPanel(true);
        return;
      }
      showNodeWorkersPanel(wrap, workers, scopeLabel);
    };
    reveal();
    if (project?.id) {
      void ensureRunningAuthors(project.id).then(() => {
        if (!wrap.matches(":hover") && !ensureNodeWorkersPanel().matches(":hover")) return;
        reveal();
      });
    }
  };

  wrap.addEventListener("mouseenter", show);
  wrap.addEventListener("mouseleave", () => hideNodeWorkersPanel());
  wrap.addEventListener("focusin", show);
  wrap.addEventListener("focusout", () => hideNodeWorkersPanel());
}

function wireCardWorkersHover(root, project) {
  if (!root) return;
  if (project?.id) root.dataset.workersProjectId = project.id;
  if (root.dataset.workersBound === "1") return;
  root.dataset.workersBound = "1";

  const resolveProject = () => {
    const pid = root.dataset.workersProjectId;
    return (
      (pid && state.lab?.projectsById?.[pid]) ||
      (pid && state.project?.id === pid ? state.project : null) ||
      state.project
    );
  };

  root.addEventListener("pointerover", (e) => {
    const card =
      e.target.closest?.(".kanban-card[data-card-id]");
    if (!card || !root.contains(card)) return;
    if (e.target.closest("button, input, label, form, .kb-menu")) {
      hideNodeWorkersPanel(true);
      return;
    }
    const proj = resolveProject();
    if (!proj) return;
    const cardId = card.dataset.cardId || card.dataset.nodeId;
    const workers = runningWorkersForCard(proj, cardId);
    if (!workers.length) return;
    if (proj.id) void ensureRunningAuthors(proj.id);
    showNodeWorkersPanel(card, workers, "карточкой");
  });

  root.addEventListener("pointerout", (e) => {
    const card =
      e.target.closest?.(".kanban-card[data-card-id]");
    if (!card) return;
    const related = e.relatedTarget;
    if (related && (card.contains(related) || ensureNodeWorkersPanel().contains(related))) return;
    hideNodeWorkersPanel();
  });
}

function rebuildLabWorldLayoutFull() {
  if (!state.lab?.grouped || !state.lab?.projectsById) {
    labWorldLayoutFull = null;
    return null;
  }
  labWorldLayoutFull = layoutLaboratory(
    filterGroupedHiddenTrees(state.lab.grouped),
    state.lab.projectsById
  );
  return labWorldLayoutFull;
}

function runningActivityProjectIds() {
  const grouped = state.lab?.grouped;
  if (!grouped) return null;
  const mode = getViewMode();
  if (mode === "chief") return null;

  if (mode === "teamlead") {
    const programId = findProgramIdForProject(grouped, state.project?.id) ?? "";
    const ids = new Set();
    for (const g of grouped.groups || []) {
      if (g.id !== programId) continue;
      for (const c of g.composites || []) ids.add(compositeVirtualId(c.id));
      for (const p of g.projects || []) {
        if (!state.lab?.hiddenMemberIds?.has(p.id)) ids.add(p.id);
      }
    }
    if (programId === "") {
      for (const p of grouped.ungrouped || []) ids.add(p.id);
    }
    return ids;
  }

  const pid = state.project?.id;
  return pid ? new Set([pid]) : new Set();
}

function collectAllRunningActivityItems() {
  const layout = labWorldLayoutFull || rebuildLabWorldLayoutFull();
  if (!layout) return [];
  /** @type {Array<{ key: string, wx: number, wy: number, node: object, state: object, context: object }>} */
  const items = [];
  for (const placement of layout.placements) {
    const { project, positions, nodeSizes } = placement;
    for (const node of project.nodes || []) {
      if (node.node_type !== "method") continue;
      const board = getBoardForNode(project, node);
      const activityState = getMethodActivityState(board);
      if (!activityState.running.length) continue;
      const pos = positions[node.id];
      if (!pos) continue;
      const size = nodeSizes?.[node.id] || computeNodeSize(node);
      const belowH =
        activityState.running.length > 0
          ? KANBAN_BELOW_H + METHOD_ACTIVITY_H
          : KANBAN_BELOW_H;
      items.push({
        key: `${project.id}:${node.id}`,
        projectId: project.id,
        nodeId: node.id,
        wx: pos.x,
        wy: pos.y + size.h / 2 + belowH / 2,
        node,
        state: activityState,
        context: activityContextForProject(project),
      });
    }
  }
  return items;
}

function collectRunningActivityItems() {
  const scope = runningActivityProjectIds();
  const items = collectAllRunningActivityItems();
  if (!scope) return items;
  return items.filter((item) => scope.has(item.projectId));
}

function labCameraLayout() {
  return labWorldLayoutFull || labWorldLayout;
}

function refreshAllMethodActivityAuthors() {
  const ids = new Set(runningAuthorsByProject.keys());
  for (const item of collectAllRunningActivityItems()) {
    if (item.projectId) ids.add(item.projectId);
  }
  for (const pid of ids) refreshMethodActivityAuthors(pid);
  syncLabActivityOverlay();
}

async function preloadAllRunningAuthors() {
  if (!state.lab?.projectsById) return;
  const ids = new Set();
  for (const item of collectAllRunningActivityItems()) {
    if (item.projectId) ids.add(item.projectId);
  }
  await Promise.all([...ids].map((id) => ensureRunningAuthors(id)));
  refreshAllMethodActivityAuthors();
}

function syncLabActivityOverlay() {
  const viewport = document.getElementById("mindmap-viewport");
  if (!viewport || !labCamera || !state.lab?.projectsById) return;
  const inlineStatus = document.documentElement.dataset.appVariant === "quick";
  const items = inlineStatus ? [] : collectRunningActivityItems();
  const showOverlay = shouldUseActivityOverlay(labCamera) && items.length > 0;
  const overlayRebuilt = syncMethodActivityOverlay(viewport, labCamera, items, showOverlay);
  syncMethodActivityZoomMode(viewport, labCamera, showOverlay);
  if (showOverlay && overlayRebuilt && !isHubMode()) {
    const layer = document.getElementById("method-activity-overlay");
    for (const [index, item] of items.entries()) {
      const project = state.lab.projectsById[item.projectId];
      const pin = layer?.children[index];
      if (!project || !pin) continue;
      const board = getBoardForNode(project, item.node);
      bindMethodLiveInspect(pin, item.node, board, project);
    }
  }
}

function refreshMethodActivityAuthors(projectId) {
  if (!projectId) return;
  const authors = runningAuthorsByProject.get(projectId);
  if (!authors) return;
  const project = state.lab?.projectsById?.[projectId] || state.project;
  if (!project || project.id !== projectId) return;
  const context = activityContextForProject(project);
  document
    .querySelectorAll(`.node-wrap[data-project-id="${projectId}"] .node-kanban-below`)
    .forEach((below) => {
      const wrap = below.closest(".node-wrap");
      const nodeId = wrap?.dataset?.nodeId;
      const node = project.nodes?.find((n) => n.id === nodeId);
      if (!node) return;
      const board = getBoardForNode(project, node);
      syncMethodActivity(below, node, board, context);
    });
  applyRunningCardAuthorTitles(document.getElementById("kanban-board"), projectId);
  syncLabActivityOverlay();
}

function refreshMapKanbansForProject(_projectId, _nodeId = null) {
  /* inline map kanban removed — modal only */
}

const graphKanbanIcon = '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="12" rx="1"/><rect x="17" y="4" width="4" height="9" rx="1"/></svg>';

function appendKanbanBelow(wrap, node, project = state.project) {
  const board = getBoardForNode(project, node);
  if (!board) return;
  const enter = document.createElement("button");
  enter.type = "button";
  enter.className = "method-kanban-enter";
  enter.title = "Войти в канбан";
  enter.setAttribute("aria-label", enter.title);
  enter.innerHTML = graphKanbanIcon;
  wrap.style.setProperty("--method-card-width", wrap.querySelector(".map-node").style.width);
  enter.addEventListener("pointerdown", event => event.stopPropagation());
  wrap.appendChild(enter);
  const activityState = getMethodActivityState(board);
  const context = activityContextForProject(project);
  const below = document.createElement("div");
  below.className = "node-kanban-below";
  below.innerHTML = '<div class="node-kanban-compact" aria-hidden="true"></div>';
  const openBoard = (e) => {
    e.stopPropagation();
    if (e.target.closest(".method-activity-inspect")) return;
    if (state.project?.id !== project.id) {
      state.project = project;
      setActiveProjectInList(project.id);
    }
    openKanbanModal(node);
  };
  enter.addEventListener("click", openBoard);
  below.querySelector(".node-kanban-compact")?.addEventListener("click", openBoard);
  below.addEventListener("click", (e) => {
    if (e.target.closest(".method-activity-inspect")) return;
    if (e.target.closest(".node-kanban-compact")) return;
    openBoard(e);
  });
  wrap.appendChild(below);
  syncMethodActivity(below, node, board, context);
  if (!isHubMode()) {
    bindMethodLiveInspect(below, node, board, project);
  }
  if (project?.id && activityState.running.length) {
    void ensureRunningAuthors(project.id).then(() => refreshMethodActivityAuthors(project.id));
  }
}

function refreshKanbanActivityForProject(projectId, { nodeId = null } = {}) {
  const project =
    state.lab?.projectsById?.[projectId] ||
    (state.project?.id === projectId ? state.project : null);
  if (!project) return;

  if (state.project?.id === projectId) {
    state.project = project;
  }
  syncLabProject(project);

  let needsLayout = false;
  const context = activityContextForProject(project);

  for (const node of project.nodes || []) {
    if (nodeId && node.id !== nodeId) continue;
    if (node.node_type !== "method") continue;
    const board = getBoardForNode(project, node);
    if (!board) continue;

    const below = document.querySelector(
      `.node-wrap[data-project-id="${projectId}"][data-node-id="${node.id}"] .node-kanban-below`
    );
    const runningCount = getMethodActivityState(board).running.length;
    if (!below) {
      if (runningCount > 0) needsLayout = true;
      continue;
    }

    const oldRunningCount = Number(below.querySelector(":scope > .method-activity")?.dataset.runningCount || 0);
    if (oldRunningCount !== runningCount) {
      needsLayout = true;
      break;
    }
  }

  if (needsLayout) {
    scheduleMindmapRender();
    if (
      state.kanbanNodeId &&
      state.project?.id === projectId &&
      (!nodeId || state.kanbanNodeId === nodeId)
    ) {
      const openNode = project.nodes.find((n) => n.id === state.kanbanNodeId);
      if (openNode?.board_id) {
        renderKanbanBoard(project.boards[openNode.board_id]);
      }
    }
    return;
  }

  for (const node of project.nodes || []) {
    if (nodeId && node.id !== nodeId) continue;
    if (node.node_type !== "method") continue;
    const board = getBoardForNode(project, node);
    if (!board) continue;

    const below = document.querySelector(
      `.node-wrap[data-project-id="${projectId}"][data-node-id="${node.id}"] .node-kanban-below`
    );
    if (!below) continue;

    syncMethodActivity(below, node, board, context);
    bindMethodLiveInspect(below, node, board, project);
  }

  runningAuthorsByProject.delete(projectId);
  void ensureRunningAuthors(projectId, { force: true }).then(() => {
    refreshMethodActivityAuthors(projectId);
    syncLabActivityOverlay();
  });
  syncLabActivityOverlay();

  if (
    state.kanbanNodeId &&
    state.project?.id === projectId &&
    (!nodeId || state.kanbanNodeId === nodeId)
  ) {
    const openNode = project.nodes.find((n) => n.id === state.kanbanNodeId);
    if (openNode?.board_id) {
      renderKanbanBoard(project.boards[openNode.board_id]);
    }
  }
}

function refreshKanbanBelowForNode(nodeId) {
  const pid = state.project?.id;
  if (!pid) return;
  refreshKanbanActivityForProject(pid, { nodeId });
}

function displayTitle(node) {
  let t = (node.title || "").trim();
  const prefixes = {
    cause: /^причина:\s*/i,
    cause_evidence: /^доказательство:\s*/i,
    remediation: /^устранение:\s*/i,
  };
  const re = prefixes[node.node_type];
  if (re) t = t.replace(re, "");
  return t || node.title || "";
}

function setStatus(msg, isError = false) {
  const el = document.getElementById("save-status");
  if (!el) return;
  el.textContent = msg;
}

function setSyncError(msg) {
  const btn = document.getElementById("btn-sync");
  if (!btn) return;
  btn.classList.toggle("has-error", Boolean(msg));
  if (msg) btn.title = msg;
}

function updatePaperReviewLink() {
  const link = document.getElementById("btn-related-work");
  if (!link) return;
  const pid = relatedWorkProjectId();
  link.href = pid
    ? `literature.html?project=${encodeURIComponent(pid)}`
    : "literature.html";
  const needsBranch = isCompositeView() && !pid;
  link.classList.toggle("is-needs-branch", needsBranch);
  link.title = needsBranch
    ? "Сначала выберите ветку проекта в Laboratory"
    : "Related work — литература и обзор статей";
}

/** Project id that Related Work / literature should bind to. */
function relatedWorkProjectId() {
  if (state.literatureBranchId) return state.literatureBranchId;
  if (isCompositeView()) return null;
  const pid = state.project?.id;
  if (pid && !isCompositeVirtualId(pid)) return pid;
  return null;
}

function compositeMembersForCurrent() {
  if (!isCompositeView()) return [];
  const members = state.project?.members || [];
  if (members.length) {
    return members.map((m) => ({
      id: m.project_id,
      title: m.title || m.project_id,
    }));
  }
  const cid = state.project?.composite_id;
  if (!cid || !state.lab?.grouped) return [];
  for (const g of state.lab.grouped.groups || []) {
    const c = (g.composites || []).find((item) => item.id === cid);
    if (c) return compositeMemberMetas(c);
  }
  return [];
}

function shortBranchLabel(title, id) {
  const raw = String(title || id || "").trim();
  const head = raw.split(/[—\-·|]/)[0]?.trim() || raw;
  return head.length > 42 ? `${head.slice(0, 40)}…` : head;
}

function setLiteratureBranchId(projectId, { refreshList = true } = {}) {
  state.literatureBranchId = projectId || null;
  updatePaperReviewLink();
  if (refreshList) {
    setActiveProjectInList(state.project?.id);
  }
}

function selectLiteratureBranch(branchId) {
  if (!branchId) return;
  setLiteratureBranchId(branchId);
  setStatus(`Related Work → ${shortBranchLabel(
    compositeMembersForCurrent().find((m) => m.id === branchId)?.title,
    branchId
  )}`);
  flyToLiteratureBranch(branchId);
}

function nodeBelongsToBranch(node, branchId) {
  if (!node || !branchId) return false;
  return (
    node.source_project_id === branchId ||
    node.project_id === branchId
  );
}

function branchNodeIds(project, branchId) {
  const ids = new Set();
  if (!project || !branchId) return ids;
  for (const node of project.nodes || []) {
    if (nodeBelongsToBranch(node, branchId)) ids.add(node.id);
  }
  const boards = project.boards;
  const boardList = Array.isArray(boards)
    ? boards
    : boards && typeof boards === "object"
      ? Object.values(boards)
      : [];
  for (const board of boardList) {
    if (board?.source_project_id === branchId && board.owner_node_id) {
      ids.add(board.owner_node_id);
    }
  }
  for (const conflict of project.conflicts || []) {
    if (conflict?.projects && Object.prototype.hasOwnProperty.call(conflict.projects, branchId)) {
      ids.add(conflict.node_id);
    }
  }
  return ids;
}

function regionForBranchNodes(placement, branchId) {
  if (!placement) return null;
  const { project, positions, nodeSizes, region } = placement;
  const ids = branchNodeIds(project, branchId);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  for (const id of ids) {
    const node = (project.nodes || []).find((n) => n.id === id);
    if (!node || !isVisualNode(node)) continue;
    const pos = positions?.[id];
    if (!pos) continue;
    const size = nodeSizes?.[id] || computeNodeSize(node);
    const left = pos.x - size.w / 2;
    const top = pos.y - size.h / 2;
    const right = pos.x + size.w / 2;
    const bottom = pos.y + size.h / 2;
    minX = Math.min(minX, left);
    minY = Math.min(minY, top);
    maxX = Math.max(maxX, right);
    maxY = Math.max(maxY, bottom);
    found = true;
  }

  if (!found) {
    return region
      ? { x: region.x, y: region.y, width: region.width, height: region.height }
      : null;
  }

  const pad = 48;
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(maxX - minX + pad * 2, 160),
    height: Math.max(maxY - minY + pad * 2, 120),
  };
}

function findCompositePlacement() {
  const layout = labCameraLayout() || labWorldLayout || labWorldLayoutFull;
  if (!layout?.placements?.length) return null;
  const pid = state.project?.id;
  if (!pid) return null;
  return layout.placements.find((p) => p.project?.id === pid) || null;
}

function flyToLiteratureBranch(branchId) {
  if (!branchId || !labCamera) return;
  const placement = findCompositePlacement();
  const region = regionForBranchNodes(placement, branchId);
  if (!region) return;
  labCamera.flyToRegion(region, 420, 36);
}

function setLiteratureStatus(msg, isError = false) {
  const el = document.getElementById("literature-search-status");
  if (!el) return;
  el.textContent = msg;
  el.className =
    "literature-search-status" + (isError ? " error" : msg ? " ok" : "");
}

function updateReviewSetButton() {
  const btn = document.getElementById("literature-create-review-set");
  if (!btn) return;
  btn.disabled = !state.literatureResults?.length;
}

function selectedLiteratureLimit() {
  const input = document.getElementById("literature-limit");
  const raw = Number(input?.value || 10);
  const limit = Math.max(1, Math.min(50, Number.isFinite(raw) ? Math.round(raw) : 10));
  if (input) input.value = String(limit);
  return limit;
}

function renderLiteratureResults(results = [], query = "") {
  const root = document.getElementById("literature-results");
  if (!root) return;

  if (!results.length) {
    const text = query
      ? `No strong matches found for "${query}". Try more specific keywords from the topic or method name.`
      : "Enter a research question and press the button to rank relevant papers automatically.";
    root.innerHTML = `<p class="literature-empty">${escapeHtml(text)}</p>`;
    updateReviewSetButton();
    return;
  }

  root.innerHTML = results
    .map(
      (paper, index) => `
        <article class="literature-result-card">
          <div class="literature-result-rank">${index + 1}</div>
          <div class="literature-result-body">
            <a class="literature-result-title" href="${escapeHtml(paper.arxiv_url)}" target="_blank" rel="noreferrer">${escapeHtml(paper.title)}</a>
            <p class="literature-result-meta">
              <span>score ${paper.score.toFixed(3)}</span>
              ${
                paper.matched_terms?.length
                  ? `<span>matched: ${escapeHtml(paper.matched_terms.join(", "))}</span>`
                  : "<span>matched by title similarity</span>"
              }
            </p>
            ${
              paper.abstract_preview
                ? `<p class="literature-result-abstract">${escapeHtml(paper.abstract_preview)}</p>`
                : ""
            }
          </div>
        </article>`
    )
    .join("");
  updateReviewSetButton();
}

async function onLiteratureSearchSubmit(e) {
  e.preventDefault();
  const queryEl = document.getElementById("literature-query");
  const button = document.getElementById("literature-search-button");
  const query = queryEl?.value?.trim() || "";
  const limit = selectedLiteratureLimit();
  if (!query) {
    setLiteratureStatus("Enter a research question first.", true);
    renderLiteratureResults([], "");
    return;
  }

  button?.setAttribute("disabled", "disabled");
  setLiteratureStatus("Searching the local paper library…");
  try {
    const data = await KoiApi.searchLibrary(query, limit);
    state.literatureResults = data.results || [];
    renderLiteratureResults(state.literatureResults, query);
    setLiteratureStatus(
      `${data.count} paper${data.count === 1 ? "" : "s"} ranked using title and abstract relevance.`
    );
  } catch (err) {
    renderLiteratureResults([], query);
    setLiteratureStatus(err.message, true);
  } finally {
    button?.removeAttribute("disabled");
  }
}

async function createReviewSetFromResults() {
  const queryEl = document.getElementById("literature-query");
  const btn = document.getElementById("literature-create-review-set");
  const query = queryEl?.value?.trim() || "";
  const limit = selectedLiteratureLimit();
  if (!query) {
    setLiteratureStatus("Enter a research question first.", true);
    return;
  }
  if (!state.literatureResults?.length) {
    setLiteratureStatus("Run the literature search before creating a review set.", true);
    return;
  }

  btn?.setAttribute("disabled", "disabled");
  setLiteratureStatus("Creating a ResearcherOS review set…");
  try {
    const data = await KoiApi.createReviewSet(query, limit);
    await loadProjectList(data.project?.id);
    await switchProject(data.project?.id);
    setLiteratureStatus(
      `Review set created with ${data.count} paper${data.count === 1 ? "" : "s"} and opened as a new project.`
    );
  } catch (err) {
    setLiteratureStatus(err.message, true);
  } finally {
    updateReviewSetButton();
  }
}

/** Эксперименты живут в канбане, на карте не показываем. */
function isVisualNode(node) {
  return node.node_type !== "experiment";
}

function buildTree(nodes, parentId = null) {
  return nodes
    .filter((n) => n.parent_id === parentId && isVisualNode(n))
    .sort(
      (a, b) =>
        (TYPE_ORDER[a.node_type] ?? 9) - (TYPE_ORDER[b.node_type] ?? 9)
    )
    .map((n) => ({ ...n, children: buildTree(nodes, n.id) }));
}

function kanbanBelowExtra(node) {
  if (!nodeHasKanban(node)) return 0;
  const board = getBoardForNode(state.project, node);
  const inProc = board?.cards?.filter((c) => c.column_id === "running").length ?? 0;
  if (document.documentElement.dataset.appVariant === "quick") return inProc > 0 ? 34 : 0;
  return inProc > 0 ? KANBAN_BELOW_H + METHOD_ACTIVITY_H : KANBAN_BELOW_H;
}

function halfH(node) {
  const s = nodeSize(node);
  return s.h / 2 + kanbanBelowExtra(node) / 2 + (nodeHasKanban(node) ? 8 : 0);
}

/** Y center for each tree level (top → bottom). */
function buildDepthY(root) {
  const maxH = {};
  const edgeGaps = {};
  function walk(n, d) {
    maxH[d] = Math.max(maxH[d] || 0, halfH(n));
    edgeGaps[d] = Math.max(edgeGaps[d] || 0, edgeLabelHeight(n));
    (n.children || []).forEach((c) => walk(c, d + 1));
  }
  walk(root, 0);
  const maxDepth = Math.max(0, ...Object.keys(maxH).map(Number));
  const y = {};
  let cur = LAYOUT.topPad + (maxH[0] || 0);
  y[0] = cur;
  for (let d = 1; d <= maxDepth; d++) {
    cur += maxH[d - 1] + LAYOUT.vGap + (edgeGaps[d] || 0) + maxH[d];
    y[d] = cur;
  }
  return y;
}

function subtreeWidth(node) {
  const kids = node.children || [];
  const childrenWidth = kids.reduce((width, child) => width + subtreeWidth(child), 0)
    + Math.max(0, kids.length - 1) * LAYOUT.hGap;
  return Math.max(nodeSize(node).w, edgeCaption(node) ? 200 : 0, childrenWidth);
}

/** Only research nodes participate in layout; editing controls stay attached. */
function layoutTopDown(node, depth, xLeft, yByDepth, positions) {
  const kids = node.children || [];
  const width = subtreeWidth(node);
  const childrenWidth = kids.reduce((sum, child) => sum + subtreeWidth(child), 0)
    + Math.max(0, kids.length - 1) * LAYOUT.hGap;
  let cursor = xLeft + (width - childrenWidth) / 2;
  const centers = [];
  kids.forEach((child, i) => {
    if (i > 0) cursor += LAYOUT.hGap;
    cursor = layoutTopDown(child, depth + 1, cursor, yByDepth, positions);
    centers.push(positions[child.id].x);
  });
  positions[node.id] = {
    x: centers.length ? (centers[0] + centers[centers.length - 1]) / 2 : xLeft + width / 2,
    y: yByDepth[depth],
    node,
  };
  return xLeft + width;
}

function collectDescendants(nodeId, nodes) {
  const ids = [nodeId];
  const children = nodes.filter((n) => n.parent_id === nodeId);
  children.forEach((c) => ids.push(...collectDescendants(c.id, nodes)));
  return ids;
}

function shiftSubtree(nodeId, dx, dy, positions) {
  for (const id of collectDescendants(nodeId, projectTreeNodes(state.project.nodes))) {
    if (positions[id]) {
      positions[id].x += dx;
      positions[id].y += dy;
    }
  }
}

/** Children always below parent with a vertical gap. */
function enforceVerticalOrder(positions) {
  for (const { node: n } of Object.values(positions)) {
    if (!n.parent_id || !isVisualNode(n)) continue;
    const parent = positions[n.parent_id]?.node;
    const pPos = positions[n.parent_id];
    const cPos = positions[n.id];
    if (!parent || !pPos || !cPos) continue;
    const pb = bboxFromPos(pPos, parent);
    const cb = bboxFromPos(cPos, n);
    const needTop = pb.bottom + LAYOUT.vGap;
    if (cb.top < needTop - 2) {
      shiftSubtree(n.id, 0, needTop - cb.top, positions);
    }
  }
}

function bboxFromPos(pos, node) {
  const s = nodeSize(node);
  const below = node ? kanbanBelowExtra(node) : 0;
  return {
    left: pos.x - s.w / 2,
    right: pos.x + s.w / 2,
    top: pos.y - s.h / 2,
    bottom: pos.y + s.h / 2 + below,
    w: s.w,
    h: s.h + below,
  };
}

function nodeBBox(pos, node) {
  return bboxFromPos(pos, node);
}

function bboxesOverlap(a, b, margin = 14) {
  return !(
    a.right + margin < b.left ||
    a.left - margin > b.right ||
    a.bottom + margin < b.top ||
    a.top - margin > b.bottom
  );
}

function isParentChild(idA, idB) {
  const nodes = projectTreeNodes(state.project.nodes);
  const a = nodes.find((n) => n.id === idA);
  const b = nodes.find((n) => n.id === idB);
  if (!a || !b) return false;
  return a.parent_id === idB || b.parent_id === idA;
}

/** Resolve horizontal overlaps between siblings/cousins. */
function resolveOverlaps(positions) {
  const ids = Object.keys(positions);
  for (let iter = 0; iter < 16; iter++) {
    let moved = false;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const idA = ids[i];
        const idB = ids[j];
        if (isParentChild(idA, idB)) continue;
        const pa = positions[idA];
        const pb = positions[idB];
        const ba = bboxFromPos(pa, pa.node);
        const bb = bboxFromPos(pb, pb.node);
        if (!bboxesOverlap(ba, bb, 10)) continue;

        const overlapX =
          Math.min(ba.right, bb.right) - Math.max(ba.left, bb.left);
        const push = overlapX / 2 + 12;
        pa.x -= push;
        pb.x += push;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

/** Fit tree into viewport; keep top anchor. */
function scaleTreeToFit(positions, width, height) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of Object.values(positions)) {
    const b = bboxFromPos(p, p.node);
    const labelHalfWidth = edgeCaption(p.node) ? 100 : 0;
    minX = Math.min(minX, b.left, p.x - labelHalfWidth);
    maxX = Math.max(maxX, b.right, p.x + labelHalfWidth);
    minY = Math.min(minY, b.top);
    maxY = Math.max(maxY, b.bottom);
  }
  const treeW = maxX - minX;
  const treeH = maxY - minY;
  if (treeW <= 0 || treeH <= 0) return;

  const availW = width - LAYOUT.pad * 2;
  const availH = height - LAYOUT.pad * 2;
  const scale = Math.min(availW / treeW, availH / treeH, 1);
  const offsetX = (width - treeW * scale) / 2 - minX * scale;
  const offsetY = LAYOUT.topPad - minY * scale;

  for (const p of Object.values(positions)) {
    p.x = p.x * scale + offsetX;
    p.y = p.y * scale + offsetY;
  }
}

function boundaryPoint(fromX, fromY, toX, toY, size) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const isOval = size.shape === "oval" || (size.round === "50%" && size.w !== size.h);
  if (size.round === "50%" && !isOval) {
    const rad = size.w / 2;
    return { x: fromX + ux * rad, y: fromY + uy * rad };
  }
  if (isOval) {
    const a = size.w / 2;
    const b = size.h / 2;
    const t = 1 / Math.sqrt((ux / a) ** 2 + (uy / b) ** 2);
    return { x: fromX + ux * t, y: fromY + uy * t };
  }
  const hw = size.w / 2;
  const hh = size.h / 2;
  const scale = Math.min(
    Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : Infinity,
    Math.abs(uy) > 1e-6 ? hh / Math.abs(uy) : Infinity
  );
  return { x: fromX + ux * scale, y: fromY + uy * scale };
}

function renderEdges(svg, positions, width, height) {
  svg.removeAttribute("aria-hidden");
  svg.setAttribute("aria-label", "Связи дерева");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.innerHTML = treeEdgeDefs("focus-edge");
  const drawEdge = (from, to, fs, ts, node) => {
    if (!from || !to) return;
    appendTreeEdge(svg, {x: from.x, y: from.y + fs.h / 2 + kanbanBelowExtra(from.node)},
      {x: to.x, y: to.y - ts.h / 2}, node, "focus-edge", openEdgeEditor);
  };

  Object.values(positions).forEach(({ node: n }) => {
    if (!n.parent_id || !isVisualNode(n)) return;
    const parent = positions[n.parent_id]?.node;
    if (!parent || !isVisualNode(parent)) return;
    drawEdge(
      positions[n.parent_id],
      positions[n.id],
      nodeSize(parent),
      nodeSize(n),
      n
    );
  });

}

function withProject(project, fn) {
  const savedProject = state.project;
  const savedSizes = state.nodeSizes;
  state.project = project;
  try {
    return fn();
  } finally {
    state.project = savedProject;
    state.nodeSizes = savedSizes;
  }
}

function shiftPositions(positions, dx, dy) {
  const out = {};
  for (const [id, pos] of Object.entries(positions)) {
    out[id] = { ...pos, x: pos.x + dx, y: pos.y + dy };
  }
  return out;
}

function visibleTreeContent(project, allPositions) {
  const view = organizer.view?.group.projectId === project.id ? organizer.view.group : null;
  const groups = view ? [] : organizer.groups.flatMap((group) => {
    if (group.projectId !== project.id) return [];
    const members = group.nodes.map((id) => allPositions[id]).filter(Boolean);
    if (!members.length) return [];
    const x = members.reduce((sum, member) => sum + member.x, 0) / members.length;
    const y = members.reduce((sum, member) => sum + member.y, 0) / members.length;
    return [{ ...group, x: x + (group.offset?.x || 0), y: y + (group.offset?.y || 0), count: members.length }];
  });
  const hidden = new Set(groups.flatMap(({ nodes }) => nodes));
  const positions = Object.fromEntries(Object.entries(allPositions).filter(([id]) =>
    view ? view.nodes.includes(id) : !hidden.has(id)));
  return { positions, groups };
}

function positionsBBox(positions, groups) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of Object.values(positions)) {
    const b = bboxFromPos(p, p.node);
    const labelHalfWidth = edgeCaption(p.node) ? 100 : 0;
    minX = Math.min(minX, b.left, p.x - labelHalfWidth);
    maxX = Math.max(maxX, b.right, p.x + labelHalfWidth);
    minY = Math.min(minY, b.top - 23);
    maxY = Math.max(maxY, b.bottom);
  }
  for (const group of groups) {
    minX = Math.min(minX, group.x - 150);
    maxX = Math.max(maxX, group.x + 150);
    minY = Math.min(minY, group.y - 60);
    maxY = Math.max(maxY, group.y + 60);
  }
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function computeProjectLayout(project) {
  // Preview only in the layout. Save, navigation and editing use persisted nodes.
  const draft = agentEdits.find(edit => edit.project_id === project.id && edit.draft)?.draft;
  if (draft && project.nodes.some(n => n.id === draft.parent_id) &&
      !project.nodes.some(n => n.parent_id === draft.parent_id && n.title.trim() === draft.title.trim())) {
    project = {...project, nodes: [...project.nodes, {...draft, id: "__review-draft__", reviewDraft: true}]};
  }
  return withProject(project, () => {
    buildSizeCache();
    const trees = buildTree(projectTreeNodes(project.nodes));
    const root = trees[0];
    if (!root) return null;
    const yByDepth = buildDepthY(root);
    const positions = {};
    layoutTopDown(root, 0, 0, yByDepth, positions);
    enforceVerticalOrder(positions);
    resolveOverlaps(positions);
    enforceVerticalOrder(positions);
    resolveOverlaps(positions);
    for (const [id, delta] of Object.entries(organizer.offsets[project.id] || {})) {
      if (!positions[id]) continue;
      positions[id].x += delta.x;
      positions[id].y += delta.y;
    }
    const visible = visibleTreeContent(project, positions);
    return {
      positions, visible,
      bbox: positionsBBox(visible.positions, visible.groups),
      nodeSizes: { ...state.nodeSizes },
    };
  });
}

function getViewMode() {
  return state.view?.mode || "chief";
}

function findProgramIdForProject(grouped, projectId) {
  if (!grouped || !projectId) return null;
  const compositeKey = isCompositeVirtualId(projectId)
    ? projectId.slice("composite:".length)
    : null;
  for (const g of grouped.groups || []) {
    if (g.projects?.some((p) => p.id === projectId)) return g.id;
    if (compositeKey && g.composites?.some((c) => c.id === compositeKey)) return g.id;
  }
  if (grouped.ungrouped?.some((p) => p.id === projectId)) return "";
  return grouped.groups?.[0]?.id ?? "";
}

function findProgramRegion(layout, programId) {
  const program = layout?.programs?.find((p) => p.id === (programId ?? ""));
  if (!program) return null;
  return {
    x: program.x,
    y: program.y,
    width: program.width,
    height: program.height,
  };
}

const treeUndo = [];
const treeRedo = [];
let replayingTreeAction = false;

function updateTreeHistoryButtons() {
  for (const [name, stack] of [["undo", treeUndo], ["redo", treeRedo]]) {
    const button = document.querySelector(`[data-tree-history="${name}"]`);
    if (button) button.disabled = replayingTreeAction || !stack.length;
  }
}

function rememberTreeAction(action) {
  treeUndo.push(action);
  if (treeUndo.length > 100) treeUndo.shift();
  treeRedo.length = 0;
  updateTreeHistoryButtons();
}

async function replayTreeAction(redo) {
  const stack = redo ? treeRedo : treeUndo;
  if (!stack.length || replayingTreeAction || treeMovePending || archiveSavePending) return;
  replayingTreeAction = true;
  updateTreeHistoryButtons();
  try {
    const inverse = await stack.at(-1)();
    if (inverse) {
      stack.pop();
      (redo ? treeUndo : treeRedo).push(inverse);
    }
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    replayingTreeAction = false;
    updateTreeHistoryButtons();
  }
}

function reverseMove(token) {
  return async () => {
    const grouped = await KoiApi.undoTreeMove(token);
    state.lab.grouped = grouped;
    state.lab.hiddenMemberIds = hiddenCompositeMemberIds(grouped);
    renderLabMindmap();
    await loadProjectList(state.project?.id);
    return reverseMove(grouped.undo_token);
  };
}

function reverseArchive(keys, on) {
  return async () => await setTreeArchived(keys, on, false) && reverseArchive(keys, !on);
}

let treeMovePending = false;

async function moveCanvasTree(id, sourceId, programId, beforeId = null, label = "Перемещено дерево") {
  if (replayingTreeAction || treeMovePending || id === beforeId) return;
  treeMovePending = true;
  try {
    const grouped = await KoiApi.moveProgramTree(id, sourceId, programId, beforeId);
    state.lab.grouped = grouped;
    state.lab.hiddenMemberIds = hiddenCompositeMemberIds(grouped);
    organizer.clipboard = null;
    if (grouped.undo_token) rememberTreeAction(reverseMove(grouped.undo_token));
    const title = grouped.groups.find((group) => group.id === programId)?.title || "Без программы";
    commitCanvas(label, id, [], title);
    renderLabMindmap({ preserveCamera: true });
    const placed = labWorldLayoutFull?.placements.find(({ project, region }) =>
      project.id === id && region.programId === programId);
    if (placed) {
      const { x, y, width, height } = placed.region;
      labCamera.centerAtWorld(x + width / 2, y + height / 2, 0);
    }
    await loadProjectList(state.project?.id);
    setStatus(label);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    treeMovePending = false;
  }
}

let cancelArmedTreeMove = null;

function armCanvasTreeMove(frame, button, sourceId) {
  const alreadyArmed = button.getAttribute("aria-pressed") === "true";
  cancelArmedTreeMove?.();
  if (alreadyArmed || treeMovePending || organizer.view) return;
  const viewport = document.getElementById("mindmap-viewport");
  const layer = frame.parentElement;
  const id = frame.dataset.projectId;
  const frames = [...layer.querySelectorAll(".lab-project-frame")];
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const marker = document.createElement("div");
  marker.className = "canvas-insert-marker";
  let start, pointerId, ghost;

  function cancel() {
    listeners.abort();
    if (pointerId != null && viewport.hasPointerCapture(pointerId)) viewport.releasePointerCapture(pointerId);
    marker.remove();
    ghost?.remove();
    frame.classList.remove("tree-moving");
    button.setAttribute("aria-pressed", "false");
    cancelArmedTreeMove = null;
  }

  function destination(event) {
    const { clientX: x, clientY: y } = event;
    const bounds = viewport.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null;
    const row = frames.filter(item => {
      const rect = item.getBoundingClientRect();
      const gap = 4 * labCamera.scale;
      return y >= rect.top - gap && y < rect.bottom + gap;
    });
    if (!row.length) return null;
    const program = row[0].dataset.programId;
    if (!program && isCompositeVirtualId(id)) return null;
    const next = row.find(item => {
      const rect = item.getBoundingClientRect();
      return x < rect.left + rect.width / 2;
    });
    const rect = (next || row.at(-1)).getBoundingClientRect();
    Object.assign(marker.style, { left: (next ? rect.left : rect.right) + "px",
      top: Math.max(bounds.top, rect.top) + "px", height: Math.min(rect.bottom, bounds.bottom) - Math.max(bounds.top, rect.top) + "px" });
    return { program, before: next?.dataset.projectId };
  }

  cancelArmedTreeMove = cancel;
  frame.classList.add("tree-moving");
  button.setAttribute("aria-pressed", "true");
  viewport.focus({ preventScroll: true });
  document.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || button.contains(event.target)) return;
    const rect = frame.getBoundingClientRect();
    if (!viewport.contains(event.target) || event.target.closest(".canvas-tree-actions") ||
        event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
      cancel();
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    pointerId = event.pointerId;
    start = { x: event.clientX, y: event.clientY };
    viewport.setPointerCapture(pointerId);
  }, options);
  document.addEventListener("pointermove", event => {
    if (event.pointerId !== pointerId) return;
    event.stopImmediatePropagation();
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!ghost && Math.abs(dx) + Math.abs(dy) <= 4) return;
    if (!ghost) {
      ghost = document.createElement("div");
      ghost.className = "canvas-drag-ghost";
      ghost.inert = true;
      const outline = frame.cloneNode(true);
      outline.classList.remove("tree-moving");
      ghost.append(outline);
      const edges = document.getElementById("edges");
      const selector = '[data-project-id="' + CSS.escape(id) + '"]';
      const lines = edges.querySelector(".lab-tree-edges" + selector);
      if (lines) {
        const svg = edges.cloneNode(false);
        svg.removeAttribute("id");
        svg.append(lines.cloneNode(true));
        ghost.append(svg);
      }
      const nodes = layer.querySelector(".lab-project-nodes" + selector);
      if (nodes) ghost.append(nodes.cloneNode(true));
      layer.append(ghost);
      document.body.append(marker);
    }
    ghost.style.transform = `translate(${dx / labCamera.scale}px, ${dy / labCamera.scale}px)`;
    marker.hidden = !destination(event);
  }, options);
  document.addEventListener("pointerup", event => {
    if (event.pointerId !== pointerId) return;
    event.stopImmediatePropagation();
    pointerId = null;
    if (!ghost) return;
    const target = destination(event);
    cancel();
    if (target) void moveCanvasTree(id, sourceId, target.program, target.before);
  }, options);
  document.addEventListener("keydown", event => { if (event.key === "Escape") cancel(); }, options);
  document.addEventListener("contextmenu", event => { event.preventDefault(); event.stopImmediatePropagation(); cancel(); }, options);
  viewport.addEventListener("lostpointercapture", event => { if (event.pointerId === pointerId) cancel(); }, options);
  viewport.addEventListener("pointercancel", cancel, options);
  viewport.addEventListener("wheel", event => { if (ghost) { event.preventDefault(); event.stopImmediatePropagation(); } }, { ...options, passive: false });
  window.addEventListener("blur", cancel, options);
}

function canvasTreeAction(action, id, anchor, programId) {
  if (action === "history") return openCanvasHistory(id);
  if (isHubMode()) return;
  if (action === "cut") {
    organizer.clipboard = { id, programId };
    commitCanvas("Дерево вырезано", id);
    setStatus("Выберите, перед каким деревом вставить");
  } else if (action === "paste") {
    const source = organizer.clipboard;
    if (source) {
      void moveCanvasTree(source.id, source.programId, programId, id, "Дерево вставлено");
    }
  } else if (action === "move") {
    const panel = document.getElementById("canvas-tree-actions") || document.createElement("section");
    panel.id = "canvas-tree-actions";
    panel.className = "tb tree-tools canvas-tree-menu";
    panel.popover = "auto";
    if (!panel.isConnected) document.body.append(panel);
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Куда переместить дерево");
    select.autofocus = true;
    const snapshot = labNavigationSnapshot();
    const targets = [...snapshot.programs];
    if (!targets.some((program) => program.id === "")) {
      targets.push({ id: "", title: "Без программы", entries: [] });
    }
    for (const program of targets) {
      if (!program.id && isCompositeVirtualId(id)) continue;
      const group = document.createElement("optgroup");
      group.label = program.title;
      for (const entry of program.entries) {
        if (entry.id === id) continue;
        group.append(new Option(`Перед: ${entry.title}`, JSON.stringify([program.id, entry.id])));
      }
      group.append(new Option("В конец программы", JSON.stringify([program.id, null])));
      select.append(group);
    }
    const move = document.createElement("button");
    move.type = "button";
    move.textContent = "Переместить";
    move.onclick = () => {
      if (!select.value) return;
      panel.hidePopover();
      void moveCanvasTree(id, programId, ...JSON.parse(select.value));
    };
    panel.replaceChildren(select, move);
    if (anchor) {
      const box = anchor.getBoundingClientRect();
      panel.style.top = `${Math.min(innerHeight - 60, box.bottom + 5)}px`;
      panel.style.left = `${Math.max(8, Math.min(innerWidth - 330, box.left))}px`;
    }
    if (!panel.matches(":popover-open")) panel.showPopover();
  }
}

function openCanvasHistory(projectId = null, nodeId = null) {
  let panel = document.getElementById("canvas-history");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "canvas-history";
    panel.className = "ux-history";
    panel.popover = "auto";
    document.body.append(panel);
    panel.addEventListener("toggle", () => {
      document.querySelector(".canvas-history-trigger")?.setAttribute("aria-expanded", String(panel.matches(":popover-open")));
    });
  }
  const anchor = document.querySelector(".header-history:not([hidden])")?.getBoundingClientRect();
  if (anchor) {
    panel.style.inset = `${anchor.bottom + 7}px auto auto ${Math.max(8, Math.min(anchor.left, innerWidth - 287))}px`;
  }
  const list = document.createElement("div");
  list.className = "ux-history-scroll";
  const heading = document.createElement("h5");
  heading.textContent = `История ${nodeId ? "узла" : projectId ? "дерева" : "изменений"}`;
  list.append(heading);
  if (projectId || nodeId) {
    const all = document.createElement("button");
    all.type = "button";
    all.textContent = "Вся история";
    all.onclick = () => openCanvasHistory();
    list.append(all);
  }
  const entries = organizer.history.filter((entry) =>
    (!projectId || entry.projectId === projectId) && (!nodeId || entry.nodeIds.includes(nodeId)));
  for (const entry of entries) {
    const row = document.createElement("details");
    row.className = "ux-row";
    const label = document.createElement("summary");
    const action = document.createElement("strong");
    action.className = "ux-action";
    action.textContent = entry.label;
    const time = document.createElement("small");
    time.textContent = new Date(entry.date).toLocaleString("ru-RU");
    label.append(action, time);
    const detail = document.createElement("p");
    detail.textContent = [entry.projectId && projectName(entry.projectId), entry.detail].filter(Boolean).join(" · ");
    row.append(label, detail);
    list.append(row);
  }
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.textContent = "Изменений пока нет";
    list.append(empty);
  }
  panel.replaceChildren(list);
  if (!panel.matches(":popover-open")) panel.showPopover();
}

function selectedCanvasNode() {
  if (organizer.selection.size !== 1) return null;
  const project = state.lab?.projectsById?.[organizer.selectionProject];
  const [id] = organizer.selection;
  const node = project?.nodes?.find((entry) => entry.id === id);
  const wrap = [...document.querySelectorAll(".node-wrap[data-node-id]")].find((entry) =>
    entry.dataset.projectId === project?.id && entry.dataset.nodeId === id);
  return node && wrap ? { project, node, wrap } : null;
}

function updateCanvasOrganizer() {
  const tools = document.getElementById("canvas-organizer-tools");
  if (!tools) return;
  const selected = selectedCanvasNode();
  const selectedGroup = organizer.selectedGroup;
  for (const entry of document.querySelectorAll(".canvas-subgraph[data-group-id]")) {
    entry.querySelector(".subgraph-select").setAttribute("aria-pressed", String(entry.dataset.groupId === selectedGroup));
  }
  tools.querySelector("[data-edit]").disabled = !selected && !selectedGroup;
  tools.querySelector("[data-move]").disabled = !organizer.selection.size && !selectedGroup;
  tools.querySelector("[data-move]").setAttribute("aria-pressed", String(Boolean(organizer.moveNodes)));
  tools.querySelector("[data-type]").disabled = !selected || Boolean(selected.node.parent_id);
  tools.querySelector("[data-group]").disabled = organizer.selection.size < 2 || Boolean(organizer.view);
  tools.querySelector("[data-leave]").hidden = !organizer.view;
  tools.querySelector("[data-ungroup]").hidden = !organizer.view;
  tools.hidden = isHubMode() || agentEditingTree(organizer.selectionProject) || (!organizer.view && !organizer.selection.size && !selectedGroup);
  for (const wrap of document.querySelectorAll(".node-wrap[data-node-id]")) {
    const active = wrap.dataset.projectId === organizer.selectionProject && organizer.selection.has(wrap.dataset.nodeId);
    wrap.classList.toggle("is-group-selected", active);
    wrap.classList.toggle("is-node-moving", active && Boolean(organizer.moveNodes));
    const plus = wrap.querySelector(".canvas-node-plus");
    if (plus) plus.hidden = !active || !selected || Boolean(organizer.moveNodes);
  }
}

function selectCanvasNode(project, node, toggle = false) {
  organizer.selectedGroup = null;
  if (!toggle || organizer.selectionProject !== project.id) organizer.selection.clear();
  organizer.selectionProject = project.id;
  organizer.moveNodes = false;
  if (toggle && organizer.selection.has(node.id)) organizer.selection.delete(node.id);
  else organizer.selection.add(node.id);
  updateCanvasOrganizer();
}

// ResearchOS.html's .out gesture: a loose link dropped on the canvas opens
// the same child editor as the plus, on the side chosen by the pointer.
function openInlineChild(project, parent, wrap, drop = null) {
  const types = allowedChildTypes(parent.source_node?.node_type || parent.node_type);
  if (!types.length || document.querySelector(".canvas-inline-child")) return;
  let ghost;
  const removeGhost = () => { ghost?.remove(); ghost = null; };
  function previewChild(type) {
    removeGhost();
    const context = canvasChildPlacement(project, parent, wrap);
    if (!context) return;
    const { layer, region, nodes, nodeSizes, parentNode, draft } = context;
    const cardHeight = ({ id }) => nodeSizes[id]?.h || 130;
    const plan = layoutDraftTree(parentNode, draft, { NODES: nodes, cell: region, cardHeight }, drop?.side);
    const { x, y } = plan.positions.get(draft.id);
    ghost = document.createElement("div");
    ghost.className = `canvas-child-ghost node ghost graph-color-${type}`;
    ghost.innerHTML = '<b></b><div class="card"><span>Новый узел</span></div>';
    ghost.querySelector("b").textContent = TYPE_LABELS[type] || type;
    ghost.style.left = `${region.x + x}px`;
    ghost.style.top = `${region.y + y}px`;
    layer.append(ghost);
  }
  return showChildTypes(document.getElementById("mindmap"), wrap.querySelector(".canvas-node-plus"),
    types, TYPE_LABELS, type => startCanvasChildDraft(project, parent, wrap, type, drop?.side),
    drop, previewChild, removeGhost);
}

function canvasChildPlacement(project, parent, wrap) {
  const placement = labWorldLayoutFull?.placements.find((entry) => entry.project.id === project.id);
  const layer = wrap.parentElement;
  const parentPosition = placement?.positions[parent.id];
  if (!parentPosition || !layer || !labCamera) return;

  const { region, nodeSizes } = placement;
  const memberIds = organizer.view?.group.projectId === project.id ? organizer.view.group.nodes : null;
  const nodes = Object.values(placement.positions).filter(({ node }) =>
    isVisualNode(node) && (!memberIds || memberIds.includes(node.id))).map(({ node, x, y }) => ({
      id: node.id, par: node.parent_id,
      x: x - region.x - 150, y: y - region.y - (nodeSizes[node.id]?.h || 84) / 2,
    }));
  const parentNode = nodes.find(({ id }) => id === parent.id);
  if (!parentNode) return;
  const draft = { id: "__canvas-child__", par: parent.id, x: region.width, y: 0 };
  return { placement, layer, region, nodeSizes, nodes, parentNode, draft };
}

function startCanvasChildDraft(project, parent, wrap, type, side = "right") {
  if (document.querySelector(".canvas-inline-child")) return;
  const context = canvasChildPlacement(project, parent, wrap);
  if (!context) return;
  const { placement, layer, region, nodeSizes, nodes, parentNode, draft } = context;
  const canvas = { x: labCamera.x, y: labCamera.y, scale: labCamera.scale };
  const previousSelection = [...organizer.selection];
  const form = canvasChildForm(type, TYPE_LABELS[type]);
  const title = form.querySelector("[contenteditable]");
  const save = form.querySelector(".edit-save");
  const source = parent.source_node || parent;
  const actions = form.querySelector(".edit-actions");
  if (needsProblemEdge(source, type)) {
    const fields = document.createElement("div");
    fields.className = "canvas-child-edge-fields";
    fields.innerHTML = '<label>Тип связи <select name="edge_type"></select></label><label>Подпись связи <textarea name="edge_label" rows="2" maxlength="500"></textarea></label>';
    actions.prepend(fields);
    configureEdgeFields(form, source, type);
  }
  const feedback = document.createElement("span");
  feedback.setAttribute("role", "alert");
  feedback.hidden = true;
  actions.prepend(feedback);
  layer.append(form);

  const edges = document.getElementById("edges");
  const edgeGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
  edgeGroup.setAttribute("pointer-events", "none");
  edges.append(edgeGroup);
  const oldEdges = [...edges.querySelectorAll(".lab-tree-edges")].find((el) => el.dataset.projectId === project.id);
  if (oldEdges) oldEdges.style.visibility = "hidden";
  const mounted = new Map([...layer.querySelectorAll(".node-wrap[data-node-id]")].map((el) => [el.dataset.nodeId, el]));
  const height = ({ id }) => id === draft.id ? form.querySelector(".card").offsetHeight :
    mounted.get(id)?.querySelector(".map-node")?.offsetHeight || nodeSizes[id]?.h || 130;
  let busy = false;
  let plan;
  function renderDraft() {
    plan = layoutDraftTree(parentNode, draft, { NODES: nodes, cell: region, cardHeight: height }, side);
    for (const node of nodes) {
      const position = plan.positions.get(node.id);
      const el = mounted.get(node.id);
      if (!position || !el) continue;
      el.style.translate = `${position.x - node.x}px ${position.y - node.y}px`;
    }
    const position = plan.positions.get(draft.id);
    form.style.left = `${region.x + position.x}px`;
    form.style.top = `${region.y + position.y}px`;
    edgeGroup.replaceChildren();
    for (const node of [...nodes, draft]) {
      const from = plan.positions.get(node.par);
      const to = plan.positions.get(node.id);
      if (!from || !to) continue;
      appendTreeEdge(edgeGroup,
        { x: region.x + from.x + 150, y: region.y + from.y + height({ id: node.par }) },
        { x: region.x + to.x + 150, y: region.y + to.y },
        node.id === draft.id ? { node_type: type } : placement.positions[node.id].node,
        "lab-edge");
    }
  }

  const dismiss = (restore = true) => {
    form.remove();
    edgeGroup.remove();
    if (oldEdges) oldEdges.style.visibility = "";
    mounted.forEach((el) => { el.style.translate = ""; });
    document.removeEventListener("pointerdown", outside, true);
    if (restore) {
      organizer.selection = new Set(previousSelection);
      updateCanvasOrganizer();
      labCamera.restoreView(canvas);
    }
  };
  const outside = (event) => {
    if (!busy && (!form.isConnected || !form.contains(event.target))) dismiss(form.isConnected);
  };
  document.addEventListener("pointerdown", outside, true);
  organizer.selection.clear();
  updateCanvasOrganizer();
  renderDraft();

  // ResearchOS.html revealNew, expressed in beta's world coordinates.
  const pos = plan.positions.get(draft.id);
  const view = labCamera.viewportWorldRect();
  let x = view.x + view.width / 2, y = view.y + view.height / 2;
  const left = region.x + pos.x - 30, right = left + 360;
  const top = region.y + pos.y - 40, bottom = top + height(draft) + Math.max(140, actions.offsetHeight + 56);
  if (left < x - view.width / 2) x = left + view.width / 2;
  if (right > x + view.width / 2) x = right - view.width / 2;
  if (top < y - view.height / 2) y = top + view.height / 2;
  if (bottom > y + view.height / 2) y = bottom - view.height / 2;
  labCamera.centerAtWorld(x, y);

  form.querySelector(".edit-cancel").onclick = () => { if (!busy) dismiss(); };
  form.onkeydown = (event) => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === "Escape" && !busy) { event.preventDefault(); dismiss(); }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); form.requestSubmit(); }
  };
  title.oninput = () => { save.disabled = !title.textContent.trim(); renderDraft(); };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const name = title.textContent.trim();
    if (!name || busy) return;
    busy = save.disabled = true;
    try {
      const before = new Set(project.nodes.map(({ id }) => id));
      const updated = await KoiApi.addNode(source.source_project_id || source.project_id || project.id, {
        parent_id: source.id, node_type: type, title: name, description: "",
        edge_type: form.elements.edge_type?.value || "direction",
        edge_label: form.elements.edge_label?.value.trim() || "",
      });
      // The POST returns the stored project. A local refresh must never resend it.
      dismiss(false);
      state.project = project;
      state.project = isCompositeVirtualId(project.id) ? await reloadProjectView() : updated;
      syncLabProject(state.project);
      const added = state.project.nodes.find(({ id, title }) => !before.has(id) && title === name);
      if (added) {
        const savedLayout = computeProjectLayout(state.project);
        const anchor = savedLayout?.positions[parent.id];
        const plannedAnchor = plan.positions.get(parent.id);
        if (anchor && plannedAnchor) {
          const offsets = organizer.offsets[project.id] ||= {};
          const originX = anchor.x - plannedAnchor.x;
          const originY = anchor.y - plannedAnchor.y - savedLayout.nodeSizes[parent.id].h / 2;
          for (const [id, position] of plan.positions) {
            const savedId = id === draft.id ? added.id : id;
            const current = savedLayout.positions[savedId];
            if (!current) continue;
            const previous = offsets[savedId] || { x: 0, y: 0 };
            offsets[savedId] = {
              x: previous.x + originX + position.x - current.x,
              y: previous.y + originY + position.y + savedLayout.nodeSizes[savedId].h / 2 - current.y,
            };
          }
        }
        if (organizer.view?.group.projectId === project.id) organizer.view.group.nodes.push(added.id);
      }
      commitCanvas("Добавлен узел", project.id, added ? [source.id, added.id] : [source.id], name);
      if (added) {
        organizer.selectionProject = project.id;
        organizer.selection = new Set([added.id]);
      }
      renderLabMindmap({ preserveCamera: true });
    } catch (error) {
      busy = save.disabled = false;
      feedback.textContent = error.message;
      feedback.hidden = false;
      setStatus(error.message, true);
    }
  };
  title.focus({ preventScroll: true });
  window.getSelection().selectAllChildren(title);
}

function leaveCanvasSubgraph() {
  const view = organizer.view;
  if (!view) return;
  organizer.view = null;
  renderLabMindmap({ preserveCamera: true });
  labCamera.restoreView(view.camera);
}

function enterCanvasSubgraph(group, placement) {
  organizer.selectedGroup = null;
  group = organizer.groups.find(({ id }) => id === group.id) || group;
  organizer.selection.clear();
  organizer.view = { group, camera: { x: labCamera.x, y: labCamera.y, scale: labCamera.scale } };
  renderLabMindmap({ preserveCamera: true });
  const current = labWorldLayoutFull.placements.find(item => item.project.id === placement.project.id);
  const members = Object.values(current?.visiblePositions || {});
  if (!members.length) return;
  const left = Math.min(...members.map(({ x }) => x)) - 220;
  const right = Math.max(...members.map(({ x }) => x)) + 220;
  const top = Math.min(...members.map(({ y }) => y)) - 150;
  const bottom = Math.max(...members.map(({ y }) => y)) + 150;
  labCamera.flyToRegion({ x: left, y: top, width: right - left, height: bottom - top });
}

function mountCanvasOrganizer(root) {
  root.insertAdjacentHTML("beforeend", `<div id="canvas-organizer-tools" class="tb" hidden>${canvasTools()}</div>`);
  const topbar = document.querySelector(".topbar-row");
  if (topbar) {
    topbar.querySelector(".topbar-start").insertAdjacentHTML("afterend", `
      <div class="header-history" hidden>
        <div class="ux-tools" role="toolbar" aria-label="История изменений">
          <button type="button" data-tree-history="undo" title="Отменить (Ctrl/⌘+Z)" aria-label="Отменить" disabled><span class="liquid-icon liquid-icon--Undo" aria-hidden="true"></span></button>
          <button type="button" data-tree-history="redo" title="Повторить (Ctrl/⌘+Shift+Z)" aria-label="Повторить" disabled><span class="liquid-icon liquid-icon--Redo" aria-hidden="true"></span></button>
          <button type="button" class="canvas-history-trigger" aria-controls="canvas-history" aria-expanded="false" title="История изменений" aria-label="История изменений"><span class="liquid-icon liquid-icon--History" aria-hidden="true"></span></button>
        </div>
      </div>`);
    topbar.querySelector('[data-tree-history="undo"]').onclick = () => replayTreeAction(false);
    topbar.querySelector('[data-tree-history="redo"]').onclick = () => replayTreeAction(true);
    updateTreeHistoryButtons();
    document.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey) ||
          event.target.isContentEditable || event.target.closest?.("input, textarea, select, [role=textbox], [role=dialog], .modal")) return;
      const z = event.code === "KeyZ" || event.key.toLowerCase() === "z";
      const y = event.code === "KeyY" || event.key.toLowerCase() === "y";
      const redo = z && event.shiftKey || y && event.ctrlKey;
      if ((!z && !redo) || !(redo ? treeRedo : treeUndo).length) return;
      event.preventDefault();
      if (!event.repeat) void replayTreeAction(redo);
    });
    topbar.querySelector(".canvas-history-trigger").onclick = () => {
      const panel = document.getElementById("canvas-history");
      if (panel?.matches(":popover-open")) panel.hidePopover();
      else openCanvasHistory();
    };
  }
  root.querySelector("[data-edit]").onclick = () => {
    const group = root.querySelector('.subgraph-select[aria-pressed="true"]');
    (group || selectedCanvasNode()?.wrap.querySelector(".map-node"))?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  };
  root.querySelector("[data-move]").onclick = () => {
    organizer.moveNodes = !organizer.moveNodes;
    updateCanvasOrganizer();
  };
  root.querySelector("[data-type]").onclick = () => {
    const selected = selectedCanvasNode();
    if (!selected || selected.node.parent_id) return;
    state.project = selected.project;
    openNodeModal(selected.node);
    document.getElementById("node-root-type")?.focus();
  };
  root.querySelector("[data-group]").onclick = () => {
    if (organizer.selection.size < 2) return;
    const nodes = [...organizer.selection];
    const group = { id: crypto.randomUUID(), title: `Сабграф ${organizer.history.filter(({ label }) => label === "Создан сабграф").length + 1}`,
      projectId: organizer.selectionProject, nodes };
    organizer.groups.push(group);
    organizer.selection.clear();
    commitCanvas("Создан сабграф", group.projectId, nodes, group.title);
    renderLabMindmap({ preserveCamera: true });
  };
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.target.closest("[contenteditable], input, select, textarea")) return;
    if (organizer.view) {
      event.preventDefault();
      leaveCanvasSubgraph();
    } else if (organizer.selection.size || organizer.selectedGroup) {
      organizer.selectedGroup = null;
      organizer.selection.clear();
      organizer.moveNodes = false;
      updateCanvasOrganizer();
    }
  });
  root.querySelector("[data-leave]").onclick = leaveCanvasSubgraph;
  root.querySelector("[data-ungroup]").onclick = () => {
    const group = organizer.view?.group;
    if (!group) return;
    organizer.groups = organizer.groups.filter(({ id }) => id !== group.id);
    commitCanvas("Сабграф разгруппирован", group.projectId, group.nodes, group.title);
    leaveCanvasSubgraph();
  };
}

function labNavigationSnapshot() {
  if (!state.lab?.grouped || !labCamera || !labWorldLayoutFull) return null;
  const grouped = state.lab.grouped;
  const projectId = state.project?.id || null;
  const groupEntries = (group) => programLayoutItems(group, state.lab.hiddenMemberIds)
    .map(({ id, title }) => {
      const archived = isTreeArchived(id);
      return { id, name: grouped.tree_names?.[id], title: state.lab.projectsById[id]?.title || title, archived, hidden: archived || isLabTreeHidden(id) };
    });
  const directoryPrograms = (grouped.groups || []).map((group) => ({ id: group.id, title: group.title || "Без программы", entries: groupEntries(group) }));
  if (grouped.ungrouped?.length) {
    directoryPrograms.push({ id: "", title: grouped.groups?.length ? "Без программы" : "Проекты", entries: groupEntries({ projects: grouped.ungrouped }) });
  }
  const programs = directoryPrograms.map((program) => ({
    ...program, entries: program.entries.filter(({ archived }) => !archived),
  }));
  const programIndex = Math.max(0, programs.findIndex((program) => program.entries.some((entry) => entry.id === projectId)));
  const source = programs[programIndex] || { title: "Проекты", entries: [] };
  const entries = source.entries;
  const treeIndex = Math.max(0, entries.findIndex((entry) => entry.id === projectId));
  const placements = labWorldLayoutFull.placements.map(({ project, region, positions, nodeSizes }) => ({
    id: project.id,
    title: region.title,
    ...region,
    nodes: Object.values(positions || {}).filter(({ node }) => isVisualNode(node)).map(({ node, x, y }) => ({
      x: x - (nodeSizes[node.id]?.w || 0) / 2,
      y: y - (nodeSizes[node.id]?.h || 0) / 2,
      width: nodeSizes[node.id]?.w || 0,
      height: nodeSizes[node.id]?.h || 0,
      type: node.node_type,
    })),
  }));
  const programId = source.id;
  const programRegion = findProgramRegion(labWorldLayoutFull, programId);
  return {
    projectId,
    projectTitle: projectId ? state.lab.projectsById[projectId]?.title || projectId : "",
    programTitle: source?.title || "Без программы",
    programRegion,
    entries,
    programs,
    directoryPrograms,
    programIndex,
    treeIndex,
    placements,
    world: labWorldLayoutFull.bbox,
    camera: labCamera,
    mode: getViewMode(),
  };
}

function ensureLabNavigation() {
  if (labNavigation) return;
  const root = document.getElementById("mindmap");
  if (!root) return;
  mountCanvasOrganizer(root);
  labNavigation = new LabNavigation(root, {
    focusProject: (id) => {
      setViewMode("researcher", { rerender: false });
      void focusLabProject(id, { animate: true, fitTree: true });
    },
    goCell: async (id) => {
      await focusLabProject(id, { preserveCamera: true });
      const region = labWorldLayoutFull.projectRegions[id];
      if (region) {
        const { content } = region;
        const x = getViewMode() === "researcher" ? content.x + content.width / 2 : region.x + region.width / 2;
        labCamera.centerAtWorld(x, content.y + content.height / 2, 380);
      }
    },
    fitWorld: () => setViewMode("chief"),
    fitProgram: () => setViewMode("teamlead"),
    treeAction: canvasTreeAction,
    canManageTrees: !isHubMode(),
    setVisibility: setTreeArchived,
    restore: async ({ id, mode, view }) => {
      setViewMode(mode, { rerender: false });
      if (id && labWorldLayoutFull.projectRegions[id]) {
        await focusLabProject(id, { preserveCamera: true });
      } else {
        renderLabMindmap({ preserveCamera: true });
      }
      labCamera.restoreView(view);
    },
    zoom: (factor) => labCamera?.zoomBy(factor),
    panTo: (x, y) => labCamera?.centerAtWorld(x, y),
  });
}

function scheduleLabNavigationRender() {
  if (!labNavigation || labNavigationFrame) return;
  labNavigationFrame = requestAnimationFrame(() => {
    labNavigationFrame = 0;
    labNavigation.render(labNavigationSnapshot());
  });
}

function layoutLaboratory(grouped, projectsById) {
  const programs = [];
  const placements = [];
  const projectRegions = {};
  const hiddenMemberIds = hiddenCompositeMemberIds(grouped);

  const groups = [...(grouped.groups || [])];
  if (grouped.ungrouped?.length) {
    groups.push({
      id: "",
      title: grouped.groups?.length ? "Без программы" : "Проекты",
      description: "",
      projects: grouped.ungrouped,
      composites: [],
    });
  }

  const rows = groups.map((group) => ({
    group,
    trees: programLayoutItems(group, hiddenMemberIds).flatMap((item) => {
      const project = projectsById[item.id];
      const layout = project && computeProjectLayout(project);
      return layout ? [{ item, project, ...layout }] : [];
    }),
  })).filter(({ trees }) => trees.length);

  // ResearchOS.html reflowGrid: expand each column and row to its largest tree,
  // round to 100 world units, then centre each tree in its shared cell.
  const cols = Array(Math.max(1, ...rows.map(({ trees }) => trees.length))).fill(1000);
  const heights = Array(Math.max(1, rows.length)).fill(960);
  rows.forEach(({ trees }, l) => trees.forEach(({ bbox }, t) => {
    cols[t] = Math.max(cols[t], Math.ceil((bbox.width + 120) / 100) * 100);
    heights[l] = Math.max(heights[l], Math.ceil((bbox.height + 120) / 100) * 100);
  }));
  const gx = (t) => cols.slice(0, t).reduce((x, width) => x + width, 0);
  const gy = (l) => heights.slice(0, l).reduce((y, height) => y + height, 0);
  rows.forEach(({ group, trees }, l) => {
    programs.push({
      id: group.id || "", title: group.title, description: group.description,
      x: 0, y: gy(l), width: gx(trees.length), height: heights[l],
    });
    trees.forEach(({ item, project, bbox, positions, visible, nodeSizes }, t) => {
      const dx = gx(t) + (cols[t] - bbox.width) / 2 - bbox.x;
      const dy = gy(l) + (heights[l] - bbox.height) / 2 - bbox.y;
      const region = {
        projectId: item.id, programId: group.id || "", title: item.title,
        row: l, column: t,
        x: gx(t) + 4, y: gy(l) + 4, width: cols[t] - 8, height: heights[l] - 8,
        content: { ...bbox, x: bbox.x + dx, y: bbox.y + dy },
      };
      projectRegions[item.id] = region;
      placements.push({
        project, positions: shiftPositions(positions, dx, dy), nodeSizes, region,
        visiblePositions: shiftPositions(visible.positions, dx, dy),
        canvasGroups: visible.groups.map(group => ({ ...group, x: group.x + dx, y: group.y + dy })),
      });
    });
  });
  const width = gx(cols.length);
  const height = gy(heights.length);
  return {
    programs,
    placements,
    projectRegions,
    methodRegions: computeMethodRegions(placements),
    bbox: { x: 0, y: 0, width, height },
  };
}

function syncLabProject(project) {
  if (!state.lab?.projectsById || !project?.id) return;
  state.lab.projectsById[project.id] = project;
  syncRunningSeedProvider();
  rebuildLabWorldLayoutFull();
}

const projectAttention = new ProjectAttention();
let attentionUpdateFrame = 0;

function attentionProximity() {
  const viewport = document.getElementById("mindmap-viewport");
  if (!viewport) return {};
  // ponytail: scan mounted nodes; cache geometry if large maps need it.
  const nodes = [...viewport.querySelectorAll(".node-wrap[data-project-id] .map-node:not(.add-node)")]
    .map(el => ({ id: el.closest("[data-project-id]").dataset.projectId,
      rect: el.closest(".node-wrap").getBoundingClientRect() }));
  return projectProximity(nodes, viewport.getBoundingClientRect());
}

function activateAttentionProject(id) {
  const project = state.lab?.projectsById?.[id];
  if (!project) return;
  const changed = state.project?.id !== id;
  state.project = project;
  if (changed) {
    state.activeNodeId = null;
    state.kanbanNodeId = null;
    state.questionsNodeId = null;
  }
  if (!isCompositeVirtualId(id)) state.literatureBranchId = id;
  else if (!(project.members || []).some(m => m.project_id === state.literatureBranchId)) {
    state.literatureBranchId = null;
  }
  setActiveProjectInList(id);
  updatePaperReviewLink();
  updateAgentChatScope();
  scheduleLabNavigationRender();
}

function recordProjectAttention(id) {
  if (!state.lab?.projectsById?.[id]) return;
  projectAttention.interact(id, attentionProximity(), performance.now());
  activateAttentionProject(id);
}

function isTreeWorkspaceActive() {
  const current = document.querySelector(".workspace-dock__item[aria-current='page']");
  return !current || current.getAttribute("href") === "#mindmap-viewport";
}

function updateProjectAttention() {
  if (document.hidden || !state.lab || !isTreeWorkspaceActive() || document.body.classList.contains("modal-open") ||
      labCamera?.viewport.classList.contains("is-panning") || labCamera?._anim) {
    projectAttention.reset();
    return;
  }
  // A fitted row or overview can put a neighbour closer to the centre.
  const region = labWorldLayoutFull?.projectRegions[state.project?.id];
  if (region && getViewMode() !== "researcher") {
    const view = labCamera.viewportWorldRect();
    if (region.x >= view.x && region.y >= view.y &&
        region.x + region.width <= view.x + view.width &&
        region.y + region.height <= view.y + view.height) {
      projectAttention.reset();
      return;
    }
  }
  const id = projectAttention.choose(state.project?.id, attentionProximity(), performance.now());
  if (id && id !== state.project?.id) activateAttentionProject(id);
}

// ResearchOS.html: project-level panning resists crossing row boundaries.
function labPanContext() {
  const nav = labNavigationSnapshot();
  const layout = labWorldLayoutFull;
  if (!nav || !layout) return null;
  const rows = nav.programs.filter((program) => program.entries.some(({ id }) => layout.projectRegions[id]));
  const view = labCamera.viewportWorldRect();
  const centerY = view.y + view.height / 2;
  const selected = rows.find((program) => program.entries.some(({ id }) => id === nav.projectId));
  const centered = layout.programs.find((program) => centerY >= program.y && centerY < program.y + program.height);
  const row = getViewMode() === "chief" && centered ? centered :
    layout.programs.find(({ id }) => id === selected?.id);
  if (!row) return null;
  // UX autoMode treats a zoomed-in overview as a program view for panning.
  if (getViewMode() === "chief" && (view.width > row.width * 3.2 || view.height > row.height * 2.8)) return null;
  const current = rows.findIndex(({ id }) => id === row.id);
  if (current < 0) return null;
  const height = view.height;
  const pull = Math.max(1, height * .20);
  let min = row.y + (current > 0 ? height / 2 - pull : 0);
  let max = row.y + row.height + (current < rows.length - 1 ? pull - height / 2 : 0);
  if (min > max) min = max = row.y + row.height / 2;
  return { rows, current, min, max, pull, limit: Math.max(1, height * .05) };
}

function finishLabPan({ context, rawY, startY, pointerType, velocityY, lastMotion }) {
  if (!context || Math.abs(rawY - startY) < .01) return;
  const { rows, current, min, max, pull } = context;
  const direction = rawY < min && rawY < startY ? -1 : rawY > max && rawY > startY ? 1 : 0;
  const excess = direction < 0 ? min - rawY : rawY - max;
  const intentional = Math.min(excess, Math.abs(rawY - startY));
  const fastTouch = pointerType === "touch" && performance.now() - lastMotion < 120 &&
    direction * velocityY > .65 && intentional >= pull * .35;
  const rect = labCamera.viewportWorldRect();
  const x = rect.x + rect.width / 2;
  const next = rows[current + direction];
  if (direction && next && (intentional >= pull * 2.4 || fastTouch)) {
    const regions = labWorldLayoutFull.projectRegions;
    const source = rows[current].entries.filter(({ id }) => regions[id]);
    const column = source.findIndex(({ id }) => {
      const region = regions[id];
      return x <= region.x + region.width;
    });
    const targets = next.entries.filter(({ id }) => regions[id]);
    const { id } = targets[column >= 0 ? column : source.length - 1] || targets.at(-1);
    const target = regions[id];
    void focusLabProject(id, { preserveCamera: true }).then(() => {
      const { content } = target;
      labCamera.centerAtWorld(target.x + target.width / 2, content.y + content.height / 2, 380);
    });
  } else {
    const y = Math.min(max, Math.max(min, rawY));
    labCamera.centerAtWorld(x, y, 240);
  }
}

function updateLabZoomMode() {
  if (!isTreeWorkspaceActive() || organizer.view || !labWorldLayoutFull?.placements.length) return;
  const view = labCamera.viewportWorldRect();
  const contains = b => b.left >= view.x && b.right <= view.x + view.width &&
    b.top >= view.y && b.bottom <= view.y + view.height;
  const intersects = b => b.right > view.x && b.left < view.x + view.width &&
    b.bottom > view.y && b.top < view.y + view.height;
  const groups = labWorldLayoutFull.placements.map(({ project, visiblePositions, nodeSizes, canvasGroups, region }) => {
    const boxes = [];
    for (const { node, x, y } of Object.values(visiblePositions)) {
      if (!isVisualNode(node)) continue;
      const { w, h } = nodeSizes[node.id];
      boxes.push({ left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 });
    }
    for (const { x, y } of canvasGroups) {
      boxes.push({ left: x - 150, right: x + 150, top: y - 60, bottom: y + 60 });
    }
    return { id: project.id, boxes, region };
  });
  const visible = groups.filter(group => group.boxes.some(contains));
  const active = groups.find(group => group.id === state.project?.id);
  let tree = visible.length === 1 && visible[0].boxes.every(contains) ? visible[0] : null;
  if (!tree && getViewMode() === "researcher" && active?.boxes.some(intersects) &&
      visible.every(group => group === active)) tree = active;
  const cx = view.x + view.width / 2, cy = view.y + view.height / 2;
  const cell = tree || groups.find(({ region: r }) => cx >= r.x && cx <= r.x + r.width &&
    cy >= r.y && cy <= r.y + r.height) || active || groups[0];
  const row = labWorldLayoutFull.programs[cell.region.row];
  const mode = tree ? "researcher" : view.width <= row.width * 3.2 &&
    view.height <= row.height * 2.8 ? "teamlead" : "chief";
  const changed = mode !== getViewMode();
  if (changed) setViewMode(mode, { rerender: false });
  if (cell.id !== state.project?.id && mode !== "chief") {
    void focusLabProject(cell.id, { preserveCamera: true });
  } else if (changed) {
    renderLabMindmap({ preserveCamera: true });
  }
}

function ensureLabCamera() {
  if (labCamera) return;
  const viewport = document.getElementById("mindmap-viewport");
  const canvas = document.getElementById("mindmap-canvas");
  if (!viewport || !canvas) return;

  labCamera = new MindmapCamera(viewport, canvas, {
    onZoom: updateLabZoomMode,
    panContext: labPanContext,
    onPanEnd: finishLabPan,
    onChange: () => {
      if (nodeWorkersAnchor) positionNodeWorkersPanel(nodeWorkersAnchor);
      document.querySelectorAll(".node-action-menu:popover-open").forEach(menu => menu.hidePopover());
      if (!attentionUpdateFrame) {
        attentionUpdateFrame = requestAnimationFrame(() => {
          attentionUpdateFrame = 0;
          updateProjectAttention();
        });
      }
      syncLabActivityOverlay();
      scheduleLabNavigationRender();
    },
  });
  ensureLabNavigation();
  // Capture before node/card handlers, including those stopping propagation.
  for (const type of ["click", "contextmenu"]) {
    viewport.addEventListener(type, event => {
      if (document.body.classList.contains("modal-open")) return;
      const owner = event.target.closest?.("[data-project-id]");
      if (owner && !owner.classList.contains("lab-project-frame") &&
          !viewport.classList.contains("is-panning")) {
        recordProjectAttention(owner.dataset.projectId);
      }
    }, true);
  }
  setInterval(updateProjectAttention, 500);
  bindMethodActivityZoomPreview(viewport, () => labCamera);
  syncLabActivityOverlay();


}

async function loadLab() {
  await restoreArchivedTrees();
  const grouped = await KoiApi.listProjectsGrouped();
  const hiddenMemberIds = hiddenCompositeMemberIds(grouped);
  const ids = new Set();
  for (const g of grouped.groups || []) {
    for (const p of g.projects || []) ids.add(p.id);
  }
  for (const p of grouped.ungrouped || []) ids.add(p.id);

  const compositeSlugs = new Set();
  for (const g of grouped.groups || []) {
    for (const c of g.composites || []) compositeSlugs.add(c.id);
  }

  const [projects, composites] = await Promise.all([
    Promise.all([...ids].map((id) => KoiApi.getProject(id))),
    Promise.all([...compositeSlugs].map((id) => KoiApi.getComposite(id))),
  ]);

  const projectsById = Object.fromEntries(projects.map((p) => [p.id, p]));
  for (const composite of composites) {
    projectsById[composite.id] = composite;
  }

  state.lab = {
    grouped,
    projectsById,
    hiddenMemberIds,
    hiddenTreeIds: loadHiddenLabTrees(),
  };
  runningAuthorsByProject.clear();
  syncRunningSeedProvider();
  rebuildLabWorldLayoutFull();
  ensureLabCamera();
  void preloadAllRunningAuthors();
}

function wireMapNodeTitle(el, node, open, activate = () => {}, selectOnClick = false, saveTitle = next => patchNodeFields(node.id, { title: next })) {
  const title = el.querySelector(".node-title");
  wireInlineTitle(el, title, node, open, activate, selectOnClick, saveTitle, "Имя узла");
}

function wireInlineTitle(el, title, node, open, activate, selectOnClick, saveTitle, label, allowEmpty = false) {
  bindCanvasTitle(el, title, node, open, activate, selectOnClick, saveTitle, label, allowEmpty,
    () => agentEditingTree(el.closest("[data-project-id]")?.dataset.projectId || state.project?.id));
}

function wireTreeName(title, getId, open) {
  if (title.textContent.trim()) title.title = "Дважды щёлкните, чтобы изменить имя дерева";
  const model = { get title() { return state.lab?.grouped.tree_names?.[getId()] || ""; } };
  wireInlineTitle(title, title, model, open, () => {}, false, async next => {
    const id = getId();
    if (!id || !state.lab) return;
    try {
      const { name } = await KoiApi.renameTree(id, next);
      const grouped = state.lab.grouped;
      (grouped.tree_names ??= {})[id] = name;
      populateTreeContext(grouped, state.project?.id);
      renderLabMindmap({ preserveCamera: true });
      scheduleLabNavigationRender();
    } catch (error) {
      setStatus(error.message, true);
    }
  }, "Имя дерева", true);
}

function bindCanvasDrag(el, getElements, save, preview) {
  el.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary || event.target.isContentEditable) return;
    const selected = getElements();
    if (!selected.length) return;
    const start = { x: event.clientX, y: event.clientY };
    const scale = labCamera.scale;
    let dx = 0, dy = 0;
    el.setPointerCapture(event.pointerId);
    let raf = 0;
    const move = (e) => {
      if (e.pointerId !== event.pointerId) return;
      dx = (e.clientX - start.x) / scale;
      dy = (e.clientY - start.y) / scale;
      selected.forEach((element) => { element.style.translate = `${dx}px ${dy}px`; });
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; preview(selected, dx, dy); });
    };
    const end = (e) => {
      if (e.pointerId !== event.pointerId) return;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      cancelAnimationFrame(raf);
      if (e.type === "pointerup") {
        dx = (e.clientX - start.x) / scale;
        dy = (e.clientY - start.y) / scale;
      }
      if (e.type === "pointerup" && Math.hypot(dx, dy) * scale > 4) {
        save(selected, dx, dy);
        renderLabMindmap({ preserveCamera: true });
      } else {
        selected.forEach(element => { element.style.translate = ""; });
        preview(selected, 0, 0);
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  });
}

function mountMapNode(pos, layer, project, node, nodeSizes, preview) {
  const savedSizes = state.nodeSizes;
  state.nodeSizes = nodeSizes;
  const size = nodeSizes[node.id] || computeNodeSize(node);
  const hasKanban = node.node_type === "method" && !!getBoardForNode(project, node);
  const el = document.createElement("button");
  el.type = "button";
  const verdictBadge = (node.source_node?.node_type || node.node_type) === "cause" ? VERDICT_BADGES[node.verdict] : null;
  el.className = `map-node ${node.node_type}${hasKanban ? " has-kanban clickable" : ""}${verdictBadge ? ` verdict-${node.verdict}` : ""}`;
  el.innerHTML = `
    <span class="node-label">${TYPE_LABELS[node.node_type]}</span>
    <span class="node-title">${escapeHtml(displayTitle(node))}</span>
    ${verdictBadge ? `<span class="node-verdict node-verdict--${node.verdict}" title="${verdictBadge.label}">${verdictBadge.mark}</span>` : ""}`;

  const activateProject = () => {
    if (state.project?.id !== project.id) {
      state.project = project;
      setActiveProjectInList(project.id);
    }
  };

  wireMapNodeTitle(el, node, () => {
    activateProject();
    selectCanvasNode(project, node);
  }, activateProject, true);

  const wrap = document.createElement("div");
  wrap.className = "node-wrap" + (hasKanban ? " has-kanban-wrap" : "");
  wrap.classList.add("lab-canvas-node");
  wrap.style.setProperty("--node-card-height", `${size.h}px`);
  wrap.dataset.nodeId = node.id;
  wrap.dataset.projectId = project.id;
  wrap.style.left = `${pos.x}px`;
  if (hasKanban) {
    wrap.style.top = `${pos.y - size.h / 2}px`;
    wrap.style.transform = "translateX(-50%)";
  } else {
    wrap.style.top = `${pos.y}px`;
    wrap.style.transform = "translate(-50%, -50%)";
  }
  el.style.width = `${size.w}px`;
  el.style.height = `${size.h}px`;
  el.style.borderRadius = size.round;
  if (node.reviewDraft) {
    wrap.classList.add("review-draft");
    el.disabled = true;
    const badge = document.createElement("strong");
    badge.textContent = "Черновик";
    el.querySelector(".node-label").append(" · ", badge);
    wrap.append(el);
    if (node.card_title) {
      const card = document.createElement("div");
      card.className = "review-card-title";
      card.textContent = (document.documentElement.lang === "en" ? "Card · " : "Карточка · ") + node.card_title;
      wrap.append(card);
    }
    layer.append(wrap);
    state.nodeSizes = savedSizes;
    return wrap;
  }
  el.addEventListener("click", (event) => {
    if (!event.shiftKey || isHubMode()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    selectCanvasNode(project, node, true);
  }, true);
  bindCanvasDrag(el, () => organizer.moveNodes && wrap.classList.contains("is-node-moving")
    ? [...document.querySelectorAll(".node-wrap.is-node-moving")] : [], (selected, dx, dy) => {
    const offsets = organizer.offsets[project.id] ||= {};
    for (const element of selected) {
      const id = element.dataset.nodeId;
      const old = offsets[id] || { x: 0, y: 0 };
      offsets[id] = { x: old.x + dx, y: old.y + dy };
    }
    commitCanvas("Перемещены узлы", project.id, [...organizer.selection]);
  }, preview);
  if (!isHubMode() && !agentEditingTree(project.id) && allowedChildTypes(node.source_node?.node_type || node.node_type).length) {
    const plus = document.createElement("button");
    plus.type = "button";
    plus.className = "plus canvas-node-plus";
    plus.hidden = true;
    plus.setAttribute("aria-label", "Добавить узел");
    plus.innerHTML = '<span class="liquid-icon liquid-icon--Plus" aria-hidden="true"></span>';
    plus.onclick = () => openInlineChild(project, node, wrap);
    wrap.append(plus);
    mountChildOutlet(wrap, document.getElementById("mindmap-viewport"), document.getElementById("edges"),
      "lab-edge-topic", drop => {
        selectCanvasNode(project, node);
        return openInlineChild(project, node, wrap, drop);
      });
  }
  wrap.appendChild(el);
  layer.appendChild(wrap);

  mountNodeActions(wrap, project, node, activateProject, size.w, { hasKanban });
  if (hasKanban) {
    appendKanbanBelow(wrap, node, project);
  }
  wireNodeWorkersHover(wrap, project, node);
  state.nodeSizes = savedSizes;
  return wrap;
}

function renderLabEdges(svg, placements, worldW, worldH, previousGroup = null) {
  if (!previousGroup) {
    svg.removeAttribute("aria-hidden");
    svg.setAttribute("aria-label", "Связи дерева");
    svg.setAttribute("width", String(worldW));
    svg.setAttribute("height", String(worldH));
    svg.setAttribute("viewBox", `0 0 ${worldW} ${worldH}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.style.width = `${worldW}px`;
    svg.style.height = `${worldH}px`;
    svg.innerHTML = treeEdgeDefs("lab-edge");
  }
  const drawEdge = (group, from, to, fs, ts, node, project) => {
    if (!from || !to) return;
    appendTreeEdge(group, {x: from.x, y: from.y + fs.h / 2 + kanbanBelowExtra(from.node)},
      {x: to.x, y: to.y - ts.h / 2}, node, "lab-edge", (n, label) => {
        state.project = project;
        setActiveProjectInList(project.id);
        openEdgeEditor(n, label);
      });
  };

  for (const placement of placements) {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.classList.add("lab-tree-edges");
    group.dataset.projectId = placement.project.id;
    group.style.transformOrigin = `${placement.region.x + placement.region.width / 2}px ${placement.region.y + placement.region.height / 2}px`;
    if (previousGroup) previousGroup.replaceWith(group);
    else svg.appendChild(group);
    const savedProject = state.project;
    const savedSizes = state.nodeSizes;
    state.project = placement.project;
    state.nodeSizes = placement.nodeSizes || {};
    try {
      const { positions, allPositions, canvasGroups } = placement;
      const representatives = new Map();
      for (const subgraph of canvasGroups || []) {
        for (const id of subgraph.nodes) representatives.set(id, subgraph);
      }
      const links = new Set();
      for (const { node } of Object.values(canvasGroups?.length ? allPositions : positions)) {
        if (!node.parent_id || !isVisualNode(node)) continue;
        const from = positions[node.parent_id];
        const to = positions[node.id];
        if (from && to && isVisualNode(from.node)) {
          drawEdge(group, from, to, nodeSize(from.node), nodeSize(node), node, placement.project);
          continue;
        }
        const start = from || representatives.get(node.parent_id);
        const end = to || representatives.get(node.id);
        if (!start || !end || start === end) continue;
        const key = JSON.stringify([start.node?.id ?? start.id, end.node?.id ?? end.id]);
        if (links.has(key)) continue;
        links.add(key);
        appendTreeEdge(group,
          { x: start.x, y: start.y + (start.node ? nodeSize(start.node).h / 2 : 45) },
          { x: end.x, y: end.y - (end.node ? nodeSize(end.node).h / 2 : 45) },
          { node_type: end.node?.node_type || "topic" }, "lab-edge");
      }
    } finally {
      state.project = savedProject;
      state.nodeSizes = savedSizes;
    }
  }
}

function renderLabMindmap(options = {}) {
  cancelArmedTreeMove?.();
  if (!state.lab?.projectsById) return;
  const wrap = document.getElementById("mindmap");
  const layer = document.getElementById("nodes-layer");
  const svg = document.getElementById("edges");
  const canvas = document.getElementById("mindmap-canvas");
  if (!wrap || !layer || !svg || !canvas) return;

  rebuildLabWorldLayoutFull();
  const fullLayout = labWorldLayoutFull;
  if (!fullLayout) return;

  labWorldLayout = fullLayout;
  let visiblePlacements = fullLayout.placements;
  if (organizer.view) {
    const { group } = organizer.view;
    visiblePlacements = fullLayout.placements.filter(({ project }) => project.id === group.projectId);
    if (!visiblePlacements.length) {
      organizer.view = null;
      visiblePlacements = fullLayout.placements;
    }
  }
  visiblePlacements = visiblePlacements.map(placement => ({
    ...placement, positions: placement.visiblePositions, allPositions: placement.positions,
  }));
  const { width: worldW, height: worldH } = fullLayout.bbox;

  canvas.style.width = `${worldW}px`;
  canvas.style.height = `${worldH}px`;
  layer.style.width = `${worldW}px`;
  layer.style.minHeight = `${worldH}px`;
  layer.innerHTML = "";
  svg.innerHTML = "";

  for (const placement of visiblePlacements) {
    const region = placement.region;
    const frame = document.createElement("button");
    frame.type = "button";
    frame.className = "lab-project-frame";
    frame.innerHTML = '<svg class="lab-project-outline" aria-hidden="true"><rect width="100%" height="100%" rx="28" vector-effect="non-scaling-stroke"/></svg>';
    frame.dataset.projectId = placement.project.id;
    frame.dataset.programId = region.programId;
    frame.style.left = `${region.x}px`;
    frame.style.top = `${region.y}px`;
    frame.style.width = `${region.width}px`;
    frame.style.height = `${region.height}px`;
    frame.title = region.title;
    const row = fullLayout.programs[region.row];
    const name = document.createElement("span");
    name.className = "lab-project-frame__label";
    const treeName = state.lab.grouped.tree_names?.[placement.project.id];
    name.textContent = `${row.title} · ${treeName || treeNumberLabel(region.column + 1)}`;
    if (!isHubMode() && !agentEditingTree(placement.project.id)) wireTreeName(name, () => placement.project.id, () => frame.click());
    frame.append(name);
    frame.setAttribute("aria-label", `Проект: ${region.title}`);
    frame.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!labCamera) return;
      recordProjectAttention(placement.project.id);
      fitLabTree(region, true);
    });
    layer.appendChild(frame);
    if (!isHubMode() && !agentEditingTree(placement.project.id)) {
      const actions = document.createElement("div");
      actions.className = "canvas-tree-actions";
      actions.style.left = `${region.x + region.width - 136}px`;
      actions.style.top = `${region.y + 16}px`;
      const tool = document.createElement("button");
      tool.type = "button";
      tool.className = "canvas-tree-move";
      tool.title = "Переместить дерево";
      tool.setAttribute("aria-label", `Переместить дерево: ${region.title}`);
      tool.innerHTML = '<span class="liquid-icon liquid-icon--Move" aria-hidden="true"></span>';
      tool.setAttribute("aria-pressed", "false");
      tool.onclick = () => armCanvasTreeMove(frame, tool, row.id);
      const hide = document.createElement("button");
      hide.type = "button";
      hide.title = "Скрыть дерево (в архив)";
      hide.setAttribute("aria-label", `${hide.title}: ${region.title}`);
      hide.innerHTML = '<span class="liquid-icon liquid-icon--Hide" aria-hidden="true"></span>';
      hide.onclick = () => void setTreeArchived(placement.project.id, true);
      actions.dataset.gitProject = placement.project.id;
      actions.append(tool, hide);
      updateTreeGitAlert(actions);
      layer.append(actions);
    }

    const preview = (elements, dx, dy) => {
      const ids = new Set(elements.map(el => el.dataset.groupId || el.dataset.nodeId));
      const shifted = (id, pos) => ids.has(id) ? { ...pos, x: pos.x + dx, y: pos.y + dy } : pos;
      const positions = Object.fromEntries(Object.entries(placement.positions).map(([id, pos]) => [id, shifted(id, pos)]));
      const canvasGroups = placement.canvasGroups.map(group => shifted(group.id, group));
      const lines = svg.querySelector(`.lab-tree-edges[data-project-id="${CSS.escape(placement.project.id)}"]`);
      if (lines) renderLabEdges(svg, [{ ...placement, positions, canvasGroups }], worldW, worldH, lines);
    };
    const { positions, project, nodeSizes } = placement;
    const nodeGroup = document.createElement("div");
    nodeGroup.className = "lab-project-nodes";
    nodeGroup.dataset.projectId = project.id;
    nodeGroup.style.width = `${worldW}px`;
    nodeGroup.style.height = `${worldH}px`;
    nodeGroup.style.transformOrigin = `${region.x + region.width / 2}px ${region.y + region.height / 2}px`;
    layer.appendChild(nodeGroup);
    for (const group of placement.canvasGroups) {
      const model = organizer.groups.find(item => item.id === group.id);
      const entry = document.createElement("div");
      entry.className = "canvas-subgraph node sub";
      entry.dataset.groupId = group.id;
      entry.innerHTML = '<button type="button" class="subgraph-select"><b></b><span class="card"><span class="node-title"></span></span></button><button type="button" class="subgraph-enter" title="Войти в сабграф" aria-label="Войти в сабграф"><span class="liquid-icon liquid-icon--EnterSubgraph" aria-hidden="true"></span></button>';
      const kanban = document.createElement("button");
      kanban.type = "button";
      kanban.className = "subgraph-kanban";
      kanban.title = "Открыть канбан группы";
      kanban.setAttribute("aria-label", kanban.title);
      kanban.innerHTML = graphKanbanIcon;
      kanban.onclick = event => {
        event.stopPropagation();
        state.project = project;
        setActiveProjectInList(project.id);
        openKanbanModal(model, groupKanbanBoard(project, model));
      };
      entry.append(kanban);
      entry.querySelector("b").textContent = `Сабграф · узлов: ${group.count}`;
      entry.querySelector(".node-title").textContent = model.title;
      entry.style.left = `${group.x}px`;
      entry.style.top = `${group.y}px`;
      const select = entry.querySelector(".subgraph-select");
      wireMapNodeTitle(select, model, () => {
        organizer.selection.clear();
        organizer.moveNodes = false;
        organizer.selectedGroup = model.id;
        updateCanvasOrganizer();
      }, undefined, true, next => {
        model.title = next;
        commitCanvas("Переименован сабграф", model.projectId, model.nodes, next);
      });
      if (!isHubMode()) bindCanvasDrag(select, () => [entry], (_, dx, dy) => {
        model.offset = { x: (model.offset?.x || 0) + dx, y: (model.offset?.y || 0) + dy };
        organizer.selection.clear();
        organizer.selectedGroup = model.id;
        commitCanvas("Перемещён сабграф", model.projectId, model.nodes, model.title);
      }, preview);
      entry.querySelector(".subgraph-enter").onclick = event => {
        event.stopPropagation();
        enterCanvasSubgraph(model, fullLayout.placements.find(p => p.project.id === project.id));
      };
      nodeGroup.append(entry);
    }
    Object.values(positions).forEach(({ node: n }) => {
      if (!isVisualNode(n)) return;
      const pos = positions[n.id];
      if (!pos) return;
      mountMapNode(pos, nodeGroup, project, n, nodeSizes, preview);
    });

  }

  renderLabEdges(svg, visiblePlacements, worldW, worldH);
  setActiveProjectInList(state.project?.id);

  ensureLabCamera();
  if (labCamera) {
    labCamera.setWorldBounds(fullLayout.bbox);
    labCamera.setProjectRegions(fullLayout.projectRegions);
    labCamera.setNodeRegions(fullLayout.methodRegions);
    applyViewCamera(fullLayout, options);
    syncLabActivityOverlay();
    requestAnimationFrame(() => {
      syncLabActivityOverlay();
    });
    void preloadAllRunningAuthors();
  }
  updateViewChrome();
  updateCanvasOrganizer();
  scheduleLabNavigationRender();
}

function fitCameraToProgram(layout, projectId, { animate = false } = {}) {
  const programId = findProgramIdForProject(state.lab?.grouped, projectId);
  const programRegion = findProgramRegion(layout, programId ?? "");
  if (programRegion) {
    const size = labCamera.viewportSize();
    const scale = Math.min(size.width / programRegion.width, size.height / programRegion.height) * .8;
    labCamera.focusAt(programRegion.x + programRegion.width / 2, programRegion.y + programRegion.height / 2, scale, animate ? 380 : 0);
  } else {
    labCamera.fitWorld();
  }
}

// The UX fit modes use cell dimensions to set zoom and content to set the focus point.
function fitLabTree(region, animate) {
  const view = labCamera.viewportSize();
  const { content } = region;
  const scale = Math.min(
    view.width / (region.width + 8) * 1.05,
    view.height / (region.height + 8) * .98,
    view.width / Math.max(1, content.width + 80),
    view.height / Math.max(1, content.height + 112)
  );
  labCamera.focusAt(content.x + content.width / 2, content.y + content.height / 2, scale, animate ? 380 : 0);
}

function fitLabOverview({ bbox }) {
  const size = labCamera.viewportSize();
  const scale = Math.min(size.width / bbox.width, size.height / bbox.height) * .85;
  labCamera.focusAt(bbox.width / 2, bbox.height / 2, scale);
}

function applyViewCamera(layout, options = {}) {
  if (!labCamera) return;
  if (options.preserveCamera) return;
  const mode = getViewMode();
  const projectId = options.flyToProjectId || state.project?.id;

  if (projectId && isTreeArchived(projectId) && !layout.projectRegions[projectId]) {
    fitLabOverview(layout);
    return;
  }

  if (options.fitLab) {
    fitLabOverview(layout);
    return;
  }
  if (options.fitProgram) {
    fitCameraToProgram(layout, projectId, { animate: options.flyAnimate });
    return;
  }
  if (options.flyToProjectId && layout.projectRegions[options.flyToProjectId]) {
    const region = layout.projectRegions[options.flyToProjectId];
    fitLabTree(region, options.flyAnimate);
    return;
  }
  if (mode === "researcher" && projectId && layout.projectRegions[projectId]) {
    fitLabTree(layout.projectRegions[projectId], true);
    return;
  }
  if (mode === "teamlead") {
    fitCameraToProgram(layout, projectId);
    return;
  }
  if (mode === "chief") {
    fitLabOverview(layout);
  }
}

function updateCanvasHint() {
  const el = document.getElementById("canvas-hint");
  if (!el) return;
  const mode = VIEW_MODES[getViewMode()] || VIEW_MODES.chief;
  el.textContent = `${mode.label}: ${mode.hint}`;
}

function updateViewChrome() {
  updateCanvasHint();
  const mode = getViewMode();
  document.body.dataset.viewMode = mode;
  const current = {chief: "home", teamlead: "program", researcher: "tree"}[mode];
  for (const crumb of document.querySelectorAll("#tree-context [data-path-level]")) {
    if (!crumb.disabled && crumb.dataset.pathLevel === current) crumb.setAttribute("aria-current", "location");
    else crumb.removeAttribute("aria-current");
  }
  const modeSelect = document.getElementById("view-mode-select");
  if (modeSelect) modeSelect.value = mode;
  document.querySelectorAll("[data-view-mode]").forEach((btn) => {
    const active = btn.getAttribute("data-view-mode") === mode;
    btn.setAttribute("aria-checked", active ? "true" : "false");
    btn.classList.toggle("is-active", active);
  });
}

function setViewMode(mode, { rerender = true } = {}) {
  if (!VIEW_MODES[mode]) mode = "chief";
  state.view.mode = mode;
  localStorage.setItem(VIEW_MODE_KEY, mode);
  updateViewChrome();

  if (!rerender || !state.lab) return;
  renderLabMindmap({
    fitLab: mode === "chief",
    fitProgram: mode === "teamlead",
    flyToProjectId: mode === "researcher" ? state.project?.id : null,
  });
}

function loadViewPreferences() {
  const stored = localStorage.getItem(VIEW_MODE_KEY);
  if (stored && VIEW_MODES[stored]) {
    state.view.mode = stored;
  }
}

function initViewControls() {
  loadViewPreferences();
  const group = document.getElementById("view-mode-group");
  group?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view-mode]");
    if (!btn || !group.contains(btn)) return;
    setViewMode(btn.getAttribute("data-view-mode"));
  });
  group?.addEventListener("keydown", (e) => {
    const modes = Object.keys(VIEW_MODES);
    const current = modes.indexOf(getViewMode());
    if (current < 0) return;
    let next = current;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (current + 1) % modes.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (current - 1 + modes.length) % modes.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = modes.length - 1;
    else return;
    e.preventDefault();
    setViewMode(modes[next]);
    group.querySelector(`[data-view-mode="${modes[next]}"]`)?.focus();
  });
  document.getElementById("view-mode-select")?.addEventListener("change", (e) => {
    setViewMode(e.target.value);
  });
  updateViewChrome();
}

async function focusLabProject(projectId, { animate = false, reload = false, fitTree = false, preserveCamera = false } = {}) {
  if (!state.lab?.projectsById) return;
  if (organizer.view?.group.projectId !== projectId) organizer.view = null;
  if (ensureLabTreeVisible(projectId)) {
    void loadProjectList(projectId);
  }
  if (reload || !state.lab.projectsById[projectId]) {
    if (isCompositeVirtualId(projectId)) {
      const compositeId = projectId.slice("composite:".length);
      state.lab.projectsById[projectId] = await KoiApi.getComposite(compositeId);
    } else {
      state.lab.projectsById[projectId] = await KoiApi.getProject(projectId);
    }
  }
  recordProjectAttention(projectId);
  state.project = state.lab.projectsById[projectId];
  if (isCompositeVirtualId(projectId)) {
    const members = new Set(
      (state.project?.members || []).map((m) => m.project_id).filter(Boolean)
    );
    if (!state.literatureBranchId || !members.has(state.literatureBranchId)) {
      // Keep one tree; branch is an optional navigation target.
      setLiteratureBranchId(null, { refreshList: false });
    } else {
      updatePaperReviewLink();
    }
  } else {
    setLiteratureBranchId(projectId, { refreshList: false });
  }
  setActiveProjectInList(projectId);
  updatePaperReviewLink();
  if (researchChatNavigation?.quick && !mainConversations?.contextScope) {
    const nav = researchChatNavigation;
    nav.followActive = true;
    nav.keepAllPrograms = false;
    nav.quickTreeId = projectId;
    nav.groupId = nav.groups().find(group => group.trees.some(tree => tree.id === projectId))?.id;
    renderUnifiedNavigation();
  }
  updateAgentChatScope();
  void refreshAgentChat();
  const mode = getViewMode();
  if (mode === "teamlead" && !fitTree) {
    renderLabMindmap({ fitProgram: true, flyAnimate: animate, preserveCamera });
  } else {
    renderLabMindmap({
      flyToProjectId: projectId,
      flyAnimate: animate,
      preserveCamera,
    });
  }
}

let _mindmapRetryTimer;
let _mindmapRenderRaf = 0;

function scheduleMindmapRender() {
  if (_mindmapRenderRaf) return;
  _mindmapRenderRaf = requestAnimationFrame(() => {
    _mindmapRenderRaf = 0;
    renderMindmap();
  });
}

function initMindmapResizeObserver() {
  const viewport = document.getElementById("mindmap-viewport");
  const wrap = document.getElementById("mindmap");
  const target = viewport || wrap;
  if (!target) return;

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      if (labCamera && labWorldLayout) {
        const camLayout = labCameraLayout() || labWorldLayout;
        labCamera.setWorldBounds(camLayout.bbox);
        labCamera.setProjectRegions(camLayout.projectRegions);
        labCamera.setNodeRegions(camLayout.methodRegions || {});
        syncLabActivityOverlay();
      } else {
        scheduleMindmapRender();
      }
    }).observe(target);
  }

  document.getElementById("projects-sidebar")?.addEventListener("transitionend", (e) => {
    if (e.propertyName === "width") scheduleMindmapRender();
  });
}

function renderMindmap(options = {}) {
  if (state.project) syncLabProject(state.project);
  if (state.lab?.projectsById) {
    renderLabMindmap(options);
    return;
  }
  if (!state.project) return;
  const wrap = document.getElementById("mindmap");
  const layer = document.getElementById("nodes-layer");
  const svg = document.getElementById("edges");
  if (!wrap || !layer || !svg) return;

  const rect = wrap.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) {
    clearTimeout(_mindmapRetryTimer);
    _mindmapRetryTimer = setTimeout(renderMindmap, 80);
    return;
  }

  const trees = buildTree(projectTreeNodes(state.project.nodes));
  const root = trees[0];
  if (!root) {
    setStatus("В проекте нет корневого узла (problem)", true);
    return;
  }

  buildSizeCache();
  const yByDepth = buildDepthY(root);
  const totalW = subtreeWidth(root);
  const startX = Math.max(LAYOUT.pad, (rect.width - totalW) / 2);

  const positions = {};
  layoutTopDown(root, 0, startX, yByDepth, positions);
  enforceVerticalOrder(positions);
  resolveOverlaps(positions);
  scaleTreeToFit(positions, rect.width, rect.height);
  enforceVerticalOrder(positions);
  resolveOverlaps(positions);

  svg.innerHTML = "";
  renderEdges(svg, positions, rect.width, rect.height);
  layer.innerHTML = "";

  function mountNode(pos, el, size, withKanbanBelow, nodeId) {
    const wrap = document.createElement("div");
    wrap.className = "node-wrap" + (withKanbanBelow ? " has-kanban-wrap" : "");
    if (nodeId) wrap.dataset.nodeId = nodeId;
    wrap.style.left = `${pos.x}px`;
    if (withKanbanBelow) {
      wrap.style.top = `${pos.y - size.h / 2}px`;
      wrap.style.transform = "translateX(-50%)";
    } else {
      wrap.style.top = `${pos.y}px`;
      wrap.style.transform = "translate(-50%, -50%)";
    }
    el.style.width = `${size.w}px`;
    el.style.height = `${size.h}px`;
    el.style.borderRadius = size.round;
    wrap.appendChild(el);
    layer.appendChild(wrap);
    return wrap;
  }

  function updateLayerExtent() {
    let maxBottom = LAYOUT.topPad;
    for (const p of Object.values(positions)) {
      const b = bboxFromPos(p, p.node);
      maxBottom = Math.max(maxBottom, b.bottom);
    }
    const h = maxBottom + LAYOUT.pad;
    layer.style.minHeight = `${h}px`;
    svg.setAttribute("height", String(h));
  }

  Object.values(positions).forEach(({ node: n }) => {
    if (!isVisualNode(n)) return;
    const pos = positions[n.id];
    if (!pos) return;
    const size = nodeSize(n);
    const hasKanban = nodeHasKanban(n);
    const el = document.createElement("button");
    el.type = "button";
    const verdictBadge =
      (n.source_node?.node_type || n.node_type) === "cause" ? VERDICT_BADGES[n.verdict] : null;
    el.className = `map-node ${n.node_type}${hasKanban ? " has-kanban clickable" : ""}${verdictBadge ? ` verdict-${n.verdict}` : ""}`;
    el.innerHTML = `
      <span class="node-label">${TYPE_LABELS[n.node_type]}</span>
      <span class="node-title">${escapeHtml(displayTitle(n))}</span>
      ${verdictBadge ? `<span class="node-verdict node-verdict--${n.verdict}" title="${verdictBadge.label}">${verdictBadge.mark}</span>` : ""}`;
    wireMapNodeTitle(el, n, () => {
      layer.querySelector(".node-wrap.is-group-selected")?.classList.remove("is-group-selected");
      if (hasKanban) wrap.classList.add("is-group-selected");
    }, undefined, true);
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (hasKanban) openKanbanModal(n);
    });
    const wrap = mountNode(pos, el, size, hasKanban, n.id);
    mountNodeActions(wrap, state.project, n, () => {}, size.w);
    if (hasKanban) appendKanbanBelow(wrap, n);
    wireNodeWorkersHover(wrap, state.project, n);
  });

  updateLayerExtent();

}

function showModal(id) {
  document.getElementById(id).classList.remove("hidden");
  document.body.classList.add("modal-open");
  if (rqBellPanelOpen) setRqBellPanelOpen(false);
  if (["kanban-modal", "card-report-modal", "paper-modal"].includes(id)) void syncWorkspaceChatContext();
}

function hideModal(id) {
  if (id === "delete-node-confirm-modal" && _deleteNodeConfirm) {
    closeDeleteNodeConfirm(false);
    return;
  }
  document.getElementById(id).classList.add("hidden");
  if (id === "knowledge-modal") finishKnowledgeVisit();
  if (id === "knowledge-modal" && new URLSearchParams(location.search).has("knowledge")) {
    const url = new URL(location.href);
    url.searchParams.delete("path");
    url.searchParams.delete("knowledge");
    url.searchParams.delete("discuss");
    history.replaceState(history.state, "", url);
  }
  if (id === "knowledge-modal" && knowledgeChatContext) {
    knowledgeChatContext = null;
    document.body.classList.remove("has-knowledge-chat");
    void syncWorkspaceChatContext();
  }
  if (id === "kanban-modal") {
    document.querySelector("#kanban-board .kb-inline-tags")?.remove();
    for (const popup of document.querySelectorAll('.kanban-header-popover:popover-open')) popup.hidePopover();
  }
  if (id === "node-modal") resetNodeModal();
  if (id === "method-questions-modal") {
    resetMethodQuestionsEditMode();
    const board = document.getElementById("kanban-modal");
    board.inert = false;
    if (isKanbanModalOpen()) document.getElementById("kanban-questions").focus({preventScroll: true});
  }
  if (["kanban-modal", "card-report-modal", "paper-modal"].includes(id)) void syncWorkspaceChatContext();
  if (!document.querySelector(".modal:not(.hidden)")) {
    document.body.classList.remove("modal-open");
  }
}

let reportBlockEditor;
let reportLinkedReadOnly = false;
let reportAutoSaveTimer;
let reportInterviewTimer;
let reportInterviewItems = [];
let mainConversations, cardConversations, researchChatNavigation;
let reportInterviewSignature = "";
let reportInterviewSending = false;
let reportLastSyncedContent = null;
let reportSyncBusy = false;
let reportContentPollTimer = null;
function reportIdentity() { return `${reportWriteProjectId()}/${state.reportBoardId}/${state.reportCardId}`; }
function getReportBlockEditor() {
  if (!reportBlockEditor) reportBlockEditor = new ReportEditor(document.getElementById("card-report-preview"), {
    toc: document.getElementById("report-toc"),
    charts: () => {
      const identity = reportIdentity();
      return {project: reportWriteProjectId(), card: state.reportCardId, load: KoiApi.getExperiments,
        active: () => identity === reportIdentity() && !document.getElementById("card-report-modal").classList.contains("hidden")};
    },
    render: source => renderMarkdown(source, { assetUrlFn: reportAssetUrlFn, collapsibleSections: false }),
    hookLinks: hookReportLinks,
    readOnly: isHubMode(),
    onChange: content => {
      document.getElementById("card-report-editor").value = content;
      state.reportDirty = true;
      document.getElementById("report-save-status").textContent = "Есть изменения";
      syncReportComputeCostBadge(content);
      clearTimeout(reportAutoSaveTimer);
      reportAutoSaveTimer = setTimeout(() => void saveCardReport(), 900);
    },
    onAgent: idea => void openReportInterview(idea),
    onGlossary: term => void openGlossary(reportWriteProjectId(), term),
    onPaste: async (event, input, commit) => {
      const file = clipboardImageFile(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      const identity = reportIdentity();
      const start = input.selectionStart, end = input.selectionEnd, original = input.value;
      try {
        const data = await KoiApi.uploadReportAsset(reportWriteProjectId(), state.reportBoardId, state.reportCardId, file);
        if (identity !== reportIdentity()) return;
        if (!input.isConnected || input.value !== original) {
          setStatus("Изображение загружено. Повторите вставку в выбранный блок.", true); return;
        }
        const path = data.markdown_path || `assets/${data.filename}`;
        input.setRangeText(`\n![image](${path})\n`, start, end, "end"); commit();
      } catch (err) { setStatus(err.message, true); }
    },
  });
  return reportBlockEditor;
}
function reportGrillDraft(idea = "") {
  const seed = String(idea || "").trim();
  if (/^\/(?:grill-me|grill_me|prose|compress|question|run|make_report)(?:\s|$)/i.test(seed)) return seed;
  return seed ? `/grill-me ${seed}` : "";
}
function formatReportGrillAnswer(text) {
  const src = text || "";
  const re = /```question\s*\n([\s\S]*?)```/gi;
  let html = "";
  let last = 0;
  let match;
  while ((match = re.exec(src)) !== null) {
    html += formatAgentChatReply(src.slice(last, match.index));
    html += `<aside class="agent-chat-ask"><p class="agent-chat-ask__label">Вопрос</p><div>${formatAgentChatReply(match[1].trim())}</div></aside>`;
    last = match.index + match[0].length;
  }
  return html + formatAgentChatReply(src.slice(last));
}
function reportInterviewStuck(item) {
  if (!item || item.status === "answered" || item.acp_active) return false;
  const started = Date.parse(item.processing_at || item.enqueued_at || "");
  const age = Number.isFinite(started) ? Date.now() - started : 0;
  if (isInboxAgentMode() && !isChatInboxWatcherRunning() && item.status !== "processing" && age > 15000) return true;
  return age > 3 * 60 * 1000;
}
function setReportInterviewStatus(message = "", kind = "") {
  const status = document.getElementById("report-interview-status");
  if (!status) return;
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle("is-error", kind === "error");
}
function showReportInterviewTab(tab) {
  const activity = tab === "activity";
  document.getElementById("report-interview-log")?.classList.toggle("hidden", activity);
  document.getElementById("report-interview-activity")?.classList.toggle("hidden", !activity);
  const button = document.getElementById("report-interview-tab-activity");
  button?.classList.toggle("is-active", activity);
  button?.setAttribute("aria-pressed", String(activity));
  button?.setAttribute("aria-label", activity ? "Показать переписку" : "Журнал работы агента");
  button?.setAttribute("title", activity ? "Показать переписку" : "Журнал работы агента");
  if (activity) void refreshReportInterviewActivity();
}
function stopReportInterview() {
  clearInterval(reportInterviewTimer);
  reportInterviewTimer = null;
  reportInterviewItems = [];
  cardConversations?.reset();
  reportInterviewSignature = "";
  reportInterviewSending = false;
  document.querySelector(".report-agent-menu")?.remove();
  document.getElementById("report-interview-input").value = "";
  document.getElementById("report-interview-status").textContent = "";
  document.getElementById("report-interview-status").hidden = true;
}
async function openReportInterview(idea = "") {
  if (!isHubMode() && document.body.classList.contains("unified-workspace")) {
    await syncWorkspaceChatContext();
    toggleAgentChatPanel(true);
    const input = document.getElementById("agent-chat-input");
    input.value = reportGrillDraft(idea); input.focus();
    return;
  }
  if (isHubMode() || reportLinkedReadOnly) return;
  const identity = reportIdentity();
  const panel = document.getElementById("report-interview");
  panel.hidden = false;
  document.getElementById("report-agent-fab").setAttribute("aria-expanded", "true");
  void refreshCliAgents();
  await refreshReportInterview();
  if (identity !== reportIdentity() || !state.reportCardId) return;
  const input = document.getElementById("report-interview-input");
  input.value = reportGrillDraft(idea);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  if (!reportInterviewTimer) reportInterviewTimer = setInterval(refreshReportInterview, 2500);
}
async function refreshReportInterview() {
  if (!state.reportCardId) return;
  const identity = reportIdentity();
  try {
    const data = await cardConversations.refresh();
    if (!data || identity !== reportIdentity()) return;
    reportInterviewItems = withLiveAnswer(data);
    syncConversationAgent(cardConversations, "report-interview");
    const signature = JSON.stringify(reportInterviewItems);
    if (signature !== reportInterviewSignature) {
      reportInterviewSignature = signature;
      renderReportInterview();
    }
    if (!document.getElementById("report-interview-activity")?.classList.contains("hidden")) {
      void refreshReportInterviewActivity();
    }
    cardConversations.syncSendButton();
    if (!reportInterviewSending && reportInterviewItems.some(reportInterviewStuck)) {
      setReportInterviewStatus("Агент не ответил. Консоль закрыта или агент остановился. Напишите сообщение ещё раз.", "error");
    }
  } catch (err) {
    if (identity === reportIdentity()) setReportInterviewStatus(`Не удалось загрузить интервью: ${err.message}`, "error");
  }
}
async function refreshOpenReportFromServer(identity) {
  if (reportSyncBusy || identity !== reportIdentity() || reportLinkedReadOnly) return;
  const editor = document.getElementById("card-report-editor");
  if (!editor || state.reportDirty || reportSaving || document.querySelector("#card-report-preview .report-block-input, #card-report-preview .report-block:focus-within")) return;
  reportSyncBusy = true;
  try {
    const data = await KoiApi.getCardReport(reportWriteProjectId(), state.reportBoardId, state.reportCardId);
    if (identity !== reportIdentity() || state.reportDirty || reportSaving || document.querySelector("#card-report-preview .report-block-input, #card-report-preview .report-block:focus-within")) return;
    const content = typeof data?.content === "string" ? data.content : "";
    if (data.source !== "template" && content !== editor.value && editor.value === reportLastSyncedContent) {
      editor.value = content;
      reportLastSyncedContent = content;
      state.reportRelativePath = data.relative_path || state.reportRelativePath;
      updateReportPreview();
      document.getElementById("report-save-status").textContent = agentEditingReport() ? agentReadOnlyText : "Постановка обновлена агентом";
    }
  } catch { /* The next poll retries; keep the current editor contents. */ }
  finally { reportSyncBusy = false; }
}
async function refreshReportInterviewActivity() {
  const host = document.getElementById("report-interview-activity");
  const pid = reportWriteProjectId();
  if (!host || !pid || !state.reportCardId) return;
  try {
    if (!cardConversations.row) { host.textContent = "Пока нет запусков агента."; return; }
    const cid = cardConversations.row.id;
    const data = await KoiApi.conversationActivity(cid);
    if (cid !== cardConversations.row?.id) return;
    const ids = new Set(reportInterviewItems.map((item) => item.id));
    const items = (data.items || []).filter((item) => ids.has(item.id) && item.events?.length);
    host.innerHTML = items.length ? items.map((item) =>
      `<section><h3>${escapeHtml(item.question)}</h3>${item.events.map((event) =>
        `<p><time>${escapeHtml(formatAgentChatTime(event.at))}</time>${escapeHtml(event.message)}</p>`
      ).join("")}</section>`
    ).join("") : "Пока нет запусков агента для этой постановки.";
  } catch {
    host.textContent = "Не удалось загрузить журнал работы агента.";
  }
}
function renderReportInterview() {
  if (reportInterviewItems.length && cardConversations?.deferWhileSelecting(renderReportInterview)) return;
  const log = document.getElementById("report-interview-log");
  const focusedCardLink = log.contains(document.activeElement) && document.activeElement.matches("[data-chat-card-link]") ? { id: document.activeElement.closest("article")?.dataset.id, href: document.activeElement.getAttribute("href") } : null;
  const nearBottom = agentChatLogNearBottom(log);
  log.replaceChildren();
  if (!reportInterviewItems.length) {
    log.innerHTML = '<div class="agent-chat-empty"><p>Обсудите постановку или результаты этой карточки.</p></div>';
  }
  for (const item of [...reportInterviewItems].reverse()) {
    const pending = item.status !== "answered";
    const isProcessing = item.status === "processing";
    const article = document.createElement("article");
    article.className = `agent-chat-thread${pending ? " is-pending" : ""}${isProcessing ? " is-processing" : ""}`;
    article.dataset.id = item.id;
    const stuck = reportInterviewStuck(item);
    const answerBody = item.purpose === "grill_me" || item.purpose === "report_grill"
      ? formatReportGrillAnswer(item.answer || "")
      : formatAgentChatReply(item.answer || "", item.purpose);
    const answering = item.streaming || item.acp_active || item.live;
    const answerHtml = item.status === "answered" || item.streaming
      ? `<div class="agent-chat-reply${item.answer_kind === "warning" ? " agent-chat-reply--warning" : ""}">${answerBody}</div>`
      : stuck
        ? `<div class="agent-chat-reply agent-chat-reply--warning">Агент не ответил. Консоль закрыта или агент остановился. Напишите сообщение ещё раз.</div>`
        : (isProcessing && answering ? agentChatTypingHtml(item) : `<div class="agent-chat-reply agent-chat-reply--pending" role="status">${escapeHtml(agentChatPendingLabel(item))}</div>`);
    article.innerHTML =
      (item.purpose === "workflow_notice" ? `<strong>${escapeHtml(item.question)}</strong>` :
      `<div class="agent-chat-q-row">` +
      `<div class="agent-chat-q">${formatAgentChatReply(item.question)}</div>` +
      agentChatDeliveryHtml(item) +
      `</div>`) +
      answerHtml + workflowAttachment(cardConversations, item.id) +
      (pending && item.streaming ? agentChatTypingHtml(item) : "") +
      outsideChanges(item) + agentChatCardLinkHtml(item, cardConversations?.row) +
      `<time>${escapeHtml(formatAgentChatTime(item.enqueued_at))}</time>`;
    if (item.proposal) {
      const details = document.createElement("details");
      details.className = "report-setup-proposal";
      details.open = true;
      const proposed = applySetup("", item.proposal);
      details.innerHTML = `<summary>Предложение постановки</summary><div class="markdown-preview">${renderMarkdown(proposed)}</div>`;
      const apply = document.createElement("button");
      apply.className = "btn btn-primary";
      apply.textContent = "Заполнить постановку";
      apply.onclick = async () => {
        const editor = document.getElementById("card-report-editor");
        const before = editor.value;
        if (before !== item.report_markdown && !window.confirm("Документ изменился после отправки сообщения. Заменить разделы «Цель», «Постановка эксперимента» и «Задачи» предложением агента? Остальные разделы сохранятся.")) return;
        if (setupWouldShrink(before, item.proposal) && !window.confirm("Предложение агента заметно короче текущей постановки эксперимента. При применении подробности текущего протокола будут удалены. Всё равно заменить раздел?")) return;
        const after = applySetup(before, item.proposal);
        editor.value = after;
        getReportBlockEditor().setValue(after);
        state.reportDirty = true;
        if (await saveCardReport(true)) {
          apply.textContent = "Применено"; apply.disabled = true;
          const undo = document.createElement("button");
          undo.className = "btn"; undo.textContent = "Отменить применение";
          undo.onclick = async () => {
            if (editor.value !== after) { setReportInterviewStatus("Документ уже изменён. Автоматическая отмена недоступна.", "error"); return; }
            editor.value = before; getReportBlockEditor().setValue(before); state.reportDirty = true;
            if (await saveCardReport(true)) { undo.remove(); apply.disabled = false; apply.textContent = "Заполнить постановку"; }
          };
          details.append(undo);
        }
      };
      details.append(apply); article.append(details);
    }
    log.append(article);
  }
  if (focusedCardLink) log.querySelector(`[data-id="${CSS.escape(focusedCardLink.id)}"] [data-chat-card-link][href="${CSS.escape(focusedCardLink.href)}"]`)?.focus({ preventScroll: true });
  if (nearBottom) log.scrollTop = log.scrollHeight;
}
async function sendReportInterview(event) {
  event.preventDefault();
  const live = reportInterviewItems.some(i => i.status !== "answered" && !reportInterviewStuck(i));
  if (reportInterviewSending || live) return;
  const input = document.getElementById("report-interview-input");
  const question = input.value.trim();
  if (!question) return;
  const identity = reportIdentity();
  const button = document.querySelector("#report-interview-form .agent-chat-send");
  reportInterviewSending = true; button.disabled = true; setReportInterviewStatus("Отправляем вопрос…");
  const command = reportChatCommand(question);
  try {
    const researchScope = isResearchStart(question)
      ? await confirmChatResearchScope(reportWriteProjectId(), state.reportBoardId) : null;
    if (identity !== reportIdentity()) return;
    if (isResearchStart(question) && !researchScope) { setReportInterviewStatus(""); return; }
    const conversation = await cardConversations.ensure();
    if (identity !== reportIdentity()) return;
    const cliAgent = chatCliAgent("report-interview");
    const cliModel = chatCliModel("report-interview");
    await KoiApi.sendAgentQuestion({ conversation_id: conversation.id, project_id: reportWriteProjectId(), board_id: state.reportBoardId, card_id: state.reportCardId, research_scope: researchScope || undefined, purpose: command.purpose, question: command.question, report_markdown: document.getElementById("card-report-editor").value, cli_agent: cliAgent, cli_model: cliModel, ...codexOptions(cliAgent, cliModel), trusted_opencode: trustOpenCode(cliAgent) });
    if (identity !== reportIdentity()) return;
    input.value = command.purpose === "grill_me" ? "/grill-me " : "";
    input.setSelectionRange(input.value.length, input.value.length);
    setReportInterviewStatus("");
    await refreshReportInterview();
  } catch (err) { if (identity === reportIdentity()) setReportInterviewStatus(err.message, "error"); }
  finally {
    if (identity === reportIdentity()) { reportInterviewSending = false; cardConversations.syncSendButton(); }
  }
}

let reportPreviewTimer;


function reportWriteProjectId() {
  return state.reportProjectId || primaryMemberProjectId() || state.project?.id;
}

function reportAssetUrlFn(markdownPath) {
  const pid = reportWriteProjectId();
  if (!pid) return markdownPath;
  const rel = state.reportRelativePath || "";
  if (String(markdownPath || "").startsWith("assets/") && rel.startsWith("reports/")) {
    const dir = rel.replace(/\/[^/]+\.md$/i, "");
    return KoiApi.knowledgeAssetUrl(pid, `${dir}/${markdownPath}`);
  }
  if (!state.reportBoardId || !state.reportCardId) return markdownPath;
  return KoiApi.reportAssetUrl(
    pid,
    state.reportBoardId,
    state.reportCardId,
    markdownPath
  );
}

function hookReportLinks(container) {
  const docPath = (state.reportRelativePath || "").replace(/^reports\//, "");
  if (!docPath || !state.project?.id) return;
  container.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href") || "";
    if (/^(https?:)?\/\//i.test(href) || href.startsWith("#") || href.startsWith("mailto:")) {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener");
      return;
    }
    // Nested report HTML/assets rewritten by assetUrlFn, or left as API paths.
    if (
      href.includes("/knowledge/asset") ||
      href.includes("/report/assets/") ||
      /\.(html?|png|jpe?g|gif|webp|svg|mp4|webm|mov)(\?.*)?$/i.test(href)
    ) {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener");
      return;
    }
    const resolved = resolveKbPath(docPath, href);
    if (!resolved.endsWith(".md")) {
      // Keep downloadable / openable non-md assets instead of stripping the link.
      if (resolved.startsWith("assets/") || resolved.includes("/assets/")) {
        a.setAttribute("href", reportAssetUrlFn(resolved.replace(/^.*?(assets\/)/, "assets/")));
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener");
        return;
      }
      a.removeAttribute("href");
      return;
    }
    const knowledgePath = resolved.startsWith("docs/")
      ? resolved
      : `reports/${resolved}`;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      void openLinkedReportMarkdown(knowledgePath);
    });
  });
}

async function openLinkedReportMarkdown(knowledgePath) {
  if (!state.project?.id) return;
  if (await saveCardReport() === false) return;
  const editor = document.getElementById("card-report-editor");
  if (!editor) return;
  setStatus("Загрузка отчёта…");
  try {
    const content = await KoiApi.getKnowledgeFile(state.project.id, knowledgePath);
    reportLinkedReadOnly = true;
    document.getElementById("report-edit-note").hidden = true;
    getReportBlockEditor().readOnly = true;
    document.getElementById("report-agent-open").hidden = true;
    document.getElementById("report-agent-fab").hidden = true;
    document.getElementById("card-report-save").hidden = true;
    document.getElementById("report-interview").hidden = true;
  document.getElementById("report-agent-fab").setAttribute("aria-expanded", "false");
    document.getElementById("report-save-status").textContent = "Связанный документ · только чтение";
    editor.value = content;
    state.reportRelativePath = knowledgePath;
    state.reportDirty = false;
    document.getElementById("card-report-filename").textContent = knowledgePath;
    updateReportPreview();
    setStatus("");
  } catch (err) {
    setStatus(err.message, true);
  }
}

function updateReportPreview() {
  const preview = document.getElementById("card-report-preview");
  if (!preview) return;
  const content = document.getElementById("card-report-editor")?.value ?? "";
  getReportBlockEditor().setValue(content);
  syncReportComputeCostBadge(content);
}

function syncReportComputeCostBadge(content = "") {
  const slot = document.getElementById("card-report-compute-cost");
  if (!slot) return;
  const cost = mergeComputeCost(content, "");
  if (!cost) {
    slot.hidden = true;
    slot.innerHTML = "";
    return;
  }
  slot.hidden = false;
  slot.innerHTML = computeCostBadgeHtml(cost, { escapeHtml });
}

function insertReportMarkdown(editor, start, end, snippet) {
  const before = editor.value.slice(0, start);
  const after = editor.value.slice(end);
  editor.value = before + snippet + after;
  const pos = start + snippet.length;
  editor.selectionStart = editor.selectionEnd = pos;
  editor.focus();
  editor.dispatchEvent(new Event("input", { bubbles: true }));
}

function clipboardImageFile(clipboardData) {
  if (!clipboardData) return null;
  const items = clipboardData.items;
  if (items) {
    for (const item of items) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) return f;
      }
    }
  }
  const files = clipboardData.files;
  if (files?.length) {
    const f = files[0];
    if (f.type.startsWith("image/")) return f;
  }
  return null;
}

async function onReportEditorPaste(e) {
  const editor = document.getElementById("card-report-editor");
  if (!editor || !state.reportCardId || !state.reportBoardId || !state.project) {
    return;
  }

  const file = clipboardImageFile(e.clipboardData);
  if (!file) return;

  e.preventDefault();
  e.stopPropagation();

  const selStart = editor.selectionStart ?? editor.value.length;
  const selEnd = editor.selectionEnd ?? selStart;

  setStatus("Загрузка изображения…");
  try {
    const data = await KoiApi.uploadReportAsset(
      reportWriteProjectId(),
      state.reportBoardId,
      state.reportCardId,
      file
    );
    const mdPath =
      data.markdown_path ||
      (data.filename ? `assets/${data.filename}` : null);
    if (!mdPath) {
      throw new Error("Сервер не вернул путь к картинке");
    }
    const snippet = `\n![image](${mdPath})\n`;
    insertReportMarkdown(editor, selStart, selEnd, snippet);
    state.reportDirty = true;
    scheduleReportPreview();
    setStatus("Изображение вставлено");
  } catch (err) {
    setStatus(err.message, true);
  }
}

function scheduleReportPreview() {
  clearTimeout(reportPreviewTimer);
  reportPreviewTimer = setTimeout(updateReportPreview, 100);
}

function closeCardReport() {
  closeCardTagPopover();
  clearTimeout(reportAutoSaveTimer);
  stopReportInterview();
  clearInterval(reportContentPollTimer);
  reportContentPollTimer = null;
  hideModal("card-report-modal");
  if (!document.getElementById("kanban-modal").classList.contains("hidden")) {
    const cardButton = document.querySelector(`#kanban-board [data-card-id="${CSS.escape(state.reportCardId)}"] .card-expand-report`);
    (cardButton || document.getElementById("kanban-filters-toggle"))?.focus({ preventScroll: true });
  }
  state.reportCardId = null;
  state.reportBoardId = null;
  state.reportProjectId = null;
  state.reportRelativePath = null;
  state.reportDirty = false;
  reportLastSyncedContent = null;
}

let reportSaving = null;
async function saveCardReport(force = false) {
  if (reportSaving) { await reportSaving; return saveCardReport(force); }
  if (isHubMode() || reportLinkedReadOnly || !state.reportCardId || !state.reportBoardId || !state.project) return true;
  if (!force && !state.reportDirty) return true;
  if (agentEditingReport()) return false;
  clearTimeout(reportAutoSaveTimer);
  const editor = document.getElementById("card-report-editor");
  const content = editor.value;
  const identity = reportIdentity();
  const status = document.getElementById("report-save-status");
  status.textContent = "Сохранение…";
  reportSaving = (async () => {
    try {
      const data = await KoiApi.saveCardReport(reportWriteProjectId(), state.reportBoardId, state.reportCardId, content);
      if (identity === reportIdentity()) {
        document.getElementById("card-report-filename").textContent = data.relative_path;
        state.reportDirty = editor.value !== content;
        reportLastSyncedContent = content;
        status.textContent = state.reportDirty ? "Есть изменения" : "Сохранено";
      }
      return true;
    } catch (err) {
      if (identity === reportIdentity()) status.textContent = `Не сохранено: ${err.message}`;
      return false;
    }
  })();
  const result = await reportSaving;
  reportSaving = null;
  return result;
}

async function openCardReport(card, board) {
  if (!state.project?.id) {
    setStatus("Сначала выберите проект", true);
    return;
  }
  stopReportInterview();
  clearInterval(reportContentPollTimer);
  reportContentPollTimer = null;
  reportLinkedReadOnly = false;
  getReportBlockEditor().readOnly = isHubMode();
  document.getElementById("report-interview").hidden = true;
  document.getElementById("report-agent-fab").setAttribute("aria-expanded", "false");
  state.reportCardId = card.id;
  state.reportBoardId = board.id;
  state.reportProjectId = boardWriteProjectId(board);
  const identity = reportIdentity();
  document.getElementById("report-agent-open").hidden = isHubMode();
  document.getElementById("report-agent-fab").hidden = isHubMode();
  document.getElementById("card-report-save").hidden = isHubMode();
  const editor = document.getElementById("card-report-editor");
  if (!editor) {
    setStatus("Модалка отчёта не найдена в DOM", true);
    return;
  }
  editor.value = "";
  getReportBlockEditor().setValue("");
  document.getElementById("card-report-preview").inert = true;
  document.getElementById("report-agent-open").disabled = true;
  document.getElementById("report-agent-fab").disabled = true;
  document.getElementById("card-report-card-title").textContent = card.title;
  renderCardReportTags(card);
  document.getElementById("card-report-filename").textContent = "…";
  syncReportComputeCostBadge("");
  showModal("card-report-modal");
  setStatus("Загрузка отчёта…");
  try {
    const data = await KoiApi.getCardReport(
      reportWriteProjectId(),
      board.id,
      card.id
    );
    if (identity !== reportIdentity()) return;
    const content = typeof data?.content === "string" ? data.content : "";
    if (!content.trim()) {
      setStatus(
        `Отчёт пуст (${data?.source || "unknown"}). Проверьте файл ${data?.relative_path || ""}`,
        true
      );
    } else {
      setStatus("");
    }
    editor.value = !content || data.source === "template" ? emptyReport(document.documentElement.lang) : content;
    reportLastSyncedContent = editor.value;
    state.reportRelativePath = data.relative_path || null;
    const fnameEl = document.getElementById("card-report-filename");
    if (data.source === "run") {
      fnameEl.textContent = `${data.run_relative_path || data.relative_path} — рабочий отчёт (основание вердикта и инсайтов); сохранение создаст публичную версию в ${data.relative_path}`;
    } else if (data.source === "template") {
      fnameEl.textContent = data.relative_path;
    } else {
      fnameEl.textContent = data.relative_path || "reports/";
    }
    state.reportDirty = false;
    updateReportPreview();
    document.getElementById("card-report-preview").inert = false;
    document.getElementById("report-agent-open").disabled = false;
    document.getElementById("report-agent-fab").disabled = false;
    document.getElementById("report-save-status").textContent = data.source === "template" ? "Новый документ" : "Сохранено";
    syncAgentReportLock();
    reportContentPollTimer = setInterval(() => void refreshOpenReportFromServer(identity), 2500);
  } catch (err) {
    const msg = String(err?.message || err || "Не удалось загрузить отчёт");
    editor.value = "";
    document.getElementById("card-report-filename").textContent = `Ошибка загрузки: ${msg}`;
    updateReportPreview();
    setStatus(msg, true);
  }
}

async function refreshReportFilenameIfOpen(cardId) {
  if (state.reportCardId !== cardId || !state.reportBoardId) return;
  const board = state.project.boards[state.reportBoardId];
  const card = board?.cards.find((c) => c.id === cardId);
  if (!card) return;
  try {
    const data = await KoiApi.getCardReport(
      reportWriteProjectId(),
      state.reportBoardId,
      cardId
    );
    document.getElementById("card-report-filename").textContent =
      data.relative_path;
  } catch {
    /* ignore */
  }
}

const FALLBACK_ALLOWED_CHILDREN = {
  topic: ["problem", "direction", "program"],
  direction: ["method", "program"],
  program: ["program", "method"],
  problem: ["method", "program", "cause"],
  cause: ["cause_evidence", "remediation"],
  cause_evidence: ["method"],
  remediation: ["method"],
  method: [],
};

function needsProblemEdge(parent, childType) {
  return parent?.node_type === "problem" && ["method", "program"].includes(childType);
}

function configureEdgeFields(form, parent, childType, node = null) {
  const select = form.elements.edge_type;
  const label = form.elements.edge_label;
  const types = needsProblemEdge(parent, childType) ? ["hypothesis", "evidence"] : ["direction"];
  select.replaceChildren(...types.map(type => new Option(EDGE_LABELS[type], type)));
  if (node && types.includes(node.edge_type)) select.value = node.edge_type;
  if (node) label.value = node.edge_label || "";
  const update = () => {
    label.required = select.value === "hypothesis";
    label.placeholder = label.required ? "Какое предположение проверяем?" : "Необязательно";
  };
  select.onchange = update;
  update();
}

function openEdgeEditor(node, anchor) {
  if (isHubMode() || !anchor || agentEditingTree(nodeWriteProjectId(node))) return;
  const comment = anchor.querySelector(".tree-edge-comment");
  if (!comment || comment.isContentEditable) return;
  const target = node.edge_source || node;
  const projectId = nodeWriteProjectId(target);
  const previous = node.edge_source ? target.title : (node.edge_label || "");
  const caption = comment.textContent;
  comment.textContent = previous;
  comment.contentEditable = "plaintext-only";
  comment.setAttribute("role", "textbox");
  comment.setAttribute("aria-label", "Комментарий связи");
  let editing = true;
  const finish = async (cancel = false) => {
    if (!editing) return;
    editing = false;
    const next = comment.textContent.trim();
    comment.removeAttribute("contenteditable");
    comment.removeAttribute("role");
    comment.removeAttribute("aria-label");
    comment.onblur = null;
    comment.onkeydown = null;
    comment.textContent = caption;
    if (cancel || next === previous) return;
    try {
      await KoiApi.patchNode(projectId, target.id, node.edge_source ? { title: next } : { edge_label: next });
      commitCanvas("Изменена связь", state.project?.id, [node.id, target.id], next);
      state.project = await reloadProjectView();
      syncLabProject(state.project);
      renderMindmap({ preserveCamera: true });
    } catch (error) { setStatus(error.message, true); }
  };
  comment.onblur = () => void finish();
  comment.onkeydown = event => {
    event.stopPropagation();
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      void finish(event.key === "Escape");
      anchor.querySelector("button").focus({ preventScroll: true });
    }
  };
  comment.focus({ preventScroll: true });
  window.getSelection().selectAllChildren(comment);
}

function allowedChildTypes(parentType) {
  const fromMeta = state.meta?.allowed_children?.[parentType];
  const list = (Array.isArray(fromMeta) ? fromMeta : FALLBACK_ALLOWED_CHILDREN[parentType]) || [];
  return list.filter((t) => t !== "experiment");
}

function fillAddChildTypeSelect(parent) {
  const allowed = allowedChildTypes(parent.node_type);
  const typeSelect = document.querySelector("#add-child-form select");
  const typeLabel = document.getElementById("add-child-type-label");
  const labels = state.meta?.labels || TYPE_LABELS;
  const parentIntro = document.getElementById("add-child-parent-intro");
  const contextHint = document.getElementById("add-child-context-hint");
  const formatHint = document.getElementById("add-child-format-hint");
  const titleInput = document.querySelector("#add-child-form input[name=title]");
  const defaults = {
    problem: "Название проблемы",
    direction: "Название направления",
    program: "Название инженерного решения",
    cause: "Причина: …",
    cause_evidence: "Доказательство: …",
    remediation: "Устранение: …",
    method: "Название метода",
  };

  if (!allowed.length) {
    typeSelect.innerHTML = "";
    typeLabel?.classList.add("hidden");
    if (parentIntro) parentIntro.textContent = "";
    if (contextHint) contextHint.textContent = "";
    if (formatHint) formatHint.innerHTML = "";
    return;
  }

  typeSelect.innerHTML = allowed
    .map((t) => `<option value="${t}">${labels[t] || TYPE_LABELS[t] || t}</option>`)
    .join("");
  typeLabel?.classList.toggle("hidden", allowed.length === 1);

  const updateHints = () => {
    const nodeType = typeSelect.value || allowed[0];
    configureEdgeFields(document.getElementById("add-child-form"), parent, nodeType);
    if (parentIntro) {
      parentIntro.textContent = formatAddParentIntro(parent.node_type, allowed, labels);
    }
    if (contextHint) {
      contextHint.textContent = formatAddChildContextHint(parent.node_type, nodeType);
    }
    if (formatHint) {
      formatHint.innerHTML = formatAddChildFormatHint(nodeType);
    }
    if (titleInput) {
      titleInput.placeholder = defaults[nodeType] || "Заголовок";
    }
  };

  typeSelect.onchange = updateHints;
  updateHints();
  if (titleInput) titleInput.value = "";
}

function updateNodeContentHint(nodeType) {
  const el = document.getElementById("node-content-hint");
  if (!el) return;
  const help = NODE_TYPE_HELP[nodeType];
  if (!help) {
    el.textContent = "";
    el.classList.add("hidden");
    return;
  }
  el.textContent = help.content;
  el.classList.remove("hidden");
}

function renderInlineDisplay(el, text, placeholder) {
  const empty = !String(text || "").trim();
  el.textContent = empty ? "" : text;
  el.classList.toggle("is-empty", empty);
  if (placeholder) el.dataset.placeholder = placeholder;
}

function renderCardDescDisplay(descEl, description, columnId) {
  if (!descEl) return;
  const text = cardDescriptionForDisplay(description, columnId);
  const placeholder = cardDescPlaceholder(columnId);
  renderInlineDisplay(descEl, text, placeholder);
  if (text && isKanbanConclusionColumn(columnId)) {
    const body = document.createElement("span");
    body.className = "kb-conclusion-text";
    body.textContent = text;
    descEl.replaceChildren(body);
  }
  syncCardDescTodoOnlyState(descEl, description);
}

const CARD_DESC_PLACEHOLDER_PLAN = "План / заметка (двойной клик)";
const CARD_DESC_PLACEHOLDER_RUNNING =
  "Заметка или подзадачи: - [ ] пункт, - [x] готово (двойной клик)";
const CARD_DESC_PLACEHOLDER_CONCLUSION = "Добавить вывод";
const KANBAN_CONCLUSION_COLUMNS = new Set(["done", "successful"]);

function isKanbanConclusionColumn(columnId) {
  return KANBAN_CONCLUSION_COLUMNS.has(columnId);
}

function isKanbanCompletedColumn(columnId) {
  return columnId === "done" || columnId === "successful";
}

function cardDescPlaceholder(columnId) {
  if (isKanbanConclusionColumn(columnId)) return CARD_DESC_PLACEHOLDER_CONCLUSION;
  if (columnId === "running") return CARD_DESC_PLACEHOLDER_RUNNING;
  return CARD_DESC_PLACEHOLDER_PLAN;
}

function cardDescriptionProse(description) {
  return String(description || "")
    .replace(/\\n/g, "\n")
    .replace(/^(live_log|metrics_dir|live_note|live_sysmon|compute_cost):\s*.+$/gim, "")
    .replace(/-\s*\[([ xX])\]\s*([^\n]*?)(?=\s*-\s*\[|$)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cardDescriptionForDisplay(description, columnId) {
  const prose = cardDescriptionProse(description);
  if (prose) return prose;
  const subs = subtasksFromDescription(description);
  if (subs.open.length + subs.done.length > 0) return "";
  return String(description || "").trim();
}

function syncCardDescConclusionClass(descEl, columnId) {
  if (!descEl) return;
  descEl.classList.toggle("card-desc-conclusion", isKanbanConclusionColumn(columnId));
}

async function patchNodeFields(nodeId, fields) {
  const node = state.project.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  setStatus("Сохранение…");
  try {
    await KoiApi.patchNode(nodeWriteProjectId(node), nodeId, fields);
    state.project = await reloadProjectView();
    syncLabProject(state.project);
    commitCanvas("Изменён узел", state.project?.id, [nodeId], displayTitle(node));
    setStatus("Сохранено в project.md");
    renderMindmap();
    return state.project.nodes.find((n) => n.id === nodeId);
  } catch (err) {
    setStatus(err.message, true);
    return null;
  }
}

function wireInlineEdit({ display, input, getValue, setDisplay, onCommit }) {
  let committing = false;

  const showDisplay = () => {
    display.classList.remove("hidden");
    input.classList.add("hidden");
  };

  const showEdit = () => {
    if (agentEditingTree(state.project?.id)) return;
    input.value = getValue();
    display.classList.add("hidden");
    input.classList.remove("hidden");
    input.focus();
    if (input.select) input.select();
  };

  display.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    showEdit();
  });

  const commit = async () => {
    if (committing) return;
    const next = input.value.trim();
    const prev = getValue();
    showDisplay();
    setDisplay(next);
    if (next === prev) return;
    committing = true;
    const saved = await onCommit(next);
    committing = false;
    if (saved != null) setDisplay(saved);
    else setDisplay(prev);
  };

  input.addEventListener("blur", () => {
    void commit();
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setDisplay(getValue());
      showDisplay();
      return;
    }
    if (e.key === "Enter" && input.tagName !== "TEXTAREA") {
      e.preventDefault();
      input.blur();
    }
  });
}

function setupInlineEdits() {
  wireInlineEdit({
    display: document.getElementById("kanban-node-title-display"),
    input: document.getElementById("kanban-node-title-input"),
    getValue: () =>
      state.project?.nodes.find((n) => n.id === state.kanbanNodeId)?.title ?? "",
    setDisplay: (v) =>
      renderInlineDisplay(
        document.getElementById("kanban-node-title-display"),
        v,
        ""
      ),
    onCommit: async (title) => {
      const updated = await patchNodeFields(state.kanbanNodeId, { title });
      return updated?.title ?? null;
    },
  });

  wireInlineEdit({
    display: document.getElementById("node-title-display"),
    input: document.getElementById("node-title-input"),
    getValue: () =>
      state.project?.nodes.find((n) => n.id === state.activeNodeId)?.title ?? "",
    setDisplay: (v) =>
      renderInlineDisplay(document.getElementById("node-title-display"), v, ""),
    onCommit: async (title) => {
      const updated = await patchNodeFields(state.activeNodeId, { title });
      return updated?.title ?? null;
    },
  });

  wireInlineEdit({
    display: document.getElementById("node-desc-display"),
    input: document.getElementById("node-desc-input"),
    getValue: () =>
      state.project?.nodes.find((n) => n.id === state.activeNodeId)
        ?.description ?? "",
    setDisplay: (v) =>
      renderInlineDisplay(
        document.getElementById("node-desc-display"),
        v,
        "Описание (двойной клик)"
      ),
    onCommit: async (description) => {
      const updated = await patchNodeFields(state.activeNodeId, {
        description,
      });
      return updated?.description ?? null;
    },
  });
}

function fillKanbanNodeMeta(node) {
  renderInlineDisplay(
    document.getElementById("kanban-node-title-display"),
    node.title,
    ""
  );
  const questions = document.getElementById("kanban-questions");
  questions.hidden = !hasResearchQuestions(node);
  document.getElementById("kanban-question-count").textContent = node.research_questions?.length || "";
  questions.onclick = () => openMethodQuestionsModal(node);
}

function fillNodeEdit(node) {
  const glossary = document.getElementById("node-glossary-settings");
  glossary.hidden = isHubMode() || !node.board_id || !nodeWriteProjectId(node);
  glossary.onclick = () => openGlossary(nodeWriteProjectId(node));
  const locked = agentEditingTree(state.project?.id);
  document.getElementById("node-root-type").disabled = locked;
  document.getElementById("btn-add-method").disabled = locked;
  document.getElementById("btn-delete-node").disabled = locked;
  const rootLabel = document.getElementById("node-root-type-label");
  const rootSelect = document.getElementById("node-root-type");
  rootLabel.classList.toggle("hidden", !!node.parent_id || isHubMode());
  rootSelect.value = node.node_type;
  rootSelect.onchange = async () => {
    rootSelect.disabled = true;
    try {
      const updated = await patchNodeFields(node.id, { root_type: rootSelect.value });
      if (updated) {
        document.getElementById("node-modal-type").textContent = TYPE_LABELS[updated.node_type];
        fillNodeEdit(updated);
      } else rootSelect.value = node.node_type;
    } finally { rootSelect.disabled = false; }
  };
  renderInlineDisplay(
    document.getElementById("node-title-display"),
    node.title,
    ""
  );
  updateNodeContentHint(node.node_type);
  const descPlaceholder = locked ? "" : NODE_TYPE_HELP[node.node_type]
    ? "Подробности (двойной клик)"
    : "Описание (двойной клик)";
  renderInlineDisplay(
    document.getElementById("node-desc-display"),
    node.description || "",
    descPlaceholder
  );
}

const TREE_PULL_SVG = `<svg class="project-list__pull-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/></svg>`;
const treeSyncingIds = new Set();
function openAddChildModal(parent) {
  if (isHubMode()) {
    setStatus("В Hub нельзя добавлять узлы — только просмотр", true);
    return;
  }
  state.activeNodeId = parent.id;
  document.getElementById("node-edit-block").classList.add("hidden");
  document.getElementById("node-content-hint")?.classList.add("hidden");
  document.getElementById("btn-delete-node").classList.add("hidden");
  document.getElementById("add-child-block").classList.remove("hidden");
  document.getElementById("node-modal-type").textContent =
    TYPE_LABELS[parent.node_type];
  document.getElementById("node-modal-title").textContent = "Добавить узел";
  fillAddChildTypeSelect(parent);
  document.querySelector("#add-child-form").reset();
  fillAddChildTypeSelect(parent);
  showModal("node-modal");
}

function openNodeModal(node) {
  node = node.source_node || node;
  const context = document.getElementById("node-source-context");
  context.replaceChildren();
  const related = state.project.nodes.filter(item => item.node_type === "cause"
    && (item.id === node.parent_id || item.parent_id === node.id));
  for (const source of related) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = `Исходная причина: ${source.title}`;
    button.addEventListener("click", () => openNodeModal(source));
    context.append(button);
  }
  hideModal("kanban-modal");
  state.activeNodeId = node.id;
  document.getElementById("node-edit-block").classList.remove("hidden");
  document.getElementById("add-child-block").classList.add("hidden");
  document.getElementById("node-modal-type").textContent =
    TYPE_LABELS[node.node_type];
  fillNodeEdit(node);

  const delBtn = document.getElementById("btn-delete-node");
  delBtn.classList.toggle("hidden", !node.parent_id);

  const addMethodBtn = document.getElementById("btn-add-method");
  const canAddMethod = canShowAddButton(node);
  addMethodBtn.textContent = "+ Добавить узел";
  addMethodBtn.classList.toggle("hidden", !canAddMethod);
  addMethodBtn.onclick = () => openAddChildModal(node);

  showModal("node-modal");
}

function resetNodeModal() {
  document.getElementById("node-edit-block").classList.remove("hidden");
  document.getElementById("add-child-block").classList.add("hidden");
  document.getElementById("add-child-parent-intro").textContent = "";
  document.getElementById("add-child-context-hint").textContent = "";
  document.getElementById("add-child-format-hint").innerHTML = "";
  document.getElementById("btn-add-method")?.classList.add("hidden");
}

async function onAddChildSubmit(e) {
  e.preventDefault();
  const parentId = state.activeNodeId;
  const parent = state.project?.nodes?.find((n) => n.id === parentId);
  const fd = new FormData(e.target);
  const allowed = parent ? allowedChildTypes(parent.node_type) : [];
  const nodeType = fd.get("node_type") || allowed[0];
  const title = fd.get("title").toString().trim();
  if (!nodeType) {
    setStatus("Нельзя добавить узел: неизвестный тип родителя", true);
    return;
  }
  if (!title) {
    setStatus("Введите заголовок", true);
    return;
  }
  setStatus("Добавление…");
  try {
    const previousIds = new Set(state.project.nodes.map(({ id }) => id));
    await KoiApi.addNode(nodeWriteProjectId(parent), {
      parent_id: parentId,
      node_type: nodeType,
      edge_type: fd.get("edge_type") || "direction",
      edge_label: fd.get("edge_label")?.toString().trim() || "",
      title,
      description: "",
    });
    state.project = await reloadProjectView();
    syncLabProject(state.project);
    commitCanvas("Добавлен узел", state.project.id,
      [parentId, ...state.project.nodes.filter(({ id }) => !previousIds.has(id)).map(({ id }) => id)], title);
    e.target.reset();
    setStatus("Сохранено в project.md");
    hideModal("node-modal");
    resetNodeModal();
    renderMindmap();
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function onDeleteNode() {
  const node = state.project.nodes.find((n) => n.id === state.activeNodeId);
  if (!node || !node.parent_id) return;
  await requestDeleteNode(node);
}

function nodeDeleteConfirmPhrase(title) {
  const words = String(title || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  return `${words[0]} ${words[1]}`;
}

let _deleteNodeConfirm = null;

function closeDeleteNodeConfirm(confirmed) {
  const pending = _deleteNodeConfirm;
  _deleteNodeConfirm = null;
  const modal = document.getElementById("delete-node-confirm-modal");
  const input = document.getElementById("delete-node-confirm-input");
  const err = document.getElementById("delete-node-confirm-error");
  const submit = document.getElementById("btn-delete-node-confirm");
  if (input) input.value = "";
  if (err) err.textContent = "";
  if (submit) submit.disabled = true;
  if (modal && !modal.classList.contains("hidden")) {
    modal.classList.add("hidden");
    if (!document.querySelector(".modal:not(.hidden)")) {
      document.body.classList.remove("modal-open");
    }
  }
  if (pending) pending.resolve(Boolean(confirmed));
}

function askDeleteNodeConfirm(node) {
  const title = displayTitle(node);
  const phrase = nodeDeleteConfirmPhrase(title);
  if (!phrase) return Promise.resolve(false);

  const titleEl = document.getElementById("delete-node-confirm-title");
  const phraseEl = document.getElementById("delete-node-confirm-phrase");
  const input = document.getElementById("delete-node-confirm-input");
  const err = document.getElementById("delete-node-confirm-error");
  const submit = document.getElementById("btn-delete-node-confirm");
  if (!titleEl || !phraseEl || !input || !submit) {
    return Promise.resolve(
      window.confirm(`Удалить узел «${title}» и всех потомков?`)
    );
  }

  if (_deleteNodeConfirm) closeDeleteNodeConfirm(false);

  titleEl.textContent = title;
  phraseEl.textContent = phrase;
  input.value = "";
  if (err) err.textContent = "";
  submit.disabled = true;
  input.dataset.expected = phrase;

  return new Promise((resolve) => {
    _deleteNodeConfirm = { resolve, phrase };
    showModal("delete-node-confirm-modal");
    queueMicrotask(() => input.focus());
  });
}

function syncDeleteNodeConfirmInput() {
  const input = document.getElementById("delete-node-confirm-input");
  const submit = document.getElementById("btn-delete-node-confirm");
  const err = document.getElementById("delete-node-confirm-error");
  if (!input || !submit || !_deleteNodeConfirm) return;
  const typed = input.value.trim();
  const ok = typed === _deleteNodeConfirm.phrase;
  submit.disabled = !ok;
  if (err && typed && !ok) {
    err.textContent = "Введите фразу точно, как показано выше";
  } else if (err) {
    err.textContent = "";
  }
}

async function requestDeleteNode(node) {
  if (!node || !node.parent_id || isHubMode() || agentEditingTree(state.project?.id)) return;
  const ok = await askDeleteNodeConfirm(node);
  if (!ok) return;
  setStatus("Удаление…");
  try {
    await KoiApi.deleteNode(nodeWriteProjectId(node), node.id);
    commitCanvas("Удалён узел", state.project.id, [node.id], displayTitle(node));
    state.project = await reloadProjectView();
    syncLabProject(state.project);
    setStatus("Сохранено в project.md");
    hideModal("node-modal");
    hideModal("kanban-modal");
    hideModal("method-questions-modal");
    hideModal("card-report-modal");
    renderMindmap();
  } catch (err) {
    setStatus(err.message, true);
  }
}

function appendNodeDeleteButton(wrap, project, node, mount = (button) => wrap.appendChild(button)) {
  if (!wrap || !node || !node.parent_id || isHubMode() || agentEditingTree(project.id)) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "node-delete";
  btn.title = "Удалить узел";
  btn.setAttribute(
    "aria-label",
    `Удалить узел «${displayTitle(node)}»`
  );
  btn.textContent = "×";
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (state.project?.id !== project.id) {
      state.project = project;
      setActiveProjectInList(project.id);
    }
    void requestDeleteNode(node);
  });
  btn.addEventListener("pointerdown", (e) => e.stopPropagation());
  btn.addEventListener("mousedown", (e) => e.stopPropagation());
  mount(btn);
}

function mountNodeActions(wrap, project, node, activateProject, width, canvas = null) {
  const card = wrap.querySelector(".map-node");
  const focusTarget = () => canvas ? card : trigger;
  const visualType = node.node_type;
  const wrapNode = node;
  node = node.source_node || node;
  const allowed = isHubMode() || agentEditingTree(project.id) ? [] : allowedChildTypes(node.node_type);
  const actions = document.createElement("div");
  actions.className = "node-actions";
  actions.dataset.nodeType = visualType;
  actions.style.top = wrap.querySelector(".map-node").style.height;
  actions.style.left = `calc(50% - ${width / 2}px)`;
  actions.addEventListener("mouseenter", () => hideNodeWorkersPanel(true));
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "node-actions-trigger";
  trigger.innerHTML = allowed.length
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>';
  trigger.title = "Действия с узлом";
  trigger.setAttribute("aria-label", `Действия с узлом «${displayTitle(node)}»`);
  trigger.setAttribute("aria-expanded", "false");
  const menu = document.createElement("div");
  menu.className = "node-action-menu";
  menu.popover = "auto";
  menu.id = `node-actions-${project.id}-${node.id}`;
  menu.setAttribute("role", "group");
  trigger.setAttribute("aria-controls", menu.id);
  menu.setAttribute("aria-label", "Действия с узлом");
  const mount = button => {
    button.addEventListener("click", () => {
      menu.hidePopover();
      focusTarget().focus({ preventScroll: true });
    }, { capture: true });
    menu.appendChild(button);
  };
  for (const type of allowed) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `Добавить: ${TYPE_LABELS[type] || type}`;
    button.dataset.nodeType = type;
    button.addEventListener("click", () => {
      activateProject();
      if (canvas) {
        startCanvasChildDraft(project, wrapNode, wrap, type);
        return;
      }
      openAddChildModal(node);
      const select = document.querySelector("#add-child-form select");
      select.value = type;
      select.dispatchEvent(new Event("change"));
      document.querySelector('#add-child-form input[name="title"]').focus();
    });
    mount(button);
  }
  if (allowed.length) {
    const divider = document.createElement("div");
    divider.className = "node-action-menu-divider";
    divider.setAttribute("role", "separator");
    menu.appendChild(divider);
  }
  if (canvas?.hasKanban) {
    const kanban = document.createElement("button");
    kanban.type = "button";
    kanban.textContent = "Открыть канбан";
    kanban.onclick = () => { activateProject(); openKanbanModal(wrapNode); };
    mount(kanban);
    const settings = document.createElement("button");
    settings.type = "button";
    settings.textContent = "Настройки узла";
    settings.onclick = () => { activateProject(); openNodeModal(wrapNode); };
    mount(settings);
  }
  const history = document.createElement("button");
  history.type = "button";
  history.textContent = "История узла";
  history.onclick = () => openCanvasHistory(project.id, node.id);
  mount(history);
  mountNodeTypeHelp(wrap, node.node_type, button => {
    button.textContent = "О типе узла";
    mount(button);
  });
  appendNodeDeleteButton(wrap, project, node, button => {
    button.textContent = "Удалить узел";
    mount(button);
  });
  const openMenu = event => openNodeMenu(event, menu, showMenu);
  const showMenu = event => {
    if (menu.matches(":popover-open")) { menu.hidePopover(); return; }
    hideNodeWorkersPanel(true);
    menu.showPopover();
    const anchor = focusTarget().getBoundingClientRect();
    const rect = menu.getBoundingClientRect();
    const canvasLeft = document.getElementById("mindmap-viewport").getBoundingClientRect().left;
    const left = canvas ? (event.clientX || anchor.left)
      : anchor.left - rect.width - 6 >= canvasLeft ? anchor.left - rect.width - 6 : anchor.right + 6;
    const top = canvas ? (event.clientY || anchor.top) : anchor.top;
    menu.style.left = `${Math.max(8, Math.min(left, innerWidth - rect.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(top, innerHeight - rect.height - 8))}px`;
    menu.querySelector("button")?.focus({ preventScroll: true });
  };
  if (canvas) card.addEventListener("contextmenu", openMenu);
  else trigger.addEventListener("click", openMenu);
  menu.addEventListener("toggle", event => trigger.setAttribute("aria-expanded", String(event.newState === "open")));
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      menu.hidePopover();
      focusTarget().focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...menu.querySelectorAll("button")];
    const index = buttons.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  });
  actions.addEventListener("pointerdown", event => event.stopPropagation());
  actions.addEventListener("mousedown", event => event.stopPropagation());
  if (!canvas) actions.append(trigger);
  actions.append(menu);
  wrap.appendChild(actions);
}

function normalizeResearchImportance(importance) {
  return Math.max(1, Math.min(5, Number(importance) || 3));
}

function rqImportanceMin() {
  try {
    const raw = localStorage.getItem(
      `${RQ_IMPORTANCE_FILTER_KEY}:${state.project?.id || ""}`
    );
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 1 && n <= 5 ? n : 1;
  } catch {
    return 1;
  }
}

function setRqImportanceMin(min) {
  const clamped = Math.max(1, Math.min(5, Number(min) || 1));
  try {
    localStorage.setItem(
      `${RQ_IMPORTANCE_FILTER_KEY}:${state.project?.id || ""}`,
      String(clamped)
    );
  } catch {
    /* ignore */
  }
  return clamped;
}

function filterResearchQuestionsByImportance(questions, minImportance) {
  const min = normalizeResearchImportance(minImportance);
  return (questions || []).filter(
    (q) => normalizeResearchImportance(q.importance) >= min
  );
}

function sortResearchQuestionsByImportance(questions) {
  return [...(questions || [])].sort(
    (a, b) =>
      normalizeResearchImportance(b.importance) -
        normalizeResearchImportance(a.importance) ||
      String(a.question || "").localeCompare(String(b.question || ""), "ru")
  );
}

function importanceBadgeHtml(importance) {
  const n = normalizeResearchImportance(importance);
  return `<span class="method-question-importance" title="Важность ${n} из 5" aria-label="Важность ${n} из 5"><span class="method-question-importance-stars" aria-hidden="true">★</span><span class="method-question-importance-num">${n}</span></span>`;
}

function researchQuestionCardLabel(q, node) {
  if (q.card_title) return q.card_title;
  if (!q.card_id) return null;
  const board = getBoardForNode(state.project, node);
  const card = board && getBoardCard(board, q.card_id);
  return card?.title || null;
}

function researchQuestionCardSourceHtml(q, node) {
  const title = researchQuestionCardLabel(q, node);
  if (!q.card_id) {
    return `<p class="method-question-source method-question-source--missing">Эксперимент не привязан</p>`;
  }
  if (!title) {
    return `<p class="method-question-source method-question-source--missing">Эксперимент: карточка не найдена</p>`;
  }
  return `<p class="method-question-source">Эксперимент: <button type="button" class="method-question-card-link" data-card-id="${escapeHtml(q.card_id)}">${escapeHtml(title)}</button></p>`;
}

function renderMethodQuestionItem(q, node) {
  const narrative = researchQuestionNarrative(q);
  return `
    <article class="method-question-item" data-importance="${normalizeResearchImportance(q.importance)}">
      ${researchQuestionCardSourceHtml(q, node)}
      <div class="method-question-head">
        <p class="method-question-q">${escapeHtml(q.question)}</p>
        ${importanceBadgeHtml(q.importance)}
      </div>
      <p class="method-question-narrative">${escapeHtml(narrative || "Ответ пока не сформулирован.")}</p>
    </article>`;
}

function bindMethodQuestionsCardLinks(node) {
  const body = document.getElementById("method-questions-body");
  const board = getBoardForNode(state.project, node);
  if (!body || !board) return;
  body.querySelectorAll(".method-question-card-link").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const card = getBoardCard(board, btn.dataset.cardId);
      if (card) void openCardReport(card, board);
    });
  });
}

function renderMethodQuestionsToolbar(node, { totalCount, filteredCount, minImportance }) {
  const toolbar = document.getElementById("method-questions-toolbar");
  const chipsEl = toolbar?.querySelector(".method-questions-filter-chips");
  const countEl = document.getElementById("method-questions-filter-count");
  if (!toolbar || !chipsEl) return;

  if (!totalCount) {
    toolbar.classList.add("hidden");
    return;
  }

  toolbar.classList.remove("hidden");
  chipsEl.innerHTML = RQ_IMPORTANCE_FILTER_OPTIONS.map((opt) => {
    const active = opt.min === minImportance;
    return `<button type="button" class="method-questions-filter-chip${active ? " is-active" : ""}" data-min="${opt.min}" aria-pressed="${active ? "true" : "false"}" title="${escapeHtml(opt.title)}">${escapeHtml(opt.label)}</button>`;
  }).join("");

  if (countEl) {
    countEl.textContent =
      filteredCount === totalCount
        ? `${totalCount}`
        : `${filteredCount} / ${totalCount}`;
    countEl.title =
      filteredCount === totalCount
        ? `${totalCount} выводов`
        : `Показано ${filteredCount} из ${totalCount}`;
  }

  chipsEl.querySelectorAll(".method-questions-filter-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const min = setRqImportanceMin(Number(btn.dataset.min) || 1);
      renderMethodQuestionsBody(node, { minImportance: min });
    });
  });
}

function renderMethodQuestionsBody(node, { minImportance } = {}) {
  const body = document.getElementById("method-questions-body");
  const allQuestions = node.research_questions || [];
  const min = minImportance ?? rqImportanceMin();
  const questions = sortResearchQuestionsByImportance(
    filterResearchQuestionsByImportance(allQuestions, min)
  );

  renderMethodQuestionsToolbar(node, {
    totalCount: allQuestions.length,
    filteredCount: questions.length,
    minImportance: min,
  });

  if (!allQuestions.length) {
    body.innerHTML =
      '<p class="method-questions-empty">Пока нет выводов по экспериментам этого метода.</p>';
    document.getElementById("method-questions-toolbar")?.classList.add("hidden");
    return;
  }

  if (!questions.length) {
    body.innerHTML = `<p class="method-questions-empty method-questions-empty--filter">Нет выводов с важностью ≥ ${min}. <button type="button" class="method-questions-filter-reset" data-reset-min="1">Показать все</button></p>`;
    body.querySelector(".method-questions-filter-reset")?.addEventListener("click", () => {
      setRqImportanceMin(1);
      renderMethodQuestionsBody(node, { minImportance: 1 });
    });
    return;
  }

  const definite = questions.filter((q) => q.certainty === "definite");
  const tentative = questions.filter((q) => q.certainty !== "definite");
  const parts = [];
  if (definite.length) {
    parts.push(
      `<section class="method-questions-section method-questions-section--definite">
        <h3>${RESEARCH_CERTAINTY_LABELS.definite}</h3>
        ${definite.map((q) => renderMethodQuestionItem(q, node)).join("")}
      </section>`
    );
  }
  if (tentative.length) {
    parts.push(
      `<section class="method-questions-section method-questions-section--tentative">
        <h3>${RESEARCH_CERTAINTY_LABELS.tentative}</h3>
        ${tentative.map((q) => renderMethodQuestionItem(q, node)).join("")}
      </section>`
    );
  }
  body.innerHTML = parts.join("");
  bindMethodQuestionsCardLinks(node);
}

function resetMethodQuestionsEditMode() {
  document.getElementById("method-questions-body")?.classList.remove("hidden");
  document.getElementById("method-questions-edit")?.classList.add("hidden");
  document.getElementById("method-questions-toolbar")?.classList.remove("hidden");
  document.getElementById("btn-save-rq")?.classList.add("hidden");
  document
    .querySelector("#method-questions-modal .modal-panel--questions")
    ?.classList.remove("is-editing");
  const toggle = document.getElementById("btn-toggle-rq-edit");
  if (toggle) toggle.textContent = "Редактировать";
}

function updateAddResearchQuestionButton() {
  const addBtn = document.getElementById("btn-add-rq-row");
  if (addBtn) addBtn.disabled = false;
}

function buildResearchQuestionCardOptions(node, selectedId) {
  const board = getBoardForNode(state.project, node);
  const cards = board?.cards || [];
  const opts = ['<option value="">— не выбран —</option>'];
  for (const c of cards) {
    const sel = c.id === selectedId ? " selected" : "";
    opts.push(
      `<option value="${escapeHtml(c.id)}"${sel}>${escapeHtml(c.title)}</option>`
    );
  }
  return opts.join("");
}

const RQ_EDIT_CERTAINTY_LABELS = {
  definite: "Точный ответ",
  tentative: "Неточный / предварительный",
};

const RQ_EDIT_PENCIL_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;

const RQ_CERTAINTY_CHECK_SVG = `<svg viewBox="0 0 12 12" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" d="M2.4 6.2 4.8 8.6 9.6 3.4"/></svg>`;

const RQ_CERTAINTY_TENTATIVE_SVG = `<svg viewBox="0 0 12 12" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" d="M3.2 4.2h5.6M3.2 6h3.8M3.2 7.8h5.6"/></svg>`;

function rqCertaintyBadgeHtml(certainty) {
  const kind = certainty === "tentative" ? "tentative" : "definite";
  const label =
    kind === "definite" ? "Точный ответ" : "Предварительный вывод";
  const icon =
    kind === "definite" ? RQ_CERTAINTY_CHECK_SVG : RQ_CERTAINTY_TENTATIVE_SVG;
  return `<span class="method-rq-certainty-badge method-rq-certainty-badge--${kind}" title="${label}" aria-label="${label}">${icon}</span>`;
}

function syncRqRowCertaintyBadge(row) {
  const certainty = row.querySelector(".rq-certainty")?.value || "definite";
  const kind = certainty === "tentative" ? "tentative" : "definite";
  const label =
    kind === "definite" ? "Точный ответ" : "Предварительный вывод";
  const badge = row.querySelector(".method-rq-certainty-badge");
  if (!badge) return;
  badge.className = `method-rq-certainty-badge method-rq-certainty-badge--${kind}`;
  badge.title = label;
  badge.setAttribute("aria-label", label);
  badge.innerHTML =
    kind === "definite" ? RQ_CERTAINTY_CHECK_SVG : RQ_CERTAINTY_TENTATIVE_SVG;
}

function rqCardDisplayLabel(node, cardId) {
  if (!cardId) return "— не выбран —";
  const board = getBoardForNode(state.project, node);
  const card = board?.cards?.find((c) => c.id === cardId);
  return card?.title || "— не выбран —";
}

function rqFieldBlockHtml(label, displayText, inputHtml, placeholder) {
  const empty = !String(displayText || "").trim();
  return `
    <div class="method-rq-edit-field-block">
      <span class="method-rq-field-label">${label}</span>
      <div class="method-rq-field-value">
        <p class="rq-editable-display${empty ? " is-empty" : ""}" data-placeholder="${escapeHtml(placeholder)}" title="Двойной клик — редактировать">${escapeHtml(displayText)}</p>
        ${inputHtml}
        <span class="rq-edit-pencil" aria-hidden="true">${RQ_EDIT_PENCIL_SVG}</span>
      </div>
    </div>`;
}

function wireRqEditableText(block) {
  const display = block.querySelector(".rq-editable-display");
  const input = block.querySelector(".rq-editable-input");
  if (!display || !input) return;

  const readDisplay = () =>
    display.classList.contains("is-empty") ? "" : display.textContent;

  const syncDisplay = () => {
    const v = input.value.trim();
    display.textContent = v;
    display.classList.toggle("is-empty", !v);
  };

  const showEdit = (e) => {
    e.stopPropagation();
    input.value = readDisplay();
    display.classList.add("hidden");
    input.classList.remove("hidden");
    input.focus();
    if (input.select) input.select();
  };

  display.addEventListener("dblclick", showEdit);

  const commit = () => {
    syncDisplay();
    display.classList.remove("hidden");
    input.classList.add("hidden");
  };

  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      input.value = readDisplay();
      commit();
      return;
    }
    if (e.key === "Enter" && input.tagName !== "TEXTAREA") {
      e.preventDefault();
      input.blur();
    }
  });
}

function wireRqEditableSelect(block) {
  const display = block.querySelector(".rq-editable-display");
  const select = block.querySelector(".rq-editable-input");
  if (!display || !select) return;

  const syncDisplay = () => {
    const opt = select.options[select.selectedIndex];
    const label = opt?.textContent?.trim() || "";
    display.textContent = label;
    display.classList.toggle("is-empty", !label || label === "— не выбран —");
  };

  const showEdit = (e) => {
    e.stopPropagation();
    display.classList.add("hidden");
    select.classList.remove("hidden");
    select.focus();
  };

  display.addEventListener("dblclick", showEdit);

  const commit = () => {
    syncDisplay();
    display.classList.remove("hidden");
    select.classList.add("hidden");
  };

  select.addEventListener("change", commit);
  select.addEventListener("blur", commit);
  select.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      commit();
    }
  });
}

function setRqRowExpanded(row, open) {
  row.classList.toggle("is-expanded", open);
  row.querySelector(".method-rq-edit-details")?.classList.toggle("hidden", !open);
  const toggle = row.querySelector(".method-rq-edit-toggle");
  if (toggle) toggle.setAttribute("aria-expanded", String(open));
}

function bindResearchQuestionEditRow(row, node) {
  row.querySelector(".method-rq-edit-toggle")?.addEventListener("click", (e) => {
    e.stopPropagation();
    setRqRowExpanded(row, !row.classList.contains("is-expanded"));
  });

  row.querySelectorAll(".method-rq-edit-field-block").forEach((block) => {
    if (block.querySelector("select.rq-editable-input")) {
      wireRqEditableSelect(block);
    } else {
      wireRqEditableText(block);
    }
  });

  const certaintySelect = row.querySelector(".rq-certainty");
  certaintySelect?.addEventListener("change", () => syncRqRowCertaintyBadge(row));
  certaintySelect?.addEventListener("blur", () => syncRqRowCertaintyBadge(row));

  row.querySelector(".btn-remove-rq")?.addEventListener("click", (e) => {
    e.stopPropagation();
    row.remove();
    updateAddResearchQuestionButton();
  });
}

function createResearchQuestionEditRow(q, node, { expand = false } = {}) {
  const questionText = q.question || "";
  const narrativeText = q.narrative || "";
  const answerText = q.answer || "";
  const certainty = q.certainty || "definite";
  const importance = q.importance ?? 3;
  const cardLabel = rqCardDisplayLabel(node, q.card_id || "");

  const row = document.createElement("div");
  row.className = `method-rq-edit-row${expand ? " is-expanded" : ""}`;
  if (q.id) row.dataset.id = q.id;
  row.innerHTML = `
    <div class="method-rq-edit-summary">
      <button type="button" class="method-rq-edit-toggle" aria-expanded="${expand}" aria-label="Развернуть вопрос">
        <svg class="method-rq-chevron" viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M4.2 2.4 8.4 6 4.2 9.6 3.3 8.7 6.6 6 3.3 3.3z"/></svg>
      </button>
      ${rqCertaintyBadgeHtml(certainty)}
      ${rqFieldBlockHtml(
        "Вопрос",
        questionText,
        `<textarea class="rq-editable-input rq-question inline-edit-field hidden" rows="2" placeholder="Формулировка понятна без знания метрик…">${escapeHtml(questionText)}</textarea>`,
        "Вопрос (без жаргона: SFT, RL, diversity…)"
      )}
      <button type="button" class="btn btn-danger btn-remove-rq" aria-label="Удалить вопрос">×</button>
    </div>
    <div class="method-rq-edit-details${expand ? "" : " hidden"}">
      ${rqFieldBlockHtml(
        "Эксперимент (карточка канбана)",
        cardLabel,
        `<select class="rq-editable-input rq-card-id inline-edit-field hidden">${buildResearchQuestionCardOptions(node, q.card_id || "")}</select>`,
        "— не выбран —"
      )}
      ${rqFieldBlockHtml(
        "Ответ (человеческим языком)",
        narrativeText,
        `<textarea class="rq-editable-input rq-narrative inline-edit-field hidden" rows="3" placeholder="Развёрнутый ответ без жаргона и сырых цифр…">${escapeHtml(narrativeText)}</textarea>`,
        "Развёрнутый ответ…"
      )}
      ${rqFieldBlockHtml(
        "Заметка (техническая, не показывается)",
        answerText,
        `<textarea class="rq-editable-input rq-answer inline-edit-field hidden" rows="2" placeholder="mean diversity 2.02 vs 1.46…">${escapeHtml(answerText)}</textarea>`,
        "Техническая заметка…"
      )}
      <div class="method-rq-edit-meta">
        ${rqFieldBlockHtml(
          "Тип ответа",
          RQ_EDIT_CERTAINTY_LABELS[certainty] || RQ_EDIT_CERTAINTY_LABELS.definite,
          `<select class="rq-editable-input rq-certainty inline-edit-field hidden">
            <option value="definite"${certainty === "definite" ? " selected" : ""}>Точный ответ</option>
            <option value="tentative"${certainty === "tentative" ? " selected" : ""}>Неточный / предварительный</option>
          </select>`,
          "Точный ответ"
        )}
        ${rqFieldBlockHtml(
          "Важность (1–5)",
          String(importance),
          `<select class="rq-editable-input rq-importance inline-edit-field hidden">
            ${[1, 2, 3, 4, 5]
              .map(
                (n) =>
                  `<option value="${n}"${importance === n ? " selected" : ""}>${n}</option>`
              )
              .join("")}
          </select>`,
          "3"
        )}
      </div>
    </div>`;

  bindResearchQuestionEditRow(row, node);
  return row;
}

function renderMethodQuestionsEdit(node) {
  const edit = document.getElementById("method-questions-edit");
  if (!edit) return;
  edit.innerHTML = `
    <p class="method-questions-edit-hint">▶ развернуть детали · двойной клик — редактировать поле</p>
    <div id="method-rq-edit-list" class="method-rq-edit-list"></div>
    <button type="button" id="btn-add-rq-row" class="btn">+ Вопрос</button>`;
  const list = edit.querySelector("#method-rq-edit-list");
  for (const q of node.research_questions || []) {
    list.appendChild(createResearchQuestionEditRow(q, node));
  }
  edit.querySelector("#btn-add-rq-row").addEventListener("click", () => {
    list.appendChild(
      createResearchQuestionEditRow(
        {
          question: "",
          narrative: "",
          answer: "",
          certainty: "definite",
          importance: 3,
          card_id: "",
        },
        node,
        { expand: true }
      )
    );
    updateAddResearchQuestionButton();
  });
  updateAddResearchQuestionButton();
}

function collectResearchQuestionsFromEdit() {
  const rows = document.querySelectorAll(
    "#method-questions-edit .method-rq-edit-row"
  );
  return Array.from(rows)
    .map((row, i) => ({
      id: row.dataset.id || `rq-${Date.now()}-${i}`,
      question: row.querySelector(".rq-question")?.value.trim() || "",
      narrative: row.querySelector(".rq-narrative")?.value.trim() || "",
      answer: row.querySelector(".rq-answer")?.value.trim() || "",
      certainty: row.querySelector(".rq-certainty")?.value || "definite",
      importance: Number(row.querySelector(".rq-importance")?.value) || 3,
      card_id: row.querySelector(".rq-card-id")?.value.trim() || null,
    }))
    .filter((q) => q.question);
}

function toggleMethodQuestionsEdit() {
  const body = document.getElementById("method-questions-body");
  const edit = document.getElementById("method-questions-edit");
  const saveBtn = document.getElementById("btn-save-rq");
  const toggle = document.getElementById("btn-toggle-rq-edit");
  const editing = !edit.classList.contains("hidden");
  if (editing) {
    resetMethodQuestionsEditMode();
    return;
  }
  const node = state.project?.nodes.find((n) => n.id === state.questionsNodeId);
  if (!node) return;
  renderMethodQuestionsEdit(node);
  body.classList.add("hidden");
  edit.classList.remove("hidden");
  document.getElementById("method-questions-toolbar")?.classList.add("hidden");
  saveBtn.classList.remove("hidden");
  document
    .querySelector("#method-questions-modal .modal-panel--questions")
    ?.classList.add("is-editing");
  toggle.textContent = "Отмена";
}

async function saveMethodQuestions() {
  if (!state.questionsNodeId) return;
  const active = document.activeElement;
  if (active?.closest("#method-questions-edit")) active.blur();
  const questions = collectResearchQuestionsFromEdit();
  const updated = await patchNodeFields(state.questionsNodeId, {
    research_questions: questions,
  });
  if (!updated) return;
  resetMethodQuestionsEditMode();
  renderMethodQuestionsBody(updated);
}

function openMethodQuestionsModal(node) {
  document.getElementById("kanban-modal").inert = true;
  state.questionsNodeId = node.id;
  resetMethodQuestionsEditMode();
  document.getElementById("method-questions-title").textContent = node.title;
  renderMethodQuestionsBody(node);
  showModal("method-questions-modal");
  document.querySelector("#method-questions-modal .modal-close").focus({preventScroll: true});
}

function groupKanbanBoard(project, group) {
  const members = new Set(group.nodes);
  const methods = new Map();
  const columns = new Map();
  const cards = [];
  for (const node of project.nodes) {
    if (!members.has(node.id) || node.node_type !== "method") continue;
    const board = getBoardForNode(project, node);
    if (!board || methods.has(board.id)) continue;
    methods.set(board.id, node);
    for (const col of board.columns) columns.set(col.id, col);
    for (const card of board.cards) {
      cards.push({ ...card, id: "group-card-" + cards.length, groupSource: { node, board, card } });
    }
  }
  return { id: "group-" + group.id, methods, columns: [...columns.values()], cards };
}

function openKanbanModal(node, board = getBoardForNode(state.project, node)) {
  const filters = document.getElementById("kanban-board-filters");
  if (filters.matches(":popover-open")) filters.hidePopover();
  if (!board) return;
  state.kanbanNodeId = board.methods ? null : node.id;
  const title = document.getElementById("kanban-node-title-display");
  title.toggleAttribute("inert", !!board.methods);

  resetBoardView();
  state.kanbanSelectedTags = loadKanbanSelectedTags(state.project?.id, board.id);
  state.kanbanDateFilter = loadKanbanDateFilter(state.project?.id, board.id);
  state.kanbanFavoritesOnly = loadKanbanFavoritesFilter(state.project?.id, board.id);

  document.getElementById("kanban-modal-type").textContent =
    board.methods ? "Группа" : TYPE_LABELS[node.node_type];
  fillKanbanNodeMeta(node);

  const hint = document.getElementById("kanban-modal-hint");
  if (hint) hint.textContent = board.methods ? "Нажмите на название метода, чтобы открыть его доску" : isHubMode()
    ? "Только просмотр · ↗ — отчёт · фильтр"
    : "⠿ — перетащить · булавка — закрепить сверху · + — новая карточка · двойной клик — правка · ↗ — отчёт";
  renderActiveKanbanView(board, node);
  showModal("kanban-modal");
}

function renderActiveKanbanView(board, node) {
  renderKanbanBoardFilters(state.project, board);
  renderKanbanBoard(board);
}

function getBoardCard(board, cardId) {
  return board.cards.find((c) => c.id === cardId);
}

function fillCardDisplay(cardEl, card) {
  const titleEl = cardEl.querySelector(".card-title-display");
  const descEl = cardEl.querySelector(".card-desc-display");
  renderInlineDisplay(titleEl, card.title, "");
  syncCardDescConclusionClass(descEl, card.column_id);
  renderCardDescDisplay(descEl, card.description, card.column_id);
  syncKanbanCardTodoProgress(cardEl, card);
}

async function persistCard(board, cardId, fields, opts = {}) {
  const { rerenderKanban = false, refreshMapStats = false } = opts;
  setStatus("Сохранение…");
  try {
    // Partial PATCH only — do not re-send depends_on/tags/etc. unless the
    // caller changed them. Re-posting existing dependencies fails when the board
    // already has cycles (common after manual deps), blocking tag edits.
    const payload = { ...fields };
    await KoiApi.patchCard(boardWriteProjectId(board), board.id, cardId, payload);
    state.project = await reloadProjectView();
    syncLabProject(state.project);
    setStatus("Сохранено в project.md");
    if (rerenderKanban) {
      const node = state.project.nodes.find((n) => n.id === state.kanbanNodeId);
      if (node?.board_id) {
        renderActiveKanbanView(state.project.boards[node.board_id], node);
      }
    }
    const activityTouched = "description" in fields || "column_id" in fields;
    if (refreshMapStats || activityTouched) {
      refreshKanbanActivityForProject(state.project.id);
    }
    const b = state.project.boards[board.id];
    return getBoardCard(b, cardId) || null;
  } catch (err) {
    setStatus(err.message, true);
    return null;
  }
}

async function moveCardToColumn(board, cardId, targetColumnId, context = {}) {
  const card = board.cards.find((c) => c.id === cardId);
  if (!card || card.column_id === targetColumnId) return;
  if (context.project) state.project = context.project;
  if (context.node) state.kanbanNodeId = context.node.id;
  await persistCard(
    board,
    cardId,
    { column_id: targetColumnId },
    { rerenderKanban: true, refreshMapStats: true }
  );
}

function setupKanbanDragDrop(boardEl, board, context = {}) {
  const clearDragOver = () => {
    boardEl.querySelectorAll(".kanban-col-body.drag-over").forEach((el) => {
      el.classList.remove("drag-over");
    });
  };

  boardEl.querySelectorAll(".kanban-card").forEach((cardEl) => {
    const handle = cardEl.querySelector(".card-drag-handle");
    if (!handle) return;

    if (context.variant === "modal") {
      cardEl.draggable = true;
      cardEl.addEventListener("mousedown", e => {
        cardEl.draggable = !e.target.closest("button, a, input, textarea, select, [contenteditable=true]");
      });
    }
    cardEl.addEventListener("dragstart", (e) => {
      cardEl.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("application/x-koi-card", cardEl.dataset.cardId);
      e.dataTransfer.setData("text/plain", cardEl.dataset.cardId);
    });

    cardEl.addEventListener("dragend", () => {
      cardEl.classList.remove("dragging");
      clearDragOver();
    });
  });

  boardEl.querySelectorAll(".kanban-col-body").forEach((colBody) => {
    colBody.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      clearDragOver();
      colBody.classList.add("drag-over");
    });

    colBody.addEventListener("dragleave", (e) => {
      if (!colBody.contains(e.relatedTarget)) {
        colBody.classList.remove("drag-over");
      }
    });

    colBody.addEventListener("drop", async (e) => {
      e.preventDefault();
      colBody.classList.remove("drag-over");
      const columnId = colBody.closest(".kanban-col")?.dataset.col;
      const cardId =
        e.dataTransfer.getData("application/x-koi-card") ||
        e.dataTransfer.getData("text/plain");
      if (!cardId || !columnId) return;
      await moveCardToColumn(board, cardId, columnId, context);
    });
  });
}

function bindKanbanCardInline(cardEl, board, card) {
  const cardId = card.id;
  const titleDisplay = cardEl.querySelector(".card-title-display");
  const titleInput = cardEl.querySelector(".card-title-input");
  const descDisplay = cardEl.querySelector(".card-desc-display");
  const descInput = cardEl.querySelector(".card-desc-input");

  const currentBoard = () => state.project.boards[board.id] || board;
  const getCard = () => getBoardCard(currentBoard(), cardId) || card;

  fillCardDisplay(cardEl, getCard());

  const saveFields = async (fields) => {
    const c = getCard();
    const updated = await persistCard(
      board,
      cardId,
      {
        title: fields.title ?? c.title,
        description: fields.description ?? c.description ?? "",
        column_id: fields.column_id ?? c.column_id,
      },
      { rerenderKanban: false, refreshMapStats: false }
    );
    return updated;
  };

  wireInlineEdit({
    display: titleDisplay,
    input: titleInput,
    getValue: () => getCard().title,
    setDisplay: (v) => renderInlineDisplay(titleDisplay, v, ""),
    onCommit: async (title) => {
      const c = getCard();
      const updated = await saveFields({
        title,
        description: c.description ?? "",
        column_id: c.column_id,
      });
      if (updated) void refreshReportFilenameIfOpen(cardId);
      return updated?.title ?? null;
    },
  });

  wireInlineEdit({
    display: descDisplay,
    input: descInput,
    getValue: () => getCard().description ?? "",
    setDisplay: (v) => {
      const c = getCard();
      syncCardDescConclusionClass(descDisplay, c.column_id);
      renderCardDescDisplay(descDisplay, v, c.column_id);
    },
    onCommit: async (description) => {
      const c = getCard();
      const updated = await saveFields({
        title: c.title,
        description,
        column_id: c.column_id,
      });
      if (updated) syncKanbanCardTodoProgress(cardEl, updated);
      return updated?.description ?? null;
    },
  });
}

async function copyCardReportPath(card, board) {
  if (!state.project) return;
  try {
    const data = await KoiApi.getCardReportPath(
      boardWriteProjectId(board),
      board.id,
      card.id
    );
    const path = data.repo_path || data.koi_path || data.relative_path;
    await navigator.clipboard.writeText(path);
  } catch {
    /* silent — no status hint for copy */
  }
}

function bindKanbanCardEvents(boardEl, board, context = {}) {
  if (isHubMode()) {
    boardEl.querySelectorAll(".kanban-card").forEach((cardEl) => {
      const cardId = cardEl.dataset.cardId;
      cardEl.querySelector(".card-expand-report")?.addEventListener("click", (e) => {
        e.stopPropagation();
        if (context.project) state.project = context.project;
        if (context.node) state.kanbanNodeId = context.node.id;
        const c =
          getBoardCard(state.project.boards[board.id] || board, cardId) ||
          board.cards.find((item) => item.id === cardId);
        void openCardReport(c, board);
      });
    });
    return;
  }
  boardEl.querySelectorAll(".kanban-card").forEach((cardEl) => {
    const cardId = cardEl.dataset.cardId;
    const card = board.cards.find((c) => c.id === cardId);
    if (!card) return;

    if (agentEditingTree(boardWriteProjectId(board), board.id, cardId)) {
      cardEl.classList.add("is-agent-editing");
      const notice = document.createElement("span");
      notice.className = "agent-edit-note";
      notice.textContent = agentReadOnlyText;
      cardEl.append(notice);
      for (const label of cardEl.querySelectorAll(".inline-edit-text")) {
        label.removeAttribute("title");
        if (label.classList.contains("is-empty")) label.dataset.placeholder = "";
      }
      cardEl.querySelector(".card-drag-handle")?.remove();
      for (const control of cardEl.querySelectorAll(".card-delete, .card-pin, .card-favorite, .card-tags button")) control.disabled = true;
      cardEl.querySelector(".card-expand-report").onclick = () => openCardReport(card, board);
      cardEl.querySelector(".card-copy-path")?.addEventListener("click", () => copyCardReportPath(card, board));
      return;
    }
    bindKanbanCardInline(cardEl, board, card);

    bindCardTagsContainer(
      cardEl.querySelector(".card-tags"),
      board,
      () => getBoardCard(state.project.boards[board.id] || board, cardId) || card,
      { rerenderKanban: true }
    );

    cardEl.querySelector(".card-pin")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const c =
        getBoardCard(state.project.boards[board.id] || board, cardId) || card;
      void persistCard(
        board,
        cardId,
        { pinned: !cardIsPinned(c) },
        { rerenderKanban: true }
      );
    });

    cardEl.querySelector(".card-favorite")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const button = e.currentTarget;
      button.disabled = true;
      const c = getBoardCard(state.project.boards[board.id] || board, cardId) || card;
      await persistCard(board, cardId, { favorite: !c.favorite }, { rerenderKanban: true });
      button.disabled = false;
      (boardEl.querySelector(`.kanban-card[data-card-id="${cardId}"] .card-favorite`) ||
        document.getElementById("kanban-filters-toggle"))?.focus({ preventScroll: true });
    });

    cardEl.querySelector(".card-copy-path")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const c =
        getBoardCard(state.project.boards[board.id] || board, cardId) || card;
      void copyCardReportPath(c, board);
    });

    cardEl.querySelector(".card-expand-report")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (context.project) state.project = context.project;
      if (context.node) state.kanbanNodeId = context.node.id;
      const c =
        getBoardCard(state.project.boards[board.id] || board, cardId) || card;
      void openCardReport(c, board);
    });

    cardEl.querySelector(".card-delete")?.addEventListener("click", async () => {
      if (state.reportCardId === cardId) closeCardReport();
      if (!confirm("Удалить карточку?")) return;
      setStatus("Удаление…");
      try {
        await KoiApi.deleteCard(boardWriteProjectId(board), board.id, cardId);
        state.project = await reloadProjectView();
        syncLabProject(state.project);
        setStatus("Сохранено в project.md");
        const node = state.project.nodes.find((n) => n.id === state.kanbanNodeId);
        if (node?.board_id) renderKanbanBoard(state.project.boards[node.board_id]);
        if (state.kanbanNodeId) refreshKanbanBelowForNode(state.kanbanNodeId);
        refreshMapKanbansForProject(state.project.id);
      } catch (err) {
        setStatus(err.message, true);
      }
    });
  });

  setupKanbanDragDrop(boardEl, board, context);
}

const CARD_TAG_NAME_RE = /^[a-zA-Z0-9_-]+$/;

function cardTagHue(tag) {
  let hash = 0;
  const s = String(tag || "").toLowerCase();
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return hash % 360;
}

function cardTagHueStyle(tag) {
  const node = state.project?.nodes?.find(n => n.id === state.kanbanNodeId);
  const board = node?.board_id ? state.project?.boards?.[node.board_id] : null;
  const colors = state.project?.card_tag_colors_by_project?.[boardWriteProjectId(board)] || state.project?.card_tag_colors;
  const color = colors?.[String(tag).toLowerCase()];
  return `--tag-h:${cardTagHue(tag)};--tag-color:${/^#[0-9a-f]{6}$/i.test(color || "") ? color : defaultTagColor(tag)}`;
}

function isKanbanModalOpen() {
  return !document.getElementById("kanban-modal")?.classList.contains("hidden");
}

function normalizeCardTagName(raw) {
  return validateCardTagName(raw).tag;
}

function validateCardTagName(raw) {
  const t = String(raw || "").trim();
  if (!t) {
    return { tag: null, error: "Введите название тега" };
  }
  if (!CARD_TAG_NAME_RE.test(t)) {
    return {
      tag: null,
      error: "Недопустимый формат: только латиница, цифры, дефис и подчёркивание (например gpu, sft_v2)",
    };
  }
  return { tag: t, error: null };
}

function setCardTagPopoverError(pop, message) {
  if (!pop) return;
  let el = pop.querySelector(".card-tag-popover-error");
  const input = pop.querySelector(".card-tag-popover-input");
  if (!message) {
    el?.remove();
    input?.classList.remove("is-invalid");
    return;
  }
  if (!el) {
    el = document.createElement("p");
    el.className = "card-tag-popover-error";
    el.setAttribute("role", "alert");
    pop.querySelector(".card-tag-popover-new")?.after(el);
  }
  el.textContent = message;
  input?.classList.add("is-invalid");
  input?.focus();
}

function collectCardTagVocabulary(add, tags) {
  (tags || []).forEach((tag) => {
    const norm = normalizeCardTagName(tag);
    if (!norm) return;
    const key = norm.toLowerCase();
    if (!add.seen.has(key)) add.seen.set(key, norm);
  });
}

function boardCardTagVocabulary(board) {
  const seen = new Map();
  const add = { seen };
  (board?.cards || []).forEach((card) => collectCardTagVocabulary(add, card.tags));
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "ru"));
}

/** Tags on this board plus project-level suggestions (not other boards). */
function boardCardTagSuggestions(board, project) {
  const seen = new Map();
  const add = { seen };
  (board?.cards || []).forEach((card) => collectCardTagVocabulary(add, card.tags));
  (project?.card_tags || []).forEach((tag) => collectCardTagVocabulary(add, [tag]));
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "ru"));
}

const KANBAN_TAG_FILTER_KEY = "koi-kanban-selected-tags";
const KANBAN_DATE_FILTER_KEY = "koi-kanban-date-filter";
const KANBAN_DATE_FILTER_OPTIONS = [
  { id: "all", label: "За всё время" },
  { id: "1d", label: "Последние сутки" },
  { id: "7d", label: "Последние 7 дней" },
  { id: "30d", label: "Последние 30 дней" },
  { id: "unknown", label: "Без даты" },
];

function kanbanTagFilterStorageKey(projectId, boardId) {
  return `${KANBAN_TAG_FILTER_KEY}:${projectId || ""}:${boardId || ""}`;
}

function kanbanDateFilterStorageKey(projectId, boardId) {
  return `${KANBAN_DATE_FILTER_KEY}:${projectId || ""}:${boardId || ""}`;
}

function loadKanbanSelectedTags(projectId, boardId) {
  try {
    const raw = localStorage.getItem(kanbanTagFilterStorageKey(projectId, boardId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map((t) => String(t).toLowerCase()) : [];
  } catch {
    return [];
  }
}

function saveKanbanSelectedTags(projectId, boardId, selected) {
  try {
    localStorage.setItem(
      kanbanTagFilterStorageKey(projectId, boardId),
      JSON.stringify(selected.map((t) => String(t).toLowerCase()))
    );
  } catch {
    /* ignore quota */
  }
}

function loadKanbanDateFilter(projectId, boardId) {
  try {
    const raw = localStorage.getItem(kanbanDateFilterStorageKey(projectId, boardId)) || "all";
    return KANBAN_DATE_FILTER_OPTIONS.some((o) => o.id === raw) ? raw : "all";
  } catch {
    return "all";
  }
}

function saveKanbanDateFilter(projectId, boardId, windowId) {
  try {
    const key = kanbanDateFilterStorageKey(projectId, boardId);
    const value = KANBAN_DATE_FILTER_OPTIONS.some((o) => o.id === windowId) ? windowId : "all";
    if (value === "all") localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* ignore quota */
  }
}

function reconcileKanbanSelectedTags(board, project = state.project) {
  const vocab = boardCardTagSuggestions(board, project);
  const allowed = new Set(vocab.map((t) => t.toLowerCase()));
  const selected = (state.kanbanSelectedTags || []).filter((t) => allowed.has(t));
  if (selected.length !== (state.kanbanSelectedTags || []).length) {
    state.kanbanSelectedTags = selected;
    if (state.project?.id && board?.id) {
      saveKanbanSelectedTags(state.project.id, board.id, selected);
    }
  }
  return selected;
}

function loadKanbanFavoritesFilter(projectId, boardId) {
  try {
    return localStorage.getItem(`koi-kanban-favorites:${projectId}:${boardId}`) === "true";
  } catch { return false; }
}

function saveKanbanFavoritesFilter(projectId, boardId, enabled) {
  try {
    const key = `koi-kanban-favorites:${projectId}:${boardId}`;
    if (enabled) localStorage.setItem(key, "true");
    else localStorage.removeItem(key);
  } catch { /* ignore quota */ }
}

const boardView = {};
function resetBoardView() {
  Object.assign(boardView, { mode: "normal", method: "", methodSort: "", query: "", column: "", cards: new Map(), tasks: new Map(), reports: new Map() });
  document.querySelector("#kb-find input").value = "";
}

function hasActiveKanbanFilters() {
  if (boardView.query || boardView.column || boardView.method || boardView.methodSort) return true;
  return Boolean(
    state.kanbanFavoritesOnly ||
    (state.kanbanDateFilter && state.kanbanDateFilter !== "all") ||
      (state.kanbanSelectedTags || []).length
  );
}

function parseCardTimestamp(raw) {
  if (!raw) return null;
  const stamp = String(raw).trim();
  if (!stamp) return null;
  const ms = Date.parse(stamp);
  return Number.isFinite(ms) ? ms : null;
}

function cardActivityTimestamp(card) {
  return parseCardTimestamp(card?.updated_at) ?? parseCardTimestamp(card?.created_at);
}

function cardWithinDateWindow(card, windowId) {
  if (!windowId || windowId === "all") return true;
  const ts = cardActivityTimestamp(card);
  if (windowId === "unknown") return ts == null;
  if (ts == null) return false;
  const now = Date.now();
  const days = parseInt(windowId, 10);
  if (!days) return true;
  return ts >= now - days * 24 * 60 * 60 * 1000;
}

function formatCardAbsoluteTime(raw) {
  const ms = parseCardTimestamp(raw);
  if (ms == null) return "";
  try {
    return new Intl.DateTimeFormat(document.documentElement.lang || "ru", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ms));
  } catch {
    return String(raw);
  }
}

function kanbanCardTimeHtml(card) {
  const updated = card?.updated_at || "";
  const created = card?.created_at || "";
  const primary = parseCardTimestamp(updated) == null ? created : updated;
  if (parseCardTimestamp(primary) == null) {
    return `<span class="kanban-card-time">${document.documentElement.lang === "en" ? "No date" : "Без даты"}</span>`;
  }
  const absUpdated = formatCardAbsoluteTime(updated);
  const absCreated = formatCardAbsoluteTime(created);
  const english = document.documentElement.lang === "en";
  const tipParts = [];
  if (absCreated) tipParts.push(`${english ? "Created" : "создана"} ${absCreated}`);
  if (absUpdated) tipParts.push(`${english ? "Updated" : "изменена"} ${absUpdated}`);
  const label = new Date(primary).toLocaleString(english ? "en-GB" : "ru-RU", {
    day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit"
  });
  return `<time class="kanban-card-time" datetime="${escapeHtml(primary)}" title="${escapeHtml(tipParts.join(" · ") || label)}">${escapeHtml(label)}</time>`;
}

function cardMatchesKanbanTagFilter(card, selectedTags) {
  if (!selectedTags?.length) return true;
  const cardTags = (card.tags || []).map((t) => String(t).toLowerCase());
  return selectedTags.some((f) => cardTags.includes(f));
}

function cardMatchesKanbanFilters(card, selectedTags = state.kanbanSelectedTags) {
  if (card.groupSource && boardView.method && card.groupSource.node.id !== boardView.method) return false;
  if (state.kanbanFavoritesOnly && (card.column_id !== "done" || !card.favorite)) return false;
  if (!cardMatchesKanbanTagFilter(card, selectedTags)) return false;
  if (!cardWithinDateWindow(card, state.kanbanDateFilter || "all")) return false;
  return true;
}

function kanbanTagFilterChipHtml(tag, isEnabled) {
  const activeClass = isEnabled ? " is-active" : "";
  const pressed = isEnabled ? "true" : "false";
  return `<button type="button" class="kanban-tag-filter-chip card-tag--hue${activeClass}" data-tag="${escapeHtml(tag)}" aria-pressed="${pressed}" title="${escapeHtml(tag)} — ${isEnabled ? "снять фильтр" : "показать карточки с тегом"}">
    <span class="kanban-tag-filter-dot" aria-hidden="true"></span>
    <span class="kanban-tag-filter-label">${escapeHtml(tag)}</span>
  </button>`;
}

function renderKanbanDateFilter(project, board) {
  const el = document.getElementById("kanban-date-filter");
  if (!el) return;
  el.innerHTML = KANBAN_DATE_FILTER_OPTIONS.map(opt => `<option value="${opt.id}">${opt.label}</option>`).join("");
  el.value = state.kanbanDateFilter || "all";
  el.onchange = () => {
    state.kanbanDateFilter = el.value;
    saveKanbanDateFilter(project.id, board.id, el.value);
    rerenderKanbanAfterFilters(board);
  };
}

function syncKanbanFilterChrome(project, board) {
  const clearBtn = document.getElementById("kanban-filters-clear");
  const active = hasActiveKanbanFilters();
  const count = Number(!!boardView.method) + Number(!!boardView.methodSort) + Number(!!boardView.query) + Number(!!boardView.column && !state.kanbanFavoritesOnly) + Number(state.kanbanFavoritesOnly) + (state.kanbanDateFilter && state.kanbanDateFilter !== "all" ? 1 : 0) + (state.kanbanSelectedTags || []).length;
  const badge = document.getElementById("kanban-filter-count");
  badge.hidden = !count; badge.textContent = String(count);
  document.getElementById("kanban-filters-toggle").classList.toggle("is-filtering", active);
  clearBtn.disabled = !active;
  document.getElementById("kanban-board-filters")?.classList.toggle("is-filtering", active);
  clearBtn.onclick = () => {
    const node = state.project?.nodes?.find((n) => n.id === state.kanbanNodeId);
    const b = node ? getBoardForNode(state.project, node) : board;
    if (!b) return;
    boardView.method = boardView.methodSort = boardView.query = boardView.column = "";
    document.querySelector("#kb-find input").value = "";
    state.kanbanDateFilter = "all";
    state.kanbanFavoritesOnly = false;
    state.kanbanSelectedTags = [];
    const pid = state.project.id;
    if (pid && b.id) {
      saveKanbanDateFilter(pid, b.id, "all");
      saveKanbanFavoritesFilter(pid, b.id, false);
      saveKanbanSelectedTags(pid, b.id, []);
    }
    rerenderKanbanAfterFilters(b);
  };
}

function renderKanbanTagFilter(project, board) {
  const el = document.getElementById("kanban-tag-filter");
  if (!el) return;

  const finder = document.getElementById("kb-find");
  const tags = boardCardTagSuggestions(board, project);
  const order = project.card_tags || [];
  const mode = tagSortMode(finder, () => renderKanbanTagFilter(project,board));
  tags.sort((a,b) => tagOrder(mode, a,b,order));
  finder.oninput = () => renderKanbanTagFilter(project, board);
  const active = document.getElementById("kb-active");
  const selected = reconcileKanbanSelectedTags(board);
  active.innerHTML = tags.filter(t => selected.includes(t.toLowerCase())).map(t =>
    kanbanTagFilterChipHtml(t,true).replace("</button>", " ×</button>")).join("");
  for (const chip of active.querySelectorAll("[data-tag]")) chip.style.cssText = cardTagHueStyle(chip.dataset.tag);
  active.onclick = e => toggleBoardTag(board, e.target.closest("button")?.dataset.tag);
  if (!tags.length) {
    el.classList.add("hidden");
    el.innerHTML = "";
    return;
  }

  const chips = tags.filter(t => t.toLowerCase().includes(finder.querySelector("input").value.trim().toLowerCase()))
    .map((t) => kanbanTagFilterChipHtml(t, selected.includes(t.toLowerCase())))
    .join("");

  el.classList.remove("hidden");
  el.innerHTML = `
    <div class="kanban-tag-filter-row">

      <div class="kanban-tag-filter-chips" role="group" aria-label="Фильтр по тегам">${chips}</div>
    </div>`;

  for (const chip of el.querySelectorAll("[data-tag]")) chip.style.cssText = cardTagHueStyle(chip.dataset.tag);
  el.onclick = e => toggleBoardTag(board, e.target.closest("button")?.dataset.tag);
}

function initKanbanHeaderPopovers() {
  document.addEventListener("pointerdown", event => {
    if (!event.target.closest(".kb-inline-tags, #kanban-board .card-tag-add")) closeBoardTagEditor();
  }, true);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !document.querySelector("#kanban-board .kb-inline-tags")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeBoardTagEditor(true);
  }, true);
  {
    const popupId = "kanban-board-filters", triggerId = "kanban-filters-toggle";
    const popup = document.getElementById(popupId), trigger = document.getElementById(triggerId);
    popup.addEventListener("beforetoggle", event => {
      if (event.newState !== "open") return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(290, innerWidth - 24);
      popup.style.width = `${width}px`;
      popup.style.left = `${Math.max(12, Math.min(innerWidth - width - 12, rect.left))}px`;
      popup.style.top = `${Math.min(rect.bottom + 8, innerHeight - 80)}px`;
      popup.style.maxHeight = `${Math.min(530, Math.max(60, innerHeight - rect.bottom - 24))}px`;
    });
    trigger.setAttribute("aria-controls", popupId);
    trigger.setAttribute("aria-expanded", "false");
    popup.addEventListener("toggle", event => {
      trigger.setAttribute("aria-expanded", String(event.newState === "open"));
      if (event.newState === "open") popup.querySelector('button:not(.hidden):not([hidden]):not(:disabled),input:not([hidden])')?.focus({preventScroll: true});
    });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !popup.matches(":popover-open")) return;
      event.preventDefault(); event.stopImmediatePropagation(); popup.hidePopover(); trigger.focus();
    }, true);
  }
}

function renderKanbanBoardFilters(project, board) {
  const manager = document.getElementById("kb-tags");
  manager.hidden = !!board.methods || isHubMode() || !boardWriteProjectId(board);
  const method = document.getElementById("kb-method");
  const sort = document.getElementById("kb-method-sort");
  method.parentElement.hidden = sort.parentElement.hidden = !board.methods;
  if (board.methods) {
    method.replaceChildren(new Option("Все методы", ""));
    for (const node of board.methods.values()) method.add(new Option(node.title, node.id));
    method.value = boardView.method;
    sort.value = boardView.methodSort;
    method.onchange = () => { boardView.method = method.value; rerenderKanbanAfterFilters(board); };
    sort.onchange = () => { boardView.methodSort = sort.value; rerenderKanbanAfterFilters(board); };
  }
  manager.onclick = () => openTagSettings(board);
  for (const button of document.querySelectorAll("#kb-views button")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === boardView.mode));
    button.onclick = () => {
      boardView.mode = button.dataset.view;
      boardView.cards.clear();
      boardView.tasks.clear();
      rerenderKanbanAfterFilters(board);
    };
  }
  const query = document.getElementById("kb-query");
  if (query.value.trim() !== boardView.query) query.value = boardView.query;
  query.oninput = () => {
    boardView.query = query.value.trim();
    syncKanbanFilterChrome(project, board);
    searchBoard(board);
  };
  const column = document.getElementById("kb-column");
  column.innerHTML = '<option value="">Все столбцы</option>' + board.columns.map(c =>
    `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`).join("");
  column.disabled = state.kanbanFavoritesOnly;
  column.value = column.disabled ? "done" : boardView.column;
  column.onchange = () => { boardView.column = column.value; rerenderKanbanAfterFilters(board); };
  const focused = document.activeElement;
  const tag = focused?.dataset.tag;
  renderKanbanDateFilter(project, board);
  const favorites = document.getElementById("kanban-favorites-filter");
  favorites.checked = state.kanbanFavoritesOnly;
  favorites.onchange = () => {
    state.kanbanFavoritesOnly = favorites.checked;
    saveKanbanFavoritesFilter(project.id, board.id, state.kanbanFavoritesOnly);
    rerenderKanbanAfterFilters(board);
  };
  renderKanbanTagFilter(project, board);
  syncKanbanFilterChrome(project, board);
  if (tag) [...document.querySelectorAll('#kanban-board-filters button')]
    .find(button => button.dataset.tag === tag)?.focus({preventScroll: true});
}

function toggleBoardTag(board, tag) {
  if (!tag) return;
  const key = tag.toLowerCase();
  const tags = state.kanbanSelectedTags;
  if (tags.includes(key)) tags.splice(tags.indexOf(key), 1);
  else tags.push(key);
  saveKanbanSelectedTags(state.project.id, board.id, tags);
  rerenderKanbanAfterFilters(board);
}

function rerenderKanbanAfterFilters(board) {
  const node = state.project?.nodes?.find((n) => n.id === state.kanbanNodeId);
  const liveBoard =
    (node?.board_id && state.project?.boards?.[node.board_id]) || board;
  renderKanbanBoardFilters(state.project, liveBoard);
  renderKanbanBoard(liveBoard);
}

/** @deprecated use rerenderKanbanAfterFilters */
function rerenderKanbanAfterTagFilter(board) {
  rerenderKanbanAfterFilters(board);
}

function cardTagsEqual(a, b) {
  const norm = (arr) => [...(arr || [])].map((t) => t.toLowerCase()).sort();
  const aa = norm(a);
  const bb = norm(b);
  return aa.length === bb.length && aa.every((v, i) => v === bb[i]);
}

function cardTagsRowHtml(tags, { kanban = false, readOnly = false } = {}) {
  const list = tags || [];
  if (readOnly) {
    const maxVisible = 3;
    const visible = list.slice(0, maxVisible);
    const hidden = list.slice(maxVisible);
    const chips = visible
      .map(
        (t) =>
          `<span class="card-tag-kanban card-tag-kanban--readonly card-tag--hue" style="${cardTagHueStyle(t)}" title="${escapeHtml(t)}">
            <span class="card-tag-kanban-dot" aria-hidden="true"></span>
            <span class="card-tag-kanban-label">${escapeHtml(t)}</span>
          </span>`
      )
      .join("");
    const overflowHtml =
      hidden.length > 0
        ? `<span class="card-tag-kanban-overflow" title="${escapeHtml(hidden.join(", "))}">+${hidden.length}</span>`
        : "";
    return list.length
      ? `<div class="card-tags card-tags--kanban card-tags--readonly">${chips}${overflowHtml}</div>`
      : "";
  }
  if (kanban) {
    const chips = list
      .map(
        (t) =>
          `<span class="kb-tag-pair"><button type="button" class="card-tag-kanban card-tag--hue" data-tag="${escapeHtml(t)}" title="${escapeHtml(t)} — фильтровать">
            <span class="card-tag-kanban-dot" aria-hidden="true"></span>
            <span class="card-tag-kanban-label">${escapeHtml(t)}</span>
          </button><button type="button" class="kb-untag" aria-label="Снять тег ${escapeHtml(t)} с карточки" title="Снять тег с карточки">×</button></span>`
      )
      .join("");
    const overflowHtml = list.length > 1
      ? `<button type="button" class="card-tag-kanban-overflow" aria-expanded="false" aria-label="Остальные теги" hidden></button>`
      : "";
    const addBtn =
      `<button type="button" class="card-tag-add card-tag-add--kanban" aria-expanded="false" aria-label="Добавить тег">+${list.length ? "" : " Добавить тег"}</button>`;
    return `<div class="card-tags card-tags--kanban">${chips}${addBtn}${overflowHtml}</div>`;
  }
  const chips = list
    .map(
      (t) =>
        `<span class="card-tag-chip card-tag--hue" style="${cardTagHueStyle(t)}" data-tag="${escapeHtml(t)}" title="Клик по названию — изменить теги">
        <span class="card-tag-chip-label">${escapeHtml(t)}</span><span class="card-tag-chip-x" title="Снять">×</span>
      </span>`
    )
    .join("");
  const addBtn =
    '<button type="button" class="card-tag-add" title="Добавить тег" aria-label="Добавить тег">+</button>';
  return `<div class="card-tags">${chips}${addBtn}</div>`;
}

let cardTagPopoverState = null;

function closeCardTagPopover() {
  document.getElementById("card-tag-popover")?.remove();
  cardTagPopoverState = null;
  document.removeEventListener("keydown", onCardTagPopoverKeydown, true);
  document.removeEventListener("click", onCardTagPopoverOutside, true);
}

function onCardTagPopoverKeydown(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    void commitCardTagPopover(false);
  }
}

function onCardTagPopoverOutside(e) {
  const pop = document.getElementById("card-tag-popover");
  if (!pop || !cardTagPopoverState) return;
  if (pop.contains(e.target)) return;
  if (cardTagPopoverState.anchorEl?.contains(e.target)) return;
  void commitCardTagPopover(true);
}

function positionCardTagPopover(pop, anchorEl) {
  const rect = anchorEl.getBoundingClientRect();
  pop.style.left = `${Math.max(8, rect.left)}px`;
  pop.style.top = `${rect.bottom + 6}px`;
  requestAnimationFrame(() => {
    const popRect = pop.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 6;
    if (left + popRect.width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - popRect.width - 8);
    }
    if (top + popRect.height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - popRect.height - 6);
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  });
}

function renderCardTagPopoverContent(pop, vocabulary, selectedTags) {
  const selectedLower = new Set(selectedTags.map((t) => t.toLowerCase()));
  const selectedHtml = selectedTags.length
    ? selectedTags
        .map(
          (t) =>
            `<button type="button" class="card-tag-popover-chip is-selected card-tag--hue" style="${cardTagHueStyle(t)}" data-tag="${escapeHtml(t)}" title="Снять с карточки">
              <span class="card-tag-popover-chip-label">${escapeHtml(t)}</span>
              <span class="card-tag-popover-chip-x" aria-hidden="true">×</span>
            </button>`
        )
        .join("")
    : '<span class="card-tag-popover-empty">Тегов нет — выберите ниже или создайте новый</span>';

  const optionsHtml = vocabulary.length
    ? vocabulary
        .map((t) => {
          const active = selectedLower.has(t.toLowerCase()) ? " is-active" : "";
          return `<button type="button" class="card-tag-popover-option card-tag--hue${active}" style="${cardTagHueStyle(t)}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`;
        })
        .join("")
    : '<span class="card-tag-popover-empty">Создайте первый тег ниже</span>';

  pop.innerHTML = `
    <div class="card-tag-popover-section">
      <p class="card-tag-popover-label">На карточке <span class="card-tag-popover-label-hint">клик × — снять</span></p>
      <div class="card-tag-popover-selected">${selectedHtml}</div>
    </div>
    <div class="card-tag-popover-section">
      <p class="card-tag-popover-label">Теги проекта <span class="card-tag-popover-label-hint">клик — добавить или снять</span></p>
      <input type="search" class="kb-option-search" placeholder="Поиск по тегам" aria-label="Поиск по тегам">
      <div class="card-tag-popover-options">${optionsHtml}</div>
    </div>
    <div class="card-tag-popover-new">
      <input type="text" class="card-tag-popover-input" placeholder="Новый тег" maxlength="32" />
      <button type="button" class="btn btn-small card-tag-popover-add">Добавить</button>
    </div>
    <p class="card-tag-popover-hint">Латиница, цифры, дефис и подчёркивание — например gpu, ablation_v2</p>
    <div class="card-tag-popover-actions">
      <button type="button" class="btn btn-small card-tag-popover-done">Готово</button>
    </div>
  `;
}

function toggleCardTagInPopover(tag, pop) {
  if (!cardTagPopoverState) return;
  const norm = normalizeCardTagName(tag);
  if (!norm) return;
  const lower = norm.toLowerCase();
  let selected = [...cardTagPopoverState.selectedTags];
  const idx = selected.findIndex((t) => t.toLowerCase() === lower);
  if (idx >= 0) {
    selected.splice(idx, 1);
  } else {
    selected.push(norm);
  }
  cardTagPopoverState.selectedTags = selected;
  if (!cardTagPopoverState.vocabulary.some((t) => t.toLowerCase() === lower)) {
    cardTagPopoverState.vocabulary = [...cardTagPopoverState.vocabulary, norm].sort(
      (a, b) => a.localeCompare(b, "ru")
    );
  }
  renderCardTagPopoverContent(pop, cardTagPopoverState.vocabulary, selected);
  bindCardTagPopoverEvents(pop);
}

function bindCardTagPopoverEvents(pop) {
  const search = pop.querySelector(".kb-option-search");
  search.oninput = () => {
    for (const button of pop.querySelectorAll(".card-tag-popover-option"))
      button.hidden = !button.dataset.tag.toLowerCase().includes(search.value.trim().toLowerCase());
  };
  pop.querySelectorAll(".card-tag-popover-option, .card-tag-popover-chip.is-selected").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleCardTagInPopover(btn.dataset.tag, pop);
    });
  });

  const input = pop.querySelector(".card-tag-popover-input");
  const addBtn = pop.querySelector(".card-tag-popover-add");
  const addNew = () => {
    const { tag, error } = validateCardTagName(input?.value || "");
    if (error) {
      setCardTagPopoverError(pop, error);
      return;
    }
    setCardTagPopoverError(pop, null);
    if (!cardTagPopoverState.selectedTags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      cardTagPopoverState.selectedTags = [...cardTagPopoverState.selectedTags, tag];
    }
    if (!cardTagPopoverState.vocabulary.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      cardTagPopoverState.vocabulary = [...cardTagPopoverState.vocabulary, tag].sort(
        (a, b) => a.localeCompare(b, "ru")
      );
    }
    if (input) input.value = "";
    renderCardTagPopoverContent(pop, cardTagPopoverState.vocabulary, cardTagPopoverState.selectedTags);
    bindCardTagPopoverEvents(pop);
    pop.querySelector(".card-tag-popover-input")?.focus();
  };
  addBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    addNew();
  });
  input?.addEventListener("input", () => setCardTagPopoverError(pop, null));
  input?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      addNew();
    }
  });
  pop.querySelector(".card-tag-popover-done")?.addEventListener("click", (e) => {
    e.stopPropagation();
    void commitCardTagPopover(true);
  });
}

async function removeCardTag(board, cardId, tagToRemove, { rerenderKanban = false, onUpdated = null } = {}) {
  const card = getBoardCard(board, cardId);
  if (!card) return null;
  const nextTags = (card.tags || []).filter(
    (t) => t.toLowerCase() !== String(tagToRemove || "").toLowerCase()
  );
  if (nextTags.length === (card.tags || []).length) return card;
  const updated = await persistCard(
    board,
    cardId,
    { tags: nextTags },
    { rerenderKanban, refreshMapStats: false }
  );
  if (updated && onUpdated) onUpdated(updated);
  return updated;
}

async function commitCardTagPopover(shouldSave) {
  const st = cardTagPopoverState;
  if (!st) return;
  const { board, cardId, selectedTags, originalTags, onUpdated, rerenderKanban } = st;
  closeCardTagPopover();
  if (!shouldSave || cardTagsEqual(selectedTags, originalTags)) return;
  const updated = await persistCard(
    board,
    cardId,
    { tags: selectedTags },
    { rerenderKanban: rerenderKanban ?? false, refreshMapStats: false }
  );
  if (updated && onUpdated) onUpdated(updated);
}

function closeBoardTagEditor(restoreFocus = false) {
  const panel = document.querySelector("#kanban-board .kb-inline-tags");
  if (!panel) return;
  const article = panel.closest(".kanban-card");
  const button = article.querySelector(".card-tag-add");
  panel.remove();
  button.setAttribute("aria-expanded", "false");
  if (restoreFocus) button.focus({preventScroll:true});
  if (panel.dataset.changed && state.kanbanSelectedTags.length) {
    const board = state.project.boards[panel.dataset.board];
    const card = board && getBoardCard(board,article.dataset.cardId);
    if (card && !cardMatchesKanbanFilters(card)) rerenderKanbanAfterFilters(board);
  }
}

function openBoardTagEditor(button, board, card) {
  const article = button.closest(".kanban-card");
  const existing = article.querySelector(".kb-inline-tags");
  closeBoardTagEditor();
  if (existing) return;
  const panel = document.createElement("section");
  panel.className = "kb-inline-tags";
  panel.dataset.board = board.id;
  panel.setAttribute("aria-label","Теги карточки");
  panel.innerHTML = `
    <input type="search" placeholder="Поиск по тегам" aria-label="Поиск по тегам">
    <div class="kb-choices"></div>
    <form class="kb-new-tag">
      <div class="kb-find"><input type="text" required maxlength="32" placeholder="Новый тег" aria-label="Новый тег">
        <button type="submit">Добавить</button></div>
      <div class="kb-colors" role="group" aria-label="Цвет нового тега">
        <input type="color" aria-label="Свой цвет" value="${TAG_COLOR_PALETTE[0]}">
      </div>
    </form>
    <small role="status"></small>`;
  const search = panel.querySelector("input");
  const sort = document.querySelector("#kb-find .kb-sort").cloneNode(true);
  search.after(sort);
  const choices = panel.querySelector(".kb-choices");
  const form = panel.querySelector("form");
  const name = form.querySelector("input");
  const picker = form.querySelector("[type=color]");
  const message = panel.querySelector("small");
  const currentBoard = () => state.project.boards[board.id] || board;
  const current = () => getBoardCard(currentBoard(),card.id) || card;
  const chosen = new Map((card.tags || []).map(t => [t.toLowerCase(),t]));
  const draw = () => {
    const mode = tagSortMode(sort,draw);
    const order = state.project.card_tags || [];
    const tags = boardCardTagSuggestions(currentBoard(),state.project)
      .filter(t => t.toLowerCase().includes(search.value.trim().toLowerCase()))
      .sort((a,b) => tagOrder(mode,a,b,order));
    choices.replaceChildren();
    for (const tag of tags) {
      const row = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = chosen.has(tag.toLowerCase());
      check.value = tag;
      const chip = document.createElement("span");
      chip.className = "card-tag--hue";
      chip.style.cssText = cardTagHueStyle(tag);
      chip.textContent = tag;
      row.append(check,chip);
      choices.append(row);
    }
    if (!tags.length) choices.textContent = "Теги не найдены";
  };
  let saves = Promise.resolve();
  function save() {
    const tags = [...chosen.values()];
    saves = saves.then(async () => {
      const updated = await persistCard(currentBoard(),card.id,{tags});
      if (!updated) {
        message.textContent = "Не удалось сохранить теги";
        chosen.clear();
        for (const t of current().tags || []) chosen.set(t.toLowerCase(),t);
        draw();
        return;
      }
      if (!article.isConnected) return;
      if (!panel.isConnected) return rerenderKanbanAfterFilters(currentBoard());
      panel.dataset.changed = "true";
      const row = article.querySelector(".card-tags");
      boardTagObserver.unobserve(row);
      row.insertAdjacentHTML("afterend",cardTagsRowHtml(updated.tags,{kanban:true}));
      const next = row.nextElementSibling;
      row.remove();
      bindCardTagsContainer(next,currentBoard(),current,{rerenderKanban:true});
      styleBoardTags(next);
      next.querySelector(".card-tag-add").setAttribute("aria-expanded","true");
      fitBoardTags(next);
      boardTagObserver.observe(next);
      article.querySelector(".kanban-card-time").outerHTML = kanbanCardTimeHtml(updated);
      renderKanbanTagFilter(state.project,currentBoard());
    });
    return saves;
  }
  choices.onchange = event => {
    const {value,checked} = event.target;
    if (checked) chosen.set(value.toLowerCase(),value);
    else chosen.delete(value.toLowerCase());
    void save();
  };
  search.oninput = sort.onchange = draw;
  let manualColor = false;
  name.oninput = () => {
    if (manualColor) return;
    picker.value = defaultTagColor(name.value.trim());
    highlightColor();
  };
  for (const color of TAG_COLOR_PALETTE) {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.setAttribute("aria-label",color);
    swatch.style.backgroundColor = color;
    swatch.onclick = () => { picker.value = color; picker.oninput(); };
    picker.before(swatch);
  }
  function highlightColor() {
    for (const swatch of panel.querySelectorAll(".kb-colors button"))
      swatch.setAttribute("aria-pressed",String(swatch.getAttribute("aria-label") === picker.value));
  }
  picker.oninput = () => { manualColor = true; highlightColor(); };
  highlightColor();
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    const {tag,error} = validateCardTagName(name.value);
    if (error) { message.textContent = error; return; }
    message.textContent = "";
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    try {
      await saves;
      const match = boardCardTagSuggestions(currentBoard(),state.project).find(t => t.toLowerCase() === tag.toLowerCase());
      if (!match) await KoiApi.createCardTag(boardWriteProjectId(board),{name:tag,color:picker.value});
      chosen.set(tag.toLowerCase(),match || tag);
      await save();
      search.value = name.value = "";
      manualColor = false;
      name.oninput();
      draw();
    } catch (error) { message.textContent = error.message; }
    finally { submit.disabled = false; }
  };
  button.closest(".card-tags").after(panel);
  button.setAttribute("aria-expanded","true");
  draw();
  search.focus({preventScroll:true});
  panel.scrollIntoView({block:"nearest"});
}

function openCardTagPopover(anchorEl, { card, board, rerenderKanban = false, onUpdated = null }) {
  if (!anchorEl || !card || !board) return;
  closeCardTagPopover();
  const vocabulary = boardCardTagSuggestions(board, state.project);
  const selectedTags = [...(card.tags || [])];
  cardTagPopoverState = {
    board,
    cardId: card.id,
    selectedTags,
    originalTags: [...selectedTags],
    vocabulary,
    anchorEl,
    rerenderKanban,
    onUpdated,
  };

  const pop = document.createElement("div");
  pop.id = "card-tag-popover";
  pop.className = "card-tag-popover";
  pop.setAttribute("role", "dialog");
  pop.addEventListener("click", (e) => e.stopPropagation());
  renderCardTagPopoverContent(pop, vocabulary, selectedTags);
  bindCardTagPopoverEvents(pop);
  document.body.appendChild(pop);
  positionCardTagPopover(pop, anchorEl);

  document.addEventListener("keydown", onCardTagPopoverKeydown, true);
  setTimeout(() => {
    document.addEventListener("click", onCardTagPopoverOutside, true);
  }, 0);
}

function bindCardTagsContainer(container, board, getCard, { rerenderKanban = false, onUpdated = null } = {}) {
  if (!container) return;
  const resolveCard = () => (typeof getCard === "function" ? getCard() : getCard);

  container.querySelectorAll(".kb-untag").forEach(button => {
    button.onclick = async event => {
      event.stopPropagation();
      const card = resolveCard();
      if (!card || container.dataset.saving) return;
      container.dataset.saving = "true";
      try {
        const current = state.project.boards[board.id] || board;
        await removeCardTag(current, card.id, button.previousElementSibling.dataset.tag, { rerenderKanban, onUpdated });
      } finally {
        delete container.dataset.saving;
      }
    };
  });
  const more = container.querySelector(".card-tag-kanban-overflow");
  if (more) {
    more.onclick = () => {
      more.setAttribute("aria-expanded", String(more.getAttribute("aria-expanded") !== "true"));
      fitBoardTags(container);
    };
  }
  container.querySelectorAll(".card-tag-chip, .card-tag-kanban").forEach((chip) => {
    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      const card = resolveCard();
      if (!card) return;
      if (e.target.closest(".card-tag-chip-x")) {
        void removeCardTag(board, card.id, chip.dataset.tag, { rerenderKanban, onUpdated });
        return;
      }
      if (chip.closest("#kanban-board")) return toggleBoardTag(board, chip.dataset.tag);
      openCardTagPopover(chip, {
        card,
        board,
        rerenderKanban,
        onUpdated,
      });
    });
  });

  container.querySelectorAll(".card-tag-add").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const card = resolveCard();
      if (!card) return;
      if (btn.closest("#kanban-board")) return openBoardTagEditor(btn,board,card);
      openCardTagPopover(btn, {
        card,
        board,
        rerenderKanban,
        onUpdated,
      });
    });
  });
}

function renderCardTagsInto(container, tags, { kanban = false } = {}) {
  if (!container) return;
  container.innerHTML = cardTagsRowHtml(tags, { kanban });
}

function renderCardReportTags(card) {
  const el = document.getElementById("card-report-tags");
  if (!el) return;
  renderCardTagsInto(el, card?.tags || []);
  const board = state.project?.boards?.[state.reportBoardId];
  if (!board) return;
  bindCardTagsContainer(
    el,
    board,
    () => getBoardCard(state.project.boards[state.reportBoardId], state.reportCardId),
    {
      rerenderKanban: isKanbanModalOpen(),
      onUpdated: (updated) => renderCardReportTags(updated),
    }
  );
}

function mergedSubtasks(...sources) {
  const open = [];
  const done = [];
  const seen = new Set();
  for (const src of sources) {
    const part = subtasksFromDescription(src);
    for (const t of part.done) {
      if (seen.has(t)) continue;
      seen.add(t);
      done.push(t);
    }
    for (const t of part.open) {
      if (seen.has(t)) continue;
      seen.add(t);
      open.push(t);
    }
  }
  return { open, done };
}

function cardHasSubtasks(description, reportContent = "") {
  const { open, done } = mergedSubtasks(description, reportContent);
  return open.length + done.length > 0;
}

function syncCardDescTodoOnlyState(descEl, description, reportContent = "") {
  if (!descEl) return;
  const prose = cardDescriptionProse(description);
  const todoOnly = !prose && cardHasSubtasks(description, reportContent);
  descEl.classList.toggle("has-todo-only", todoOnly);
  descEl.classList.toggle("is-empty", !prose && !todoOnly);
}

function cardTodoProgressHtml(description, reportContent = "", id, readOnly = isHubMode()) {
  const { open, done } = mergedSubtasks(description, reportContent);
  const total = open.length + done.length;
  if (!total && readOnly) return "";
  const pending = !total && !boardView.reports?.has(id);
  const expanded = boardView.tasks?.get(id) ?? (boardView.mode === "full");
  return `<div class="kanban-card-todo">
    <button type="button" class="kanban-card-todo-head" aria-expanded="${expanded}">
      <span class="kanban-card-todo-label">Подзадачи</span>
      <span class="kanban-card-todo-meta">${total ? done.length + "/" + total : pending ? "Загрузка…" : "Добавить"}</span><span class="kb-chevron"></span>
    </button>
    <progress ${total ? "" : "hidden"} class="kanban-card-todo-progress" value="${done.length}" max="${total || 1}" aria-label="Выполнено подзадач"></progress>
    <div class="kb-checklist" ${expanded ? "" : "hidden"}>
      ${[...open,...done].map((t,i) => `<label><input type="checkbox" ${i >= open.length ? "checked" : ""} ${readOnly ? "disabled" : ""}><span>${escapeHtml(t)}</span></label>`).join("")}
      ${readOnly ? "" : '<form><input required maxlength="300" aria-label="Новая подзадача" placeholder="Новая подзадача"><button type="submit" aria-label="Добавить подзадачу">+</button></form>'}
    </div>
  </div>`;
}

async function editBoardTask(el, board, input, adding) {
  const id = el.dataset.cardId;
  const pid = boardWriteProjectId(board);
  if (isHubMode() || agentEditingTree(pid, board.id, id) || el.dataset.saving) {
    if (!adding) input.checked = !input.checked;
    return;
  }
  const current = state.project.boards[board.id] || board;
  const card = getBoardCard(current, id);
  const task = adding ? input.value.trim() : input.nextElementSibling.textContent;
  if (!task || !card) return;
  const report = el.dataset.reportTodoSource || "";
  const description = card.description || "";
  const {open,done} = mergedSubtasks(description, report);
  const fromReport = !adding && !cardHasTask(description, task);
  const toggle = text => text.replace(/(-\s*\[)[ xX](\]\s*)([^\n]*?)(?=\s*-\s*\[|$)/gm,
    (match, start, end, title) => title.trim() === task ? start + (input.checked ? "x" : " ") + end + title : match);
  el.dataset.saving = "true";
  input.disabled = true;
  try {
    if (adding && [...open,...done].includes(task)) throw Error("Такая подзадача уже есть");
    if (fromReport) {
      const latest = await KoiApi.getCardReport(pid, board.id, id);
      if (latest.source === "run") throw Error("Измените подзадачу в рабочем отчёте .run.md");
      if (latest.content !== report) throw Error("Отчёт изменился. Откройте доску заново.");
      const content = toggle(report);
      if (content === report) throw Error("Не удалось найти подзадачу в отчёте");
      await KoiApi.saveCardReport(pid, board.id, id, content);
      boardView.reports.set(id,content);
      el.dataset.reportTodoSource = content;
      applyKanbanCardTodoProgress(el, card, content);
      searchBoard(current);
    } else {
      const next = adding ? [description, "- [ ] " + task].filter(Boolean).join("\n") : toggle(description.replace(/\\n/g, "\n"));
      if (!await persistCard(current, id, {description: next}, {rerenderKanban:true})) throw Error("Не удалось сохранить подзадачу");
    }
  } catch (error) {
    if (!adding) input.checked = !input.checked;
    setStatus(error.message, true);
  } finally {
    delete el.dataset.saving;
    input.disabled = false;
  }
}

function cardHasTask(text, task) {
  const {open, done} = subtasksFromDescription(text);
  return open.includes(task) || done.includes(task);
}

function fitBoardTags(row) {
  const more = row.querySelector("button.card-tag-kanban-overflow");
  if (!more || !row.clientWidth) return;
  const chips = [...row.querySelectorAll(".kb-tag-pair")];
  const add = row.querySelector(".card-tag-add");
  for (const chip of chips) chip.hidden = false;
  more.hidden = true;
  if (add.offsetTop - chips[0].offsetTop < 2 * chips[0].offsetHeight) return;
  more.hidden = false;
  more.textContent = "−";
  if (more.getAttribute("aria-expanded") === "true") return;
  let hidden = 0;
  while (chips.length > 1 && more.offsetTop - chips[0].offsetTop >= 2 * chips[0].offsetHeight) {
    chips.pop().hidden = true;
    more.textContent = "+" + ++hidden;
  }
}

const boardTagObserver = new ResizeObserver(entries => {
  for (const {target} of entries) fitBoardTags(target);
});

function styleBoardTags(el) {
  for (const chip of el.querySelectorAll(".card-tag-kanban[data-tag]")) {
    chip.style.cssText = cardTagHueStyle(chip.dataset.tag);
    chip.setAttribute("aria-pressed", String(state.kanbanSelectedTags.includes(chip.dataset.tag.toLowerCase())));
  }
}

function bindBoardTools(root, board) {
  boardTagObserver.disconnect();
  for (const row of root.querySelectorAll(".card-tags:has(button.card-tag-kanban-overflow)")) {
    fitBoardTags(row);
    boardTagObserver.observe(row);
  }
  for (const el of root.querySelectorAll(".kanban-card")) {
    const id = el.dataset.cardId;
    styleBoardTags(el);
    const toggle = el.querySelector(".kb-fold");
    toggle.onclick = () => {
      boardView.cards.set(id, el.dataset.view === "compact" ? "full" : "compact");
      searchBoard(board);
    };
    el.addEventListener("click", event => {
      const head = event.target.closest(".kanban-card-todo-head");
      if (!head) return;
      const expanded = head.getAttribute("aria-expanded") !== "true";
      boardView.tasks.set(id, expanded);
      head.setAttribute("aria-expanded", String(expanded));
      el.querySelector(".kb-checklist").hidden = !expanded;
    });
    el.onchange = event => {
      if (event.target.matches(".kb-checklist input[type=checkbox]")) void editBoardTask(el, board, event.target, false);
    };
    el.onsubmit = event => {
      if (!event.target.closest(".kb-checklist")) return;
      event.preventDefault();
      void editBoardTask(el, board, event.target.querySelector("input"), true);
    };
    const menu = el.querySelector(".kb-menu");
    if (!menu) continue;
    const trigger = el.querySelector(".kb-more");
    trigger.setAttribute("aria-expanded", "false");
    menu.ontoggle = () => trigger.setAttribute("aria-expanded", String(menu.matches(":popover-open")));
    trigger.onclick = event => {
      const box = event.currentTarget.getBoundingClientRect();
      menu.style.left = Math.max(4, box.right - 210) + "px";
      menu.style.top = Math.min(innerHeight - 144, box.bottom + 4) + "px";
      menu.togglePopover();
    };
    menu.onclick = () => menu.hidePopover();
    el.querySelector(".kb-copy").onclick = async () => {
      const url = new URL(location.pathname, location.href);
      url.search = new URLSearchParams({project:boardWriteProjectId(board), board:board.id, card:id});
      if (new URLSearchParams(location.search).has("desktop")) url.searchParams.set("desktop","1");
      try { await navigator.clipboard.writeText(url.href); setStatus("Ссылка скопирована"); }
      catch { setStatus("Не удалось скопировать ссылку", true); }
    };
  }
  searchBoard(board);
}

function searchBoard(board) {
  const root = document.getElementById("kanban-board");
  const words = boardView.query.toLowerCase().split(/\s+/).filter(Boolean);
  const byId = new Map(board.cards.map(card => [card.id,card]));
  const pattern = words.length ? new RegExp("(" + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi") : null;
  for (const column of root.querySelectorAll(".kanban-col")) {
    const cards = board.cards.filter(c => c.column_id === column.dataset.col);
    let count = 0;
    for (const el of column.querySelectorAll(".kanban-card")) {
      const id = el.dataset.cardId;
      const card = byId.get(id);
      if (!card) continue;
      const tasks = words.length ? mergedSubtasks(card.description, el.dataset.reportTodoSource) : {open:[], done:[]};
      const fields = [card.title, card.description, ...(card.tags || []), ...tasks.open, ...tasks.done];
      const text = fields.join(" ").toLowerCase();
      el.hidden = !words.every(w => text.includes(w));
      if (el.hidden) continue;
      count++;
      el.dataset.view = words.length ? "full" : boardView.cards.get(id) || boardView.mode;
      const fold = el.querySelector(".kb-fold");
      fold.setAttribute("aria-expanded", String(el.dataset.view !== "compact"));
      fold.title = el.dataset.view === "compact" ? "Развернуть карточку" : "Свернуть карточку";
      el.querySelector(".kb-hits")?.remove();
      for (const mark of el.querySelectorAll("mark.kb-mark")) mark.replaceWith(mark.textContent);
      if (!words.length) continue;
      const hits = document.createElement("div");
      hits.className = "kb-hits";
      const shown = [...el.querySelectorAll(".card-title-display,.card-desc-display,.card-tag-kanban-label,.kb-checklist label span")].filter(n => n.getClientRects().length);
      for (const value of [...new Set([...tasks.open,...tasks.done,...(card.tags || [])])]) {
        if (words.some(w => value.toLowerCase().includes(w)) && !shown.some(n => n.textContent.includes(value))) {
          const line = document.createElement("div");
          line.textContent = value;
          hits.append(line);
          shown.push(line);
        }
      }
      if (hits.childElementCount) el.querySelector(".kanban-card-footer").before(hits);
      for (const n of shown) {
        n.normalize();
        const walker = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        for (const node of nodes) {
          const parts = node.data.split(pattern);
          if (parts.length > 1) node.replaceWith(...parts.map((part,i) => i%2 ? Object.assign(document.createElement("mark"), {className:"kb-mark",textContent:part}) : part));
        }
      }
    }
    const counter = column.querySelector(".col-count-inline");
    counter.innerHTML = count === cards.length ? String(count) : `${count}<span class="col-count-total">/${cards.length}</span>`;
    column.querySelector(".kb-empty")?.remove();
    if (!count && !column.querySelector(".col-empty")) column.querySelector(".kanban-col-body").insertAdjacentHTML("beforeend",'<span class="col-empty kb-empty">Нет совпадений</span>');
  }
}

function applyKanbanCardTodoProgress(cardEl, card, reportContent = "") {
  if (!cardEl || !card) return;
  const existing = cardEl.querySelector(".kanban-card-todo");
  const html =
    card.column_id === "running" ? cardTodoProgressHtml(card.description, reportContent, card.id, !!card.groupSource || isHubMode()) : "";
  if (!html) {
    existing?.remove();
    return;
  }
  if (existing) {
    const form = existing.querySelector("form");
    const draft = form?.querySelector("input");
    const focused = document.activeElement === draft;
    const replacement = document.createRange().createContextualFragment(html).firstChild;
    if (existing.isEqualNode(replacement)) return;
    existing.replaceWith(replacement);
    if (draft?.value) replacement.querySelector("form input").value = draft.value;
    if (focused) replacement.querySelector("form input")?.focus();
    return;
  }
  const footer = cardEl.querySelector(".kanban-card-footer");
  footer?.insertAdjacentHTML("beforebegin", html);
}

function applyKanbanCardComputeCost(cardEl, card, reportContent = "") {
  if (!cardEl || !card) return;
  const existing = cardEl.querySelector(".compute-cost-chip");
  const cached = reportContent || cardEl.dataset.reportCostSource || "";
  const cost = mergeComputeCost(card.description, cached);
  const html = cost ? computeCostChipHtml(cost, { escapeHtml }) : "";
  if (!html) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.outerHTML = html;
  } else {
    const footer = cardEl.querySelector(".kanban-card-footer");
    const tags = footer?.querySelector(".card-tags");
    if (tags) {
      tags.insertAdjacentHTML("beforebegin", html);
    } else {
      footer?.insertAdjacentHTML("afterbegin", html);
    }
  }
  // Keep chip before tags after re-render of tags-only updates
  const chip = cardEl.querySelector(".compute-cost-chip");
  const tagsRow = cardEl.querySelector(".kanban-card-footer .card-tags");
  if (chip && tagsRow && chip.nextElementSibling !== tagsRow) {
    tagsRow.before(chip);
  }
  cardEl.classList.toggle("has-compute-cost", Boolean(html));
}

function syncKanbanCardTodoProgress(cardEl, card, reportContent = "") {
  const cached = cardEl?.dataset?.reportTodoSource || "";
  applyKanbanCardTodoProgress(cardEl, card, reportContent || cached);
}

async function hydrateKanbanCardTodoFromReports(boardEl, board, project, liveCtx = null) {
  if (!boardEl || !board) return;
  const projectId = boardWriteProjectId(board);
  const cards = [...board.cards].sort((a,b) => Number(b.column_id === "running") - Number(a.column_id === "running"));
  let addedLiveBtn = false;
  await Promise.all(
    cards.map(async (card) => {
      const cardEl = boardEl.querySelector(`.kanban-card[data-card-id="${card.id}"]`);
      if (!cardEl) return;
      let reportContent =
        cardEl.dataset.reportTodoSource ||
        cardEl.dataset.reportLiveSource ||
        cardEl.dataset.reportCostSource ||
        "";
      const needsTodoFromReport = card.column_id === "running";
      const needsLiveFromReport =
        card.column_id === "running" &&
        !cardHasLiveHints(card.description) &&
        !cardEl.querySelector(".card-live-inspect");
      const needsCostFromReport =
        ["running", "done", "successful"].includes(card.column_id) &&
        !mergeComputeCost(card.description, reportContent);
      if (needsTodoFromReport || needsLiveFromReport || needsCostFromReport) {
        try {
          const source = card.groupSource;
          const data = source
            ? await KoiApi.getCardReport(boardWriteProjectId(source.board), source.board.id, source.card.id)
            : await KoiApi.getCardReport(projectId, board.id, card.id);
          if (!boardEl.contains(cardEl) || cardEl.dataset.saving) return;
          reportContent = data.source === "template" ? "" : data.content || "";
          if (needsTodoFromReport && boardEl.id === "kanban-board") boardView.reports.set(card.id,reportContent);
          cardEl.dataset.reportTodoSource = reportContent;
          if (reportContent) {
            cardEl.dataset.reportLiveSource = reportContent;
            cardEl.dataset.reportCostSource = reportContent;
          }
        } catch {
          if (needsTodoFromReport && !reportContent && !cardHasSubtasks(card.description)) {
            const meta = cardEl.querySelector(".kanban-card-todo-meta");
            if (meta) meta.textContent = "Отчёт недоступен";
            return;
          }
        }
      }
      if (card.column_id === "running") {
        applyKanbanCardTodoProgress(cardEl, card, reportContent);
        const descEl = cardEl.querySelector(".card-desc-display");
        if (descEl) syncCardDescTodoOnlyState(descEl, card.description, reportContent);
        if (!board.methods && syncKanbanCardLiveInspect(cardEl, card, reportContent)) addedLiveBtn = true;
      }
      applyKanbanCardComputeCost(cardEl, card, reportContent);
    })
  );
  if (boardEl.id === "kanban-board" && boardEl.dataset.board === board.id && boardView.query) searchBoard(state.project.boards[board.id] || board);
  if (board.methods) return;
  if (addedLiveBtn && liveCtx) {
    bindLiveInspectButtons(boardEl, liveCtx, cardLiveUi);
  }
  const pid = boardWriteProjectId(board) || project?.id;
  if (pid) {
    void ensureRunningAuthors(pid).then(() => applyRunningCardAuthorTitles(boardEl, pid));
  }
  const workersProject =
    project ||
    state.lab?.projectsById?.[pid] ||
    (state.project?.id === pid ? state.project : null) ||
    state.project;
  if (workersProject) wireCardWorkersHover(boardEl, workersProject);
}

function kanbanCardLiveInspectBtnHtml(cardId) {
  return `<button type="button" class="card-live-inspect" data-card-id="${escapeHtml(cardId)}" title="Live монитор" aria-label="Live монитор">
              <svg class="card-live-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>
            </button>`;
}

function cardIsPinned(card) {
  return Boolean(card?.pinned);
}

function compareKanbanColumnCards(a, b) {
  if (a.groupSource && b.groupSource && boardView.methodSort) {
    const order = a.groupSource.node.title.localeCompare(b.groupSource.node.title, "ru", { numeric: true });
    if (order) return boardView.methodSort === "asc" ? order : -order;
  }
  return Number(cardIsPinned(b)) - Number(cardIsPinned(a));
}

function kanbanCardPinIconHtml() {
  return `<svg class="card-pin-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 17v5M8.2 3.5h7.6M15.2 3.5v7.1c0 .7.3 1.4.8 1.9l1.7 1.7c.4.4.6.9.6 1.4v.9H5.7v-.9c0-.5.2-1 .6-1.4l1.7-1.7c.5-.5.8-1.2.8-1.9V3.5"/>
  </svg>`;
}

function kanbanCardPinControlHtml(card, { map = false } = {}) {
  const pinned = cardIsPinned(card);
  if (map) {
    return pinned
      ? `<span class="card-pin-mark" title="Закреплена" aria-label="Закреплена">${kanbanCardPinIconHtml()}</span>`
      : "";
  }
  const label = pinned ? "Открепить" : "Закрепить";
  return `<button type="button" class="card-pin" title="${label}" aria-label="${label}" aria-pressed="${pinned ? "true" : "false"}">${kanbanCardPinIconHtml()}</button>`;
}

function kanbanCardFavoriteIconHtml() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9Z"/></svg>`;
}

function kanbanCardFavoriteControlHtml(card, { map = false } = {}) {
  if (map) return card.favorite
    ? `<span class="card-favorite-mark" aria-label="В избранном" title="В избранном">${kanbanCardFavoriteIconHtml()}</span>`
    : "";
  const label = card.favorite ? "Убрать из избранного" : "Добавить в избранное";
  return `<button type="button" class="card-favorite" aria-pressed="${Boolean(card.favorite)}" aria-label="${label}" title="${label}">${kanbanCardFavoriteIconHtml()}</button>`;
}

function syncKanbanCardLiveInspect(cardEl, card, reportContent = "") {
  if (!cardEl || card.column_id !== "running") return false;
  if (cardEl.querySelector(".card-live-inspect")) return false;
  const reportText =
    reportContent || cardEl.dataset.reportLiveSource || cardEl.dataset.reportTodoSource || "";
  if (!cardHasLiveHintsFromSources(card.description, reportText)) return false;

  const textBlock = cardEl.querySelector(".card-text-block");
  const titleDisplay = textBlock?.querySelector(":scope > .card-title-display");
  const titleInput = textBlock?.querySelector(":scope > .card-title-input");
  if (!textBlock || !titleDisplay || textBlock.querySelector(".kanban-card-title-row")) return false;

  const row = document.createElement("div");
  row.className = "kanban-card-title-row";
  row.insertAdjacentHTML("afterbegin", kanbanCardLiveInspectBtnHtml(card.id));
  row.appendChild(titleDisplay);
  if (titleInput) row.appendChild(titleInput);
  textBlock.insertBefore(row, textBlock.firstChild);
  cardEl.classList.add("has-live");
  return true;
}

function kanbanCardHtml(c, col, variant = "modal") {
  const displayDesc = cardDescriptionForDisplay(c.description, col.id);
  const descEmpty = !displayDesc.trim() && !cardHasSubtasks(c.description);
  const descTodoOnly = !displayDesc.trim() && cardHasSubtasks(c.description);
  const descConclusion = isKanbanConclusionColumn(col.id) ? " card-desc-conclusion" : "";
  const descPlaceholder = cardDescPlaceholder(col.id);
  const map = variant === "map" || isHubMode() || !!c.groupSource;
  const deleteBtn = map
    ? ""
    : `<button type="button" class="card-delete" title="Удалить" aria-label="Удалить карточку">Удалить карточку</button>`;
  const copyBtn = map ? "" : '<button type="button" class="card-copy-path">Копировать путь к отчёту</button>';
  const liveBtn =
    col.id === "running" && !map && cardHasLiveHints(c.description)
      ? kanbanCardLiveInspectBtnHtml(c.id)
      : "";
  const accentStyle = c.tags?.[0] ? cardTagHueStyle(c.tags[0]) : "";
  const hasTags = (c.tags || []).length > 0;
  const costFromDesc = mergeComputeCost(c.description, "");
  const costChip = costFromDesc ? computeCostChipHtml(costFromDesc, { escapeHtml }) : "";
  const todoProgress = col.id === "running" ? cardTodoProgressHtml(c.description, "", c.id, !!c.groupSource || isHubMode()) : "";
  const gripIcon = `<svg class="card-drag-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="1.35" fill="currentColor"/><circle cx="15" cy="7" r="1.35" fill="currentColor"/><circle cx="9" cy="12" r="1.35" fill="currentColor"/><circle cx="15" cy="12" r="1.35" fill="currentColor"/><circle cx="9" cy="17" r="1.35" fill="currentColor"/><circle cx="15" cy="17" r="1.35" fill="currentColor"/></svg>`;
  const titleBlock = liveBtn
    ? `<div class="kanban-card-title-row">
                ${liveBtn}
                <p class="card-title-display inline-edit-text" title="Двойной клик — редактировать">${escapeHtml(c.title)}</p>
                <input type="text" class="card-title-input inline-edit-field hidden" />
              </div>`
    : `<p class="card-title-display inline-edit-text" title="Двойной клик — редактировать">${escapeHtml(c.title)}</p>
              <input type="text" class="card-title-input inline-edit-field hidden" />`;
  const pinned = cardIsPinned(c);
  const pinControl = kanbanCardPinControlHtml(c, { map });
  const favoriteControl = col.id === "done" || c.favorite ? kanbanCardFavoriteControlHtml(c, { map }) : "";
  return `
        <div class="kanban-card${hasTags ? " has-tag-accent" : ""}${liveBtn ? " has-live" : ""}${costChip ? " has-compute-cost" : ""}${pinned ? " is-pinned" : ""}" data-card-id="${c.id}"${pinned ? ' data-pinned="true"' : ""}${accentStyle ? ` style="${accentStyle}"` : ""}>
          <div class="kanban-card-head">
            <span class="card-drag-handle" draggable="true" title="Перетащить в другую колонку" aria-label="Перетащить">${gripIcon}</span>
            <div class="card-text-block">
              ${c.groupSource ? `<button type="button" class="kb-method-link" title="Открыть доску метода">${escapeHtml(c.groupSource.node.title)}</button>` : ""}
              ${titleBlock}
              <p class="card-desc-display inline-edit-text card-desc-text${descEmpty ? " is-empty" : ""}${descTodoOnly ? " has-todo-only" : ""}${descConclusion}" data-placeholder="${escapeHtml(descPlaceholder)}"${
                !descEmpty && (displayDesc.split(/\n/).length > 3 || displayDesc.length > 160)
                  ? ` title="${escapeHtml(displayDesc)}"`
                  : ""
              }>${descConclusion ? `<span class="kb-conclusion-text">${escapeHtml(displayDesc)}</span>` : escapeHtml(displayDesc)}</p>
              <textarea class="card-desc-input inline-edit-field hidden" rows="3"></textarea>
            </div>
            ${favoriteControl
              ? `<div class="kanban-card-head-tools">${favoriteControl}</div>`
              : ""}
            <button type="button" class="kb-fold" aria-expanded="true"><span class="kb-chevron"></span></button>
          </div>
          ${todoProgress}
          <div class="kanban-card-footer">
            ${costChip}
            ${cardTagsRowHtml(c.tags, { readOnly: !!c.groupSource || isHubMode(), kanban: !isHubMode() })}
            ${kanbanCardTimeHtml(c)}
            <div class="kanban-card-actions">
              ${pinControl}
              <button type="button" class="card-expand-report card-action-btn" title="Открыть отчёт" aria-label="Открыть отчёт">
                <svg class="card-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M15 3h6v6M10 14L21 3M21 14v7h-7"/></svg>
              </button>
              ${map ? "" : `<button class="kb-more card-action-btn" type="button" aria-label="Действия">•••</button>
                <div class="kb-menu" popover="auto">
                  <button type="button" class="kb-copy">Копировать ссылку</button>
                  ${copyBtn}${deleteBtn}
                </div>`}
            </div>
          </div>
        </div>`;
}

function kanbanBoardHtml(board, variant = "modal", { tagFilters = [] } = {}) {
  if (board.methods && !board.columns.length) return '<p class="col-empty">В группе нет методов с канбаном</p>';
  const filtering = hasActiveKanbanFilters();
  const column = state.kanbanFavoritesOnly ? "done" : boardView.column;
  return (board.columns || [])
    .filter(col => variant !== "modal" || !column || column === col.id)
    .map((col) => {
      const cards = board.cards
        .filter((c) => c.column_id === col.id && cardMatchesKanbanFilters(c, tagFilters))
        .slice()
        .sort(compareKanbanColumnCards);
      const totalInCol = board.cards.filter((c) => c.column_id === col.id).length;
      const hiddenByFilter = filtering ? totalInCol - cards.length : 0;
      const countHtml =
        hiddenByFilter > 0
          ? `<span class="col-count-inline">${cards.length}<span class="col-count-total">/${totalInCol}</span></span>`
          : `<span class="col-count-inline">${cards.length}</span>`;
      const cardsHtml = cards.map((c) => kanbanCardHtml(c, col, variant)).join("");
      const emptyHtml =
        filtering && totalInCol > 0
          ? '<span class="col-empty col-empty--filtered">Нет совпадений — смягчите фильтр</span>'
          : board.methods ? '<span class="col-empty">Нет карточек</span>' : '<span class="col-empty">Перетащите сюда</span>';
      return `
        <div class="kanban-col" data-col="${col.id}">
          <div class="kanban-col-head">
            <h3>
              <span class="col-title">${escapeHtml(col.title)}</span>
              ${countHtml}
            </h3>
            <button type="button" class="col-add-btn" title="Добавить карточку" aria-label="Добавить карточку в ${escapeHtml(col.title)}">+</button>
          </div>
          <div class="kanban-col-body">
            ${cardsHtml || emptyHtml}
          </div>
        </div>`;
    })
    .join("");
}

function renderKanbanBoardInto(boardEl, board, { variant = "modal", node = null, project = null, tagFilters = [] } = {}) {
  if (!boardEl || !board) return;
  if (boardEl.id === "kanban-board") hideNodeWorkersPanel(true);
  boardEl.innerHTML = kanbanBoardHtml(board, variant, { tagFilters });
  if (boardEl.id === "kanban-board") {
    for (const el of boardEl.querySelectorAll("[data-card-id].kanban-card")) {
      const report = boardView.reports.get(el.dataset.cardId);
      if (report) el.dataset.reportTodoSource = report;
    }
  }
  const ctx = { variant, node, project: project || state.project };
  if (board.methods) {
    const sources = new Map(board.cards.map(c => [c.id, c.groupSource]));
    for (const el of boardEl.querySelectorAll(".kanban-card")) {
      const source = sources.get(el.dataset.cardId);
      el.querySelector(".kb-method-link").onclick = () => openKanbanModal(source.node);
      el.querySelector(".card-expand-report").onclick = () => openCardReport(source.card, source.board);
      for (const label of el.querySelectorAll(".inline-edit-text")) {
        label.classList.remove("inline-edit-text");
        label.removeAttribute("title");
      }
    }
    for (const control of boardEl.querySelectorAll(".col-add-btn, .card-drag-handle")) control.remove();
  } else bindKanbanCardEvents(boardEl, board, ctx);
  if (boardEl.id === "kanban-board") {
    boardEl.dataset.board = board.id;
    bindBoardTools(boardEl, board);
  }
  if (board.methods) {
    void hydrateKanbanCardTodoFromReports(boardEl, board, ctx.project);
    return;
  }
  if (agentEditingTree(boardWriteProjectId(board), board.id)) {
    for (const button of boardEl.querySelectorAll(".col-add-btn")) button.disabled = true;
    for (const label of boardEl.querySelectorAll(".col-empty:not(.col-empty--filtered)")) label.textContent = "Нет карточек";
  } else bindKanbanColumnActions(boardEl, board, ctx);
  const proj = ctx.project;
  const running = (board.cards || []).filter((c) => c.column_id === "running");
  const liveCtx =
    proj?.id && board.id && running.length
      ? {
          projectId: proj.id,
          projectTitle: proj.title || proj.id,
          boardId: board.id,
          cards: running,
          card: running[0],
          methodTitle: node?.title || "",
        }
      : null;
  void hydrateKanbanCardTodoFromReports(boardEl, board, ctx.project, liveCtx);
  if (liveCtx && !isHubMode()) {
    bindLiveInspectButtons(boardEl, liveCtx, cardLiveUi);
  }
}

function renderKanbanBoard(board) {
  const project = state.project;
  const node = project?.nodes?.find((n) => n.id === state.kanbanNodeId) || null;
  const boardEl = document.getElementById("kanban-board");
  if (!boardEl) return;
  renderKanbanBoardInto(boardEl, board, {
    variant: "modal",
    tagFilters: state.kanbanSelectedTags || [],
    node,
    project,
  });
}

function bindKanbanColumnActions(boardEl, board, context = {}) {
  if (isHubMode()) return;
  boardEl.querySelectorAll(".col-add-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const columnId = btn.closest(".kanban-col")?.dataset.col;
      if (!columnId) return;
      if (context.node && context.project) {
        state.project = context.project;
        state.kanbanNodeId = context.node.id;
      }
      void addCardToColumn(board, columnId, context);
    });
  });
}

async function addCardToColumn(board, columnId, context = {}) {
  if (!board?.id) {
    setStatus("Не удалось определить доску", true);
    return;
  }
  if (context.project) state.project = context.project;
  const node = context.node ||
    state.project?.nodes?.find((n) => n.id === state.kanbanNodeId);
  const writeProjectId = boardWriteProjectId(board);
  if (!writeProjectId) {
    setStatus("Не удалось определить проект для сохранения карточки", true);
    return;
  }
  const beforeIds = new Set((board.cards || []).map((c) => c.id));
  const project = context.project || state.project;
  setStatus("Добавление…");
  try {
    await KoiApi.addCard(writeProjectId, board.id, {
      title: "Новый эксперимент",
      column_id: columnId,
      description: "",
      tags: [],
    });
    state.project = await reloadProjectView();
    syncLabProject(state.project);
    setStatus("Сохранено в project.md");
    const updatedBoard = getBoard(state.project, board.id);
    if (updatedBoard) renderKanbanBoard(updatedBoard);
    if (state.kanbanNodeId) refreshKanbanBelowForNode(state.kanbanNodeId);
    refreshMapKanbansForProject(state.project.id, node?.id);
    const newCard = updatedBoard?.cards?.find(
      (c) => c.column_id === columnId && !beforeIds.has(c.id)
    );
    if (newCard) {
      const titleDisplay = document.querySelector(
        `.kanban-card[data-card-id="${newCard.id}"] .card-title-display`
      );
      titleDisplay?.dispatchEvent(
        new MouseEvent("dblclick", { bubbles: true, cancelable: true })
      );
    }
  } catch (err) {
    setStatus(err.message, true);
  }
}

const PROJECTS_SIDEBAR_KEY = "koi-projects-sidebar";
const LAB_HIDDEN_TREES_KEY = "koi-lab-hidden-trees";
const ARCHIVED_TREES_KEY = "koi-archived-trees";
const VIEW_MODE_KEY = "koi-view-mode";
let projectsArchiveOpen = false;
let settingsGrouped = null;
let archivedTreeIds = null;
let archivedTreesReady = null;
let archiveSavePending = false;

const VIEW_MODES = {
  chief: {
    id: "chief",
    label: "Chief researcher",
    shortLabel: "Chief",
    hint: "На экране — вся лаборатория · колёсико — масштаб до карточек метода · перетаскивание — панорама",
  },
  teamlead: {
    id: "teamlead",
    label: "Team lead researcher",
    shortLabel: "Lead",
    hint: "В центре — строка выбранного направления · перетаскивайте карту, чтобы увидеть соседние деревья",
  },
  researcher: {
    id: "researcher",
    label: "Researcher",
    shortLabel: "Focus",
    hint: "В центре — выбранное дерево · двойной щелчок по методу приближает его",
  },
};

state.view = {
  mode: "chief",
};

function loadHiddenLabTrees() {
  try {
    const raw = localStorage.getItem(LAB_HIDDEN_TREES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveHiddenLabTrees(ids) {
  localStorage.setItem(LAB_HIDDEN_TREES_KEY, JSON.stringify([...ids]));
}

function loadArchivedTrees() {
  try {
    const raw = localStorage.getItem(ARCHIVED_TREES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function restoreArchivedTrees() {
  if (isHubMode()) return Promise.resolve(true);
  if (!archivedTreesReady) {
    archivedTreesReady = (async () => {
      const saved = await KoiApi.getArchivedTrees();
      const ids = saved.ids ?? [...loadArchivedTrees()];
      if (saved.ids === null && ids.length) await KoiApi.saveArchivedTrees(ids);
      archivedTreeIds = new Set(ids);
      return true;
    })().catch((error) => {
      // Preferences must never prevent projects from loading (e.g. an older API).
      console.warn("Archive settings unavailable:", error);
      if (!archivedTreeIds) archivedTreeIds = loadArchivedTrees();
      archivedTreesReady = null;
      return false;
    });
  }
  return archivedTreesReady;
}

function ensureArchivedTrees() {
  if (!archivedTreeIds) archivedTreeIds = loadArchivedTrees();
  return archivedTreeIds;
}

function isTreeArchived(id) {
  return Boolean(id) && ensureArchivedTrees().has(String(id));
}

function offMapTreeIds() {
  const hidden = ensureHiddenLabTrees();
  const archived = ensureArchivedTrees();
  if (!archived.size) return hidden;
  const ids = new Set(hidden);
  for (const id of archived) ids.add(id);
  return ids;
}

function ensureHiddenLabTrees() {
  if (!state.lab) return new Set();
  if (!(state.lab.hiddenTreeIds instanceof Set)) {
    state.lab.hiddenTreeIds = loadHiddenLabTrees();
  }
  return state.lab.hiddenTreeIds;
}

function isLabTreeHidden(id) {
  return Boolean(id) && ensureHiddenLabTrees().has(id);
}

function filterGroupedHiddenTrees(grouped) {
  const hidden = offMapTreeIds();
  if (!grouped || !hidden.size) return grouped;
  const memberIds = hiddenCompositeMemberIds(grouped);
  const groups = (grouped.groups || [])
    .map((g) => ({
      ...g,
      composites: (g.composites || []).filter(
        (c) => !hidden.has(compositeVirtualId(c.id))
      ),
      projects: (g.projects || []).filter(
        (p) => !memberIds.has(p.id) && !hidden.has(p.id)
      ),
    }))
    .filter((g) => (g.composites || []).length || (g.projects || []).length);
  return {
    ...grouped,
    groups,
    ungrouped: (grouped.ungrouped || []).filter((p) => !hidden.has(p.id)),
  };
}

/** Selecting a project brings its tree back onto the Laboratory map. */
function ensureLabTreeVisible(id) {
  if (!id || !state.lab) return false;
  const hidden = ensureHiddenLabTrees();
  if (!hidden.has(id)) return false;
  hidden.delete(id);
  saveHiddenLabTrees(hidden);
  return true;
}

const ARCHIVE_BOX_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="5" rx="1.5"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/></svg>`;
const ARCHIVE_IN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>`;
const ARCHIVE_OUT_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m14 6 1.41 1.41L10.83 12l4.58 4.59L14 18l-6-6z"/></svg>`;

function filterGroupForSidebar(group, archived, archiveOpen) {
  const members = hiddenCompositeMemberIds({ groups: [group] });
  const keep = (id) => (archiveOpen ? archived.has(id) : !archived.has(id));
  return {
    composites: (group.composites || []).filter((c) => keep(compositeVirtualId(c.id))),
    projects: visibleProjectsForGroup(group, members).filter((p) => keep(p.id)),
  };
}

function sidebarGroups(grouped) {
  const groups = [...(grouped?.groups || [])];
  if (grouped?.ungrouped?.length) {
    groups.push({ composites: [], projects: grouped.ungrouped });
  }
  return groups;
}

function archivedTreeCount(grouped) {
  const archived = ensureArchivedTrees();
  if (!archived.size || !grouped) return 0;
  let n = 0;
  for (const g of sidebarGroups(grouped)) {
    const shown = filterGroupForSidebar(g, archived, true);
    n += shown.composites.length + shown.projects.length;
  }
  return n;
}

function nextOpenTreeId(excludeId) {
  const grouped = state.lab?.grouped;
  if (!grouped) return null;
  const archived = ensureArchivedTrees();
  const ids = [];
  for (const g of sidebarGroups(grouped)) {
    const shown = filterGroupForSidebar(g, archived, false);
    for (const c of shown.composites) ids.push(compositeVirtualId(c.id));
    for (const p of shown.projects) ids.push(p.id);
  }
  const open = ids.filter((id) => id !== excludeId);
  return open.find((id) => !isLabTreeHidden(id)) || open[0] || null;
}

function selfCheckArchiveSidebar() {
  const grouped = {
    groups: [{
      id: "p",
      composites: [{ id: "c", member_ids: ["m"] }],
      projects: [{ id: "m" }, { id: "a" }, { id: "b" }],
    }],
    ungrouped: [{ id: "u" }],
  };
  const archived = new Set(["a", "composite:c"]);
  const main = filterGroupForSidebar(grouped.groups[0], archived, false);
  const arch = filterGroupForSidebar(grouped.groups[0], archived, true);
  const loose = filterGroupForSidebar(
    { composites: [], projects: grouped.ungrouped },
    archived,
    false
  );
  const mainIds = [...main.composites.map((c) => c.id), ...main.projects.map((p) => p.id)].join(",");
  const archIds = [...arch.composites.map((c) => c.id), ...arch.projects.map((p) => p.id)].join(",");
  const looseIds = loose.projects.map((p) => p.id).join(",");
  if (mainIds !== "b" || archIds !== "c,a" || looseIds !== "u") {
    throw new Error(`archive sidebar filter: ${mainIds} | ${archIds} | ${looseIds}`);
  }
}
selfCheckArchiveSidebar();

async function setTreeArchived(ids, on, record = true) {
  const keys = (Array.isArray(ids) ? ids : [ids]).filter(Boolean).map(String);
  if (!keys.length || archiveSavePending || (record && replayingTreeAction)) return;
  archiveSavePending = true;
  let archived, changed;
  try {
    if (!await restoreArchivedTrees()) {
      throw new Error("Настройки архива недоступны. Перезапустите сервер приложения.");
    }
    archived = new Set(ensureArchivedTrees());
    changed = keys.filter(key => archived.has(key) !== on);
    for (const key of keys) {
      if (on) archived.add(key);
      else archived.delete(key);
    }
    if (isHubMode()) localStorage.setItem(ARCHIVED_TREES_KEY, JSON.stringify([...archived]));
    else await KoiApi.saveArchivedTrees([...archived]);
  } catch (error) {
    window.alert(`Не удалось сохранить архив: ${error.message}`);
    return;
  } finally {
    archiveSavePending = false;
  }
  archivedTreeIds = archived;
  if (usesAgentMessageBell()) void refreshAgentMessageBell(rqBellPanelOpen);
  if (record && changed.length) rememberTreeAction(reverseArchive(changed, !on));
  for (const key of keys) {
    if (!on && state.lab) ensureLabTreeVisible(key);
    commitCanvas(on ? "Дерево перемещено в архив" : "Дерево восстановлено из архива", key);
  }
  if (!on && projectsArchiveOpen && archivedTreeCount(state.lab?.grouped) === 0) {
    projectsArchiveOpen = false;
  }
  const currentId = state.project?.id;
  const leavingCurrent = on && keys.includes(currentId);
  const next = leavingCurrent ? nextOpenTreeId(currentId) : null;
  if (next) {
    await loadProjectList(next);
    await focusLabProject(next);
    return true;
  }
  await loadProjectList(state.project?.id);
  if (state.lab?.projectsById) {
    renderLabMindmap({ preserveCamera: !leavingCurrent });
  }
  return true;
}

function renderProjectsArchiveBar(grouped) {
  const bar = document.getElementById("projects-archive-bar");
  if (!bar) return;
  const count = archivedTreeCount(grouped);
  bar.hidden = false;
  if (projectsArchiveOpen) {
    bar.innerHTML =
      `<button type="button" class="projects-archive-bar__btn" data-archive-nav="close" title="К списку проектов" aria-label="К списку проектов">` +
      `<span class="projects-archive-bar__chevron">${ARCHIVE_OUT_SVG}</span>` +
      `<span class="projects-archive-bar__icon">${ARCHIVE_BOX_SVG}</span>` +
      `<span class="projects-archive-bar__label">Архив</span>` +
      `</button>`;
    return;
  }
  bar.innerHTML =
    `<button type="button" class="projects-archive-bar__btn" data-archive-nav="open" title="Архив">` +
    `<span class="projects-archive-bar__icon">${ARCHIVE_BOX_SVG}</span>` +
    `<span class="projects-archive-bar__label">Архив</span>` +
    `<span class="projects-archive-bar__count">${count}</span>` +
    `</button>`;
}

function renderProjectListArchive(treeId) {
  const out = projectsArchiveOpen;
  const title = out ? "Вернуть из архива" : "В архив";
  return (
    `<button type="button" class="project-list__archive"` +
    ` data-tree-id="${escapeHtml(treeId)}"` +
    ` data-archive-action="${out ? "out" : "in"}"` +
    ` title="${title}" aria-label="${title}">` +
    `${out ? ARCHIVE_OUT_SVG : ARCHIVE_IN_SVG}` +
    `</button>`
  );
}

function projectSyncBehind(projectId) {
  const projects = syncStatus?.projects;
  if (!Array.isArray(projects)) return 0;
  const row = projects.find((p) => p.project_id === projectId);
  return Number(row?.behind) || 0;
}

function treePullTitle(projectId, behind) {
  if (behind > 0) {
    return `Git pull «${projectId}»: на origin ${behind} новых коммитов`;
  }
  return `Git pull репозитория «${projectId}»`;
}

/** Per-repo pull control for a tree (one button) or composite member branch. */
function renderProjectListPull(projectId) {
  if (!projectId) return "";
  const behind = projectSyncBehind(projectId);
  const title = treePullTitle(projectId, behind);
  const syncing = treeSyncingIds.has(projectId);
  const badge =
    behind > 0
      ? `<span class="project-list__pull-badge" aria-hidden="true">${behind > 9 ? "9+" : String(behind)}</span>`
      : `<span class="project-list__pull-badge hidden" aria-hidden="true"></span>`;
  return (
    `<button type="button" class="project-list__pull${behind > 0 ? " has-updates" : ""}${syncing ? " is-syncing" : ""}"` +
    ` data-pull-project-id="${escapeHtml(projectId)}"` +
    ` title="${escapeHtml(title)}"` +
    ` aria-label="${escapeHtml(title)}"` +
    (syncing ? ' aria-busy="true"' : "") +
    `>${TREE_PULL_SVG}${badge}</button>`
  );
}

function applyProjectListPullStatus() {
  document.querySelectorAll(".project-list__pull[data-pull-project-id]").forEach((btn) => {
    const id = btn.dataset.pullProjectId;
    if (!id) return;
    const behind = projectSyncBehind(id);
    const syncing = treeSyncingIds.has(id);
    btn.classList.toggle("has-updates", behind > 0);
    btn.classList.toggle("is-syncing", syncing);
    btn.toggleAttribute("aria-busy", syncing);
    if (!btn.classList.contains("has-error") && !syncing) {
      const title = treePullTitle(id, behind);
      btn.title = title;
      btn.setAttribute("aria-label", title);
    }
    const badge = btn.querySelector(".project-list__pull-badge");
    if (!badge) return;
    if (behind > 0) {
      badge.textContent = behind > 9 ? "9+" : String(behind);
      badge.classList.remove("hidden");
    } else {
      badge.textContent = "";
      badge.classList.add("hidden");
    }
  });
}

function renderProjectListButton(p, currentId) {
  const active = p.id === currentId;
  const hidden = isLabTreeHidden(p.id);
  const compositeHint = p.composite_id
    ? ` title="composite: ${escapeHtml(p.composite_id)}"`
    : "";
  return (
    `<li class="project-list__item${hidden ? " is-tree-hidden" : ""}">` +
    `<div class="project-list__row">` +
    `<button type="button" class="project-list__btn${active ? " is-active" : ""}"` +
    ` data-project-id="${escapeHtml(p.id)}"` +
    compositeHint +
    (active ? ' aria-current="true"' : "") +
    `>${escapeHtml(p.title)}</button>` +
    renderProjectListPull(p.id) +
    renderProjectListArchive(p.id) +
    `</div>` +
    `</li>`
  );
}

function compositeMemberMetas(c) {
  const byId = state.lab?.projectsById || {};
  return (c.member_ids || []).map((id) => {
    const project = byId[id];
    return {
      id,
      title: project?.title || id,
    };
  });
}

function renderCompositeMemberBranch(member, currentId, selectedBranchId) {
  const branchActive = member.id === selectedBranchId;
  const compositeActive = isCompositeVirtualId(currentId);
  const active = branchActive && (compositeActive || currentId === member.id);
  return (
    `<li class="project-list__item project-list__item--branch">` +
    `<div class="project-list__row">` +
    `<button type="button" class="project-list__btn project-list__btn--branch${active ? " is-active" : ""}"` +
    ` data-branch-id="${escapeHtml(member.id)}"` +
    ` title="Выбрать ветку для Related Work (дерево остаётся общим)"` +
    (active ? ' aria-current="true"' : "") +
    `><span class="project-list__branch-mark" aria-hidden="true">↳</span> ${escapeHtml(member.title)}</button>` +
    renderProjectListPull(member.id) +
    `</div>` +
    `</li>`
  );
}

function renderCompositeListButton(c, currentId, selectedBranchId) {
  const virtualId = `composite:${c.id}`;
  const active = currentId === virtualId;
  const hidden = isLabTreeHidden(virtualId);
  const members = compositeMemberMetas(c);
  const branches =
    members.length > 1
      ? `<ul class="project-list project-list--branches" role="list">` +
        members.map((m) => renderCompositeMemberBranch(m, currentId, selectedBranchId)).join("") +
        `</ul>`
      : "";
  // One-member composite has no branch list — put that repo's pull on the header row.
  const headerPull =
    members.length === 1 ? renderProjectListPull(members[0].id) : "";
  return (
    `<li class="project-list__item project-list__item--composite${hidden ? " is-tree-hidden" : ""}">` +
    `<div class="project-list__row">` +
    `<button type="button" class="project-list__btn project-list__btn--composite${active ? " is-active" : ""}"` +
    ` data-composite-id="${escapeHtml(c.id)}"` +
    (active ? ' aria-current="true"' : "") +
    `><span class="project-list__composite-mark" aria-hidden="true">⎇</span> ${escapeHtml(c.title)}</button>` +
    headerPull +
    renderProjectListArchive(virtualId) +
    `</div>` +
    branches +
    `</li>`
  );
}

function renderProgramGroupHeader(group) {
  return (
    `<div class="program-group__header">` +
    `<div class="program-group__label" title="${escapeHtml(group.description || "")}">` +
    `${escapeHtml(group.title)}</div>` +
    `</div>`
  );
}

function renderProgramGroup(group, currentId, selectedBranchId = state.literatureBranchId) {
  const { composites, projects } = filterGroupForSidebar(
    group,
    ensureArchivedTrees(),
    projectsArchiveOpen
  );
  if (!composites.length && !projects.length) return "";
  const entries = programLayoutItems({ ...group, composites, projects }, new Set());
  return (
    `<li class="program-group">` +
    renderProgramGroupHeader(group) +
    `<ul class="project-list project-list--nested" role="list">` +
    entries.map(({ id, kind }) => kind === "composite"
      ? renderCompositeListButton(composites.find((c) => compositeVirtualId(c.id) === id), currentId, selectedBranchId)
      : renderProjectListButton(projects.find((p) => p.id === id), currentId)).join("") +
    `</ul>` +
    `</li>`
  );
}

function isCompositeView() {
  return Boolean(state.project?.is_composite);
}

function compositeVirtualId(compositeId) {
  return `composite:${compositeId}`;
}

function resolvePreferredProjectId(requestedId, grouped, projectsById) {
  const memberToComposite = new Map();
  for (const g of grouped?.groups || []) {
    for (const c of g.composites || []) {
      for (const mid of c.member_ids || []) {
        memberToComposite.set(mid, compositeVirtualId(c.id));
      }
    }
  }

  // Member branch → keep the single merged composite tree in Laboratory.
  if (requestedId && memberToComposite.has(requestedId)) {
    const compositeId = memberToComposite.get(requestedId);
    if (projectsById[compositeId] && !isTreeArchived(compositeId)) return compositeId;
  }
  if (requestedId && projectsById[requestedId] && !isTreeArchived(requestedId)) {
    return requestedId;
  }

  for (const g of grouped?.groups || []) {
    for (const c of g.composites || []) {
      const virtualId = compositeVirtualId(c.id);
      if (projectsById[virtualId] && !isTreeArchived(virtualId)) return virtualId;
    }
  }

  if (projectsById["ai-agents-embodied"] && !isTreeArchived("ai-agents-embodied")) {
    return "ai-agents-embodied";
  }

  const hidden = hiddenCompositeMemberIds(grouped);
  for (const id of Object.keys(projectsById || {})) {
    if (!hidden.has(id) && !isCompositeVirtualId(id) && !isTreeArchived(id)) return id;
  }
  return Object.keys(projectsById || {})[0] || null;
}

/** If URL/project id points at a composite member, return that member id. */
function resolveRequestedBranchId(requestedId, grouped) {
  if (!requestedId) return null;
  for (const g of grouped?.groups || []) {
    for (const c of g.composites || []) {
      if ((c.member_ids || []).includes(requestedId)) return requestedId;
    }
  }
  return null;
}

function isCompositeVirtualId(id) {
  return String(id || "").startsWith("composite:");
}

function compositeIdsFromGroup(group) {
  return new Set((group?.composites || []).map((c) => c.id));
}

function hiddenCompositeMemberIds(grouped) {
  const hidden = new Set();
  for (const g of grouped?.groups || []) {
    for (const c of g.composites || []) {
      for (const mid of c.member_ids || []) hidden.add(mid);
    }
  }
  return hidden;
}

function visibleProjectsForGroup(group, hiddenMemberIds) {
  return (group?.projects || []).filter((p) => !hiddenMemberIds.has(p.id));
}

function programLayoutItems(group, hiddenMemberIds) {
  const items = [];
  for (const c of group?.composites || []) {
    items.push({
      kind: "composite",
      id: compositeVirtualId(c.id),
      title: c.title || c.id,
    });
  }
  for (const meta of visibleProjectsForGroup(group, hiddenMemberIds)) {
    items.push({ kind: "project", id: meta.id, title: meta.title || meta.id });
  }
  const rank = new Map(group?.tree_order?.map((id, index) => [id, index]));
  return items.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
}

function nodeWriteProjectId(node) {
  if (!node) return state.project?.id;
  return node.source_project_id || node.project_id || state.project?.id;
}

function boardWriteProjectId(board) {
  if (board?.source_project_id) return board.source_project_id;
  if (board?.owner_node_id) {
    const owner = state.project?.nodes?.find((n) => n.id === board.owner_node_id);
    const viaOwner = nodeWriteProjectId(owner);
    if (viaOwner && !isCompositeVirtualId(viaOwner)) return viaOwner;
  }
  const pid = state.project?.id;
  if (pid && !isCompositeVirtualId(pid)) return pid;
  return null;
}

function primaryMemberProjectId() {
  if (state.literatureBranchId) return state.literatureBranchId;
  if (isCompositeView() && state.project?.members?.length) {
    return state.project.members[0].project_id;
  }
  return state.project?.id;
}

async function reloadProjectView() {
  if (isCompositeView() && state.project?.composite_id) {
    return KoiApi.getComposite(state.project.composite_id);
  }
  if (isCompositeVirtualId(state.project?.id)) {
    return KoiApi.getComposite(state.project.id.slice("composite:".length));
  }
  if (state.project?.id) {
    return KoiApi.getProject(state.project.id);
  }
  return null;
}

async function loadProjectList(activeId) {
  await restoreArchivedTrees();
  const ul = document.getElementById("project-list");
  const titleEl = document.getElementById("projects-sidebar-title");
  const currentId = activeId || state.project?.id;
  const list = [];

  let grouped = null;
  if (state.lab?.grouped) {
    grouped = state.lab.grouped;
  } else {
    try {
      grouped = await KoiApi.listProjectsGrouped();
    } catch (err) {
      console.warn("Grouped projects unavailable, falling back to flat list:", err.message);
    }
  }

  if (!grouped) {
    const flat = await KoiApi.listProjects();
    const synthetic = { groups: [], ungrouped: flat };
    populateTreeContext(synthetic, currentId);
    renderProjectsArchiveBar(synthetic);
    if (ul) {
      let html = renderProgramGroup(
        { id: "", title: "Проекты", description: "", projects: flat },
        currentId
      );
      if (!html && projectsArchiveOpen) {
        html = `<li class="program-group__empty">В архиве пусто</li>`;
      }
      ul.innerHTML = html;
    }
    applyProjectListPullStatus();
    renderUnifiedNavigation();
    return flat;
  }

  populateTreeContext(grouped, currentId);
  renderProjectsArchiveBar(grouped);

  if (titleEl && grouped.laboratory?.title) {
    titleEl.textContent = grouped.laboratory.title;
  }

  if (ul) {
    const parts = [];

    for (const group of grouped.groups || []) {
      const hidden = state.lab?.hiddenMemberIds || hiddenCompositeMemberIds(grouped);
      for (const c of group.composites || []) {
        list.push({ id: compositeVirtualId(c.id), title: c.title || c.id });
      }
      list.push(...visibleProjectsForGroup(group, hidden));
      parts.push(renderProgramGroup(group, currentId));
    }

    if (grouped.ungrouped?.length) {
      list.push(...grouped.ungrouped);
      parts.push(
        renderProgramGroup(
          {
            id: "",
            title: grouped.groups?.length ? "Без программы" : "Проекты",
            description: "",
            projects: grouped.ungrouped,
          },
          currentId
        )
      );
    }

    const rendered = parts.filter(Boolean);
    if (!rendered.length && projectsArchiveOpen) {
      rendered.push(`<li class="program-group__empty">В архиве пусто</li>`);
    }
    ul.innerHTML = rendered.join("");
  }
  applyProjectListPullStatus();
  renderUnifiedNavigation();
  return list;
}

function populateTreeContext(grouped, currentId) {
  if (!researchChatNavigation?.quick) return;
  const select = document.getElementById("tree-context-select");
  const hidden = hiddenCompositeMemberIds(grouped);
  const groups = [];
  for (const group of sidebarGroups(grouped)) {
    const options = document.createElement("optgroup");
    options.label = group.title || (grouped.groups?.length ? "Без программы" : "Проекты");
    for (const tree of programLayoutItems(group, hidden)) {
      if (isTreeArchived(tree.id)) continue;
      const number = options.childElementCount + 1;
      const name = grouped.tree_names?.[tree.id];
      const option = new Option(`${name || `Дерево ${number}`} — ${tree.title}`, tree.id);
      option.dataset.name = name || "";
      option.dataset.number = number;
      options.append(option);
    }
    if (options.childElementCount) groups.push(options);
  }
  select.replaceChildren(...groups);
  syncTreeContext(currentId);
}

function treeNumberLabel(number) {
  return `${document.documentElement.lang === "en" ? "Tree" : "дерево"} ${number}`;
}

function syncTreeContext(id) {
  const panel = document.getElementById("experiments-workspace");
  if (panel && !panel.hidden && panel.dataset.project !== (id || "")) {
    panel.open(id);
    void syncWorkspaceChatContext();
  }
  const select = document.getElementById("tree-context-select");
  const path = document.getElementById("tree-context");
  select.value = id || "";
  const option = select.selectedOptions[0];
  path.hidden = !select.options.length;
  const program = path.querySelector(".tree-context__program");
  program.textContent = program.title = option?.parentElement.label || "";
  const tree = path.querySelector(".tree-context__name");
  tree.textContent = option ? option.dataset.name || treeNumberLabel(option.dataset.number) : "";
  tree.title = option?.textContent || "";
  for (const element of [program, tree, ...path.querySelectorAll(".tree-context__trail > span")]) {
    element.hidden = !option;
  }
}

function setActiveProjectInList(id) {
  updateKnowledgeIndicator();
  syncTreeContext(id);
  const canvasButton = document.getElementById("btn-project-canvas");
  if (canvasButton) canvasButton.disabled = !id;
  document.querySelectorAll(".lab-project-frame, .lab-tree-edges, .lab-project-nodes").forEach((el) => {
    const active = el.dataset.projectId === id;
    el.classList.toggle("is-active", active);
    if (el.classList.contains("lab-project-frame")) {
      el.setAttribute("aria-pressed", String(active));
    }
  });
  document.querySelectorAll(".nodes-layer .node-wrap[data-project-id]").forEach((wrap) => {
    wrap.classList.toggle("is-active-tree", wrap.dataset.projectId === id);
  });
  researchChatNavigation?.render(mainConversations);
  const selectedBranch = state.literatureBranchId;
  document.querySelectorAll(".project-list__btn").forEach((btn) => {
    const isComposite =
      id?.startsWith("composite:") &&
      btn.dataset.compositeId === id.slice("composite:".length);
    const isProject = btn.dataset.projectId === id;
    const isBranch =
      Boolean(btn.dataset.branchId) && btn.dataset.branchId === selectedBranch;
    const active = isComposite || isProject || isBranch;
    btn.classList.toggle("is-active", active);
    if (active) btn.setAttribute("aria-current", "true");
    else btn.removeAttribute("aria-current");
  });
}

function setProjectsSidebarOpen(open) {
  const sidebar = document.getElementById("projects-sidebar");
  const toggle = document.getElementById("btn-projects-toggle");
  const workspace = document.getElementById("workspace");
  sidebar?.classList.toggle("is-open", open);
  workspace?.classList.toggle("is-projects-open", open);
  if (toggle) {
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.setAttribute("aria-label", open ? "Свернуть панель проектов" : "смотреть все проекты");
  }
}

const PROJECT_TAG_RE = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

function validateProjectTag(tag) {
  const value = String(tag || "").trim();
  if (!value) return "Введите тег проекта";
  if (!PROJECT_TAG_RE.test(value)) {
    return "Тег: только латиница, цифры, _ и -; без пробелов; начинается с буквы";
  }
  return "";
}

function populateCreateProjectPrograms() {
  const select = document.getElementById("create-project-program-select");
  if (!select) return;
  const groups = state.lab?.grouped?.groups || [];
  const options = ['<option value="">— без программы —</option>'];
  for (const group of groups) {
    if (!group?.id) continue;
    options.push(
      `<option value="${escapeHtml(group.id)}">${escapeHtml(group.title || group.id)}</option>`
    );
  }
  select.innerHTML = options.join("");
}

function setCreateProjectProgramMode(mode) {
  const existing = mode === "existing";
  const select = document.getElementById("create-project-program-select");
  const newInput = document.getElementById("create-project-program-new");
  if (select) select.disabled = !existing;
  if (newInput) newInput.disabled = existing;
}

let createTreePosition = null;

function openCreateProjectModal(position = null) {
  createTreePosition = position;
  const form = document.getElementById("create-project-form");
  const errorEl = document.getElementById("create-project-error");
  const tagInput = document.getElementById("create-project-tag");
  form?.reset();
  if (errorEl) {
    errorEl.textContent = "";
    errorEl.classList.add("hidden");
  }
  tagInput?.classList.remove("field-invalid");
  populateCreateProjectPrograms();
  if (position) form.program_id.value = position.programId;
  const existingRadio = form?.querySelector('input[name="program_mode"][value="existing"]');
  if (existingRadio instanceof HTMLInputElement) existingRadio.checked = true;
  setCreateProjectProgramMode("existing");
  showModal("create-project-modal");
  document.getElementById("create-project-title-input")?.focus();
}

async function submitCreateProjectForm(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const errorEl = document.getElementById("create-project-error");
  const tagInput = document.getElementById("create-project-tag");
  const title = form.title.value.trim();
  const description = form.description.value.trim();
  const tag = form.tag.value.trim();
  const programMode = form.program_mode.value;
  const tagError = validateProjectTag(tag);

  if (errorEl) {
    errorEl.textContent = "";
    errorEl.classList.add("hidden");
  }
  tagInput?.classList.remove("field-invalid");

  if (!title) {
    if (errorEl) {
      errorEl.textContent = "Введите название проекта";
      errorEl.classList.remove("hidden");
    }
    return;
  }
  if (tagError) {
    tagInput?.classList.add("field-invalid");
    if (errorEl) {
      errorEl.textContent = tagError;
      errorEl.classList.remove("hidden");
    }
    return;
  }

  let programId = null;
  let programTitle = null;
  if (programMode === "existing") {
    programId = form.program_id.value.trim() || null;
  } else {
    programTitle = form.program_title.value.trim();
    if (!programTitle) {
      if (errorEl) {
        errorEl.textContent = "Введите название новой программы";
        errorEl.classList.remove("hidden");
      }
      return;
    }
  }

  const submitBtn = document.getElementById("create-project-submit");
  if (submitBtn) submitBtn.disabled = true;
  setStatus("Открываем интервью…");
  try {
    hideModal("create-project-modal");
    await openLocalTreeInterview({
      title, description, tag, programId, programTitle,
      onCreated: createTreePosition && !programTitle && (programId || "") === createTreePosition.programId
        ? async id => {
          const { programId, beforeId } = createTreePosition;
          const grouped = await KoiApi.listProjectsGrouped();
          const members = programId ? grouped.groups.find(group => group.id === programId)?.projects : grouped.ungrouped;
          if (members?.some(project => project.id === id)) {
            await KoiApi.moveProgramTree(id, programId, programId, beforeId);
          }
        } : null,
      onBack: () => showModal("create-project-modal"),
    });
    setStatus("Настройка дерева исследования");
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err.message || "Не удалось создать проект";
      errorEl.classList.remove("hidden");
    }
    setStatus(err.message || "Не удалось создать проект", true);
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

function initCreateProjectModal() {
  const viewport = document.getElementById("mindmap-viewport");
  if (viewport && !isHubMode()) viewport.addEventListener("contextmenu", event => {
    if (event.defaultPrevented || organizer.view || event.target.closest(
      ".node-wrap, .kanban-card, .kanban-below, .canvas-subgraph, .canvas-inline-child, input, textarea, [contenteditable=true], button:not(.lab-project-frame)"
    )) return;
    event.preventDefault();
    const frames = [...viewport.querySelectorAll(".lab-project-frame")];
    const distance = frame => {
      const r = frame.getBoundingClientRect();
      return Math.hypot(Math.max(r.left - event.clientX, 0, event.clientX - r.right),
        Math.max(r.top - event.clientY, 0, event.clientY - r.bottom));
    };
    const nearest = frames.reduce((best, frame) => !best || distance(frame) < distance(best) ? frame : best, null);
    const programId = nearest?.dataset.programId || "";
    const beforeId = frames.slice(frames.indexOf(nearest) + 1)
      .find(frame => frame.dataset.programId === programId)?.dataset.projectId || null;
    document.getElementById("canvas-field-menu")?.hidePopover();
    const menu = document.createElement("div");
    menu.id = "canvas-field-menu";
    menu.className = "ctx canvas-child-type-menu";
    menu.popover = "manual";
    menu.innerHTML = '<button type="button" data-paste>Вставить</button><hr><button type="button" data-create>Создать новое дерево</button>';
    const paste = menu.querySelector("[data-paste]");
    const source = organizer.clipboard;
    paste.disabled = !source || (!programId && isCompositeVirtualId(source.id));
    paste.onclick = () => {
      menu.hidePopover();
      void moveCanvasTree(source.id, source.programId, programId, beforeId, "Дерево вставлено");
    };
    const create = menu.querySelector("[data-create]");
    create.onclick = () => {
      menu.hidePopover();
      openCreateProjectModal({ programId, beforeId });
    };
    const dismissal = new AbortController();
    document.addEventListener("pointerdown", e => {
      if (!menu.contains(e.target)) menu.hidePopover();
    }, { capture: true, signal: dismissal.signal });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") { menu.hidePopover(); viewport.focus(); }
    }, { signal: dismissal.signal });
    menu.addEventListener("toggle", e => {
      if (e.newState === "closed") { dismissal.abort(); menu.remove(); }
    });
    document.body.append(menu);
    menu.showPopover();
    menu.style.inset = `${Math.max(4, Math.min(event.clientY, innerHeight - menu.offsetHeight - 4))}px auto auto ${Math.max(4, Math.min(event.clientX, innerWidth - menu.offsetWidth - 4))}px`;
    create.focus({ preventScroll: true });
  });
  document.getElementById("btn-new-project")?.addEventListener("click", () => {
    const programs = (state.lab?.grouped?.groups || [])
      .filter((group) => group?.id)
      .map((group) => ({ id: group.id, title: group.title || group.id }));
    void openNewProjectWizard(programs).then((opened) => {
      if (!opened) openCreateProjectModal();
    });
  });
  document.getElementById("create-project-form")?.addEventListener("submit", (e) => {
    void submitCreateProjectForm(e);
  });
  document.querySelectorAll('#create-project-form input[name="program_mode"]').forEach((el) => {
    el.addEventListener("change", () => {
      if (el instanceof HTMLInputElement && el.checked) {
        setCreateProjectProgramMode(el.value);
      }
    });
  });
  document.getElementById("create-project-tag")?.addEventListener("input", (e) => {
    const input = e.currentTarget;
    const hint = document.getElementById("create-project-tag-hint");
    const errorEl = document.getElementById("create-project-error");
    const err = validateProjectTag(input.value);
    input.classList.toggle("field-invalid", Boolean(err) && input.value.trim().length > 0);
    if (hint) {
      hint.textContent = err && input.value.trim()
        ? err
        : "Латиница, цифры, _ и -; без пробелов; с буквы.";
    }
    if (errorEl && !errorEl.textContent) {
      errorEl.classList.add("hidden");
    }
  });
}

function initProjectsSidebar() {
  const saved = localStorage.getItem(PROJECTS_SIDEBAR_KEY);
  setProjectsSidebarOpen(saved === "open");

  document.getElementById("btn-projects-toggle")?.addEventListener("click", () => {
    const open = !document.getElementById("projects-sidebar")?.classList.contains("is-open");
    setProjectsSidebarOpen(open);
    localStorage.setItem(PROJECTS_SIDEBAR_KEY, open ? "open" : "closed");
  });

  document.getElementById("projects-archive-bar")?.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-archive-nav]");
    if (!nav) return;
    projectsArchiveOpen = nav.dataset.archiveNav === "open";
    const workspace = document.getElementById("workspace");
    if (workspace.classList.contains("compact-chat")) {
      toggleAgentChatPanel(false);
      workspace.classList.toggle("is-managing-trees", projectsArchiveOpen);
    }
    void loadProjectList(state.project?.id);
  });

  document.getElementById("project-list")?.addEventListener("click", (e) => {
    const archiveBtn = e.target.closest(".project-list__archive");
    if (archiveBtn) {
      e.preventDefault();
      e.stopPropagation();
      const treeId = archiveBtn.dataset.treeId;
      if (treeId) void setTreeArchived(treeId, archiveBtn.dataset.archiveAction === "in");
      return;
    }
    const pullBtn = e.target.closest(".project-list__pull");
    if (pullBtn) {
      e.preventDefault();
      e.stopPropagation();
      const projectId = pullBtn.dataset.pullProjectId;
      if (projectId) void runTreeProjectSync(projectId);
      return;
    }
    const branchBtn = e.target.closest("[data-branch-id]");
    if (branchBtn) {
      const branchId = branchBtn.dataset.branchId;
      if (!branchId) return;
      // Stay on the merged composite tree; only retarget Related Work navigation.
      const parentComposite = branchBtn
        .closest(".project-list__item--composite")
        ?.querySelector("[data-composite-id]")?.dataset?.compositeId;
      if (parentComposite) {
        const virtualId = compositeVirtualId(parentComposite);
        const afterSelect = () => selectLiteratureBranch(branchId);
        if (virtualId !== state.project?.id) {
          void switchComposite(parentComposite).then(afterSelect);
        } else {
          afterSelect();
        }
      } else {
        selectLiteratureBranch(branchId);
      }
      return;
    }
    const compositeBtn = e.target.closest("[data-composite-id]");
    if (compositeBtn) {
      const compositeId = compositeBtn.dataset.compositeId;
      if (!compositeId) return;
      const virtualId = `composite:${compositeId}`;
      if (virtualId !== state.project?.id) void switchComposite(compositeId);
      else if (state.lab?.projectsById) void focusLabProject(virtualId, { animate: true });
      return;
    }
    const btn = e.target.closest(".project-list__btn");
    if (!btn) return;
    const id = btn.dataset.projectId;
    if (!id) return;
    if (id !== state.project?.id) void switchProject(id);
    else if (state.lab?.projectsById) void focusLabProject(id, { animate: true });
  });
}

async function switchComposite(compositeId) {
  const virtualId = compositeVirtualId(compositeId);
  setStatus("Загрузка…");
  try {
    if (state.lab?.projectsById) {
      await focusLabProject(virtualId, { animate: true, reload: true });
    } else {
      state.project = await KoiApi.getComposite(compositeId);
      setActiveProjectInList(virtualId);
      renderMindmap();
    }
    setStatus("");
    updatePaperReviewLink();
    updateAgentChatScope();
    void refreshAgentChat();
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function switchProject(id) {
  setStatus("Загрузка…");
  try {
    if (state.lab?.projectsById) {
      await focusLabProject(id, { animate: true, reload: true });
    } else {
      state.project = await KoiApi.getProject(id);
      setActiveProjectInList(id);
      renderMindmap();
    }
    setStatus("");
    updatePaperReviewLink();
    updateAgentChatScope();
    void refreshAgentChat();
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function closeReportModal() {
  if (await saveCardReport() !== false) closeCardReport();
}

let agentChatItems = [];
let agentChatPollTimer = null;
let agentChatDisplayedProjectId = null;
let lastAgentChatInboxMessage = "";
const AGENT_CHAT_POLL_MS = 1500;
let appSettings = {
  agent_chat_mode: "local",
  cursor_api_key_configured: false,
  cursor_api_key_masked: null,
  cursor_api_key_url: "https://cursor.com/dashboard/integrations",
  cursor_sdk_installed: false,
  agent_worker_running: false,
  chat_inbox_bootstrap_prompt: "",
  chat_inbox_configured: false,
  chat_inbox_watcher_running: false,
  inbox_bootstrap_prompt: "",
  inbox_loop_prompt: "",
  inbox_pending_command: "",
  inbox_configured: false,
  inbox_pending_counts: { agent_chat: 0, related_work: 0, paper: 0 },
  paper_inbox_bootstrap_prompt: "",
  paper_inbox_configured: false,
  paper_inbox_watcher_running: false,
};

function isApiAgentMode() {
  return appSettings.agent_chat_mode === "api";
}

function isLocalAgentMode() {
  return appSettings.agent_chat_mode === "local";
}

function isInboxAgentMode() {
  return appSettings.agent_chat_mode === "cursor_inbox";
}

function isCursorIdeAgentMode() {
  return appSettings.agent_chat_mode === "cursor_ide";
}

async function copyInboxBootstrap(targetStatusEl) {
  const text =
    appSettings.chat_inbox_bootstrap_prompt ||
    appSettings.inbox_bootstrap_prompt ||
    "Загрузите настройки (обновите страницу) или выполните: python -m koi.agent_chat.inbox_cli bootstrap";
  try {
    await navigator.clipboard.writeText(text);
    if (targetStatusEl) {
      targetStatusEl.textContent = "Скопировано — вставьте в новый чат «ResearcherOS Chat Inbox» в Cursor.";
      setTimeout(() => {
        if (targetStatusEl.textContent.startsWith("Скопировано")) targetStatusEl.textContent = "";
      }, 5000);
    }
    return true;
  } catch {
    if (targetStatusEl) targetStatusEl.textContent = "Не удалось скопировать — попробуйте ещё раз.";
    return false;
  }
}

function storeAgentChatInboxMessage(message) {
  lastAgentChatInboxMessage = String(message || "").trim();
}

function showAgentChatInboxPrompt(message) {
  const box = document.getElementById("agent-chat-inbox-prompt");
  if (!box) return;
  const trimmed = String(message || "").trim();
  if (!trimmed || !isInboxAgentMode()) {
    box.classList.add("hidden");
    lastAgentChatInboxMessage = "";
    return;
  }
  storeAgentChatInboxMessage(trimmed);
  box.classList.remove("hidden");
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function copyAgentChatInboxPrompt(statusEl) {
  const text = lastAgentChatInboxMessage;
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    if (statusEl) {
      statusEl.textContent = "Скопировано — вставьте в чат ResearcherOS Chat Inbox.";
      setTimeout(() => {
        if (statusEl.textContent.startsWith("Скопировано")) statusEl.textContent = "";
      }, 5000);
    }
    return true;
  } catch {
    if (statusEl) statusEl.textContent = "Не удалось скопировать.";
    return false;
  }
}

const INBOX_HINT_DISMISSED_KEY = "koi_inbox_hint_dismissed";
const INBOX_CONFIGURED_KEY = "koi_chat_inbox_configured";

function isInboxHintDismissed() {
  try {
    return localStorage.getItem(INBOX_HINT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function isInboxConfigured() {
  return Boolean(appSettings.chat_inbox_configured);
}

function isChatInboxWatcherRunning() {
  return Boolean(appSettings.chat_inbox_watcher_running);
}

function isChatInboxOperational() {
  return isInboxConfigured() && isChatInboxWatcherRunning();
}

function ensureChatInboxBootstrapCached() {
  const bootstrap =
    appSettings.chat_inbox_bootstrap_prompt || appSettings.inbox_bootstrap_prompt || "";
  if (bootstrap && !lastAgentChatInboxMessage) {
    storeAgentChatInboxMessage(bootstrap);
  }
}

async function markInboxConfigured() {
  try {
    const data = await KoiApi.setInboxConfigured(true, "chat");
    appSettings = { ...appSettings, ...data, chat_inbox_configured: true, inbox_configured: true };
  } catch {
    appSettings.chat_inbox_configured = true;
    appSettings.inbox_configured = true;
  }
  try {
    localStorage.setItem(INBOX_CONFIGURED_KEY, "1");
    localStorage.setItem(INBOX_HINT_DISMISSED_KEY, "1");
  } catch {
    /* private mode */
  }
  updateAgentChatInboxNotice();
}

function dismissInboxHint() {
  try {
    localStorage.setItem(INBOX_HINT_DISMISSED_KEY, "1");
  } catch {
    /* private mode */
  }
  updateAgentChatInboxNotice();
}

function showInboxHint() {
  try {
    localStorage.removeItem(INBOX_HINT_DISMISSED_KEY);
  } catch {
    /* private mode */
  }
  const box = document.getElementById("agent-chat-inbox-notice");
  const showHint = document.getElementById("agent-chat-inbox-show-hint");
  if (box && isInboxAgentMode()) {
    ensureChatInboxBootstrapCached();
    box.classList.remove("hidden");
    showHint?.classList.add("hidden");
  }
}

function updateAgentChatInboxNotice() {
  const box = document.getElementById("agent-chat-inbox-notice");
  const showHint = document.getElementById("agent-chat-inbox-show-hint");
  const keyNotice = document.getElementById("agent-chat-key-notice");
  if (!box) return;

  if (!isInboxAgentMode()) {
    box.classList.add("hidden");
    showHint?.classList.add("hidden");
    return;
  }

  if (isChatInboxOperational()) {
    box.classList.add("hidden");
    showHint?.classList.remove("hidden");
    return;
  }

  ensureChatInboxBootstrapCached();

  const dismissed = isInboxHintDismissed() && isInboxConfigured();
  box.classList.toggle("hidden", dismissed);
  showHint?.classList.toggle("hidden", !dismissed);

  if (keyNotice) {
    keyNotice.classList.add("hidden");
    keyNotice.textContent = "";
  }

  const label = box.querySelector(".agent-chat-inbox-title");
  if (label) {
    label.textContent = isInboxConfigured()
      ? "Chat Inbox: watcher не запущен"
      : "Chat Inbox не настроен";
  }

  if (dismissed) return;

  const watcherEl = document.getElementById("agent-chat-inbox-watcher-status");
  if (watcherEl) {
    watcherEl.classList.remove("is-ok", "is-warn");
    if (isInboxConfigured()) {
      watcherEl.textContent =
        "Inbox отмечен, но watcher не запущен. Выполните ./scripts/koi-serve.sh start и loop в ResearcherOS Chat Inbox.";
      watcherEl.classList.add("is-warn");
    } else {
      watcherEl.textContent =
        "Один раз: скопируйте сообщение → ResearcherOS Chat Inbox → tail -f agent-chat-watch.log → «Inbox готов».";
    }
  }
}

function agentChatPendingLabel(item) {
  if (item?.status === "processing") return "";
  if (isLocalAgentMode()) return "Агент запускается…";
  if (isApiAgentMode()) return "Агент обрабатывает…";
  if (isInboxAgentMode()) {
    if (!isInboxConfigured()) return "Отправлено — настройте Chat Inbox";
    if (!isChatInboxWatcherRunning()) return "Watcher не запущен — koi-serve.sh start";
    return "В очереди — ждём ResearcherOS Chat Inbox…";
  }
  return "Ожидает агента в Cursor (hooks)…";
}

function agentChatDeliveryHtml(item) {
  const status = item?.status || "pending";
  if (status === "answered") return "";
  const read = status === "processing";
  const title = read ? "Прочитано агентом" : "Отправлено";
  return (
    `<span class="agent-chat-delivery" title="${title}" aria-label="${title}">` +
    `<span class="agent-chat-check is-sent" aria-hidden="true">✓</span>` +
    (read ? `<span class="agent-chat-check is-read" aria-hidden="true">✓</span>` : "") +
    `</span>`
  );
}

function agentChatTypingHtml(item) {
  if (item?.awaitingDecision) {
    return '<div class="agent-chat-reply--pending agent-chat-typing" role="status">Агент ждёт вашего решения</div>';
  }
  return '<div class="agent-chat-reply--pending agent-chat-typing" role="status">' +
    '<span>Агент отвечает</span>' +
    '<span class="agent-chat-typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
}

let knowledgeChatContext = null;

async function openKnowledgeChat({list = false, projectId = knowledgeState.projectId || state.project?.id, path = knowledgeState.docPath, question = ""} = {}) {
  if (!projectId || isCompositeVirtualId(projectId) || !mainConversations) return;
  knowledgeChatContext = {projectId, path, question, trigger: document.activeElement};
  const context = knowledgeChatContext;
  document.body.classList.add("has-knowledge-chat");
  await syncWorkspaceChatContext();
  if (knowledgeChatContext !== context) return;
  if (list) {
    document.getElementById("workspace").classList.remove("is-chat-list-hidden", "is-managing-trees");
    if (rqBellPanelOpen) setRqBellPanelOpen(false);
  }
  toggleAgentChatPanel(!list);
  updateAgentChatScope();
}

function agentChatContext() {
  const paperScope = mainConversations?.row || mainConversations?.contextScope;
  if (paperScope?.kind === "paper") {
    return {method_id: null, node_id: null, label: mainConversations.contextTitle || "Чат статьи"};
  }
  if (paperScope?.kind === "knowledge") {
    return {method_id: null, node_id: null, label: paperScope.document_path || paperScope.knowledge_paths?.[0] || "База знаний проекта"};
  }
  if (["literature_chat", "literature"].includes(paperScope?.kind)) {
    return {method_id: null, node_id: null, label: paperScope.review_id || paperScope.literature_run_id || "Литература"};
  }
  const conversation = mainConversations?.row;
  const projectId = conversation?.project_id || mainConversations?.contextScope?.project_id;
  const boardId = paperScope?.board_id;
  const scopedProject = state.project?.id === projectId ? state.project : null;
  const board = scopedProject?.boards?.[boardId];
  if (board) {
    const cardId = paperScope?.card_id;
    const card = cardId && board.cards.find(card => card.id === cardId);
    const node = scopedProject.nodes.find(node => node.id === board.owner_node_id);
    return {method_id: board.owner_node_id, node_id: board.owner_node_id,
      label: [cardId ? "Чаты карточки" : "Чаты метода", card?.title || node?.title].filter(Boolean).join(" · ")};
  }
  if (paperScope || !agentChatProjectId() || agentChatProjectId() !== primaryMemberProjectId()) {
    return { method_id: null, node_id: null, label: null };
  }
  const project = state.project;
  if (!project) return { method_id: null, node_id: null, label: null };

  const methodId =
    state.kanbanNodeId ||
    state.questionsNodeId ||
    (() => {
      const n = project.nodes?.find((x) => x.id === state.activeNodeId);
      return n?.node_type === "method" ? n.id : null;
    })();

  const nodeId = state.activeNodeId || state.kanbanNodeId || state.questionsNodeId || null;
  let label = null;
  if (methodId) {
    const m = project.nodes?.find((x) => x.id === methodId);
    if (m) label = `Контекст: метод «${m.title}»`;
  } else if (nodeId) {
    const n = project.nodes?.find((x) => x.id === nodeId);
    if (n) label = `Контекст: ${TYPE_LABELS[n.node_type] || n.node_type} «${n.title}»`;
  }
  return { method_id: methodId || null, node_id: nodeId, label };
}

function formatAgentChatTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("ru-RU");
  } catch {
    return iso;
  }
}

function agentChatHasPending() {
  return agentChatItems.some((i) => i.status !== "answered");
}

const AGENT_CHAT_SCROLL_THRESHOLD = 64;

function agentChatLogNearBottom(log) {
  if (!log) return true;
  return log.scrollHeight - log.scrollTop - log.clientHeight <= AGENT_CHAT_SCROLL_THRESHOLD;
}

function agentChatContextSuggestionsHtml(item) {
  const proposal = item.context_suggestions;
  if (item.status !== "answered" || !proposal?.options?.length || proposal.resolved || mainConversations.row?.project_id || mainConversations.row?.context_suggestions_dismissed) return "";
  const buttons = proposal.options.map((option, index) =>
    `<button type="button" class="btn agent-chat-context-option" data-context-option="${index}">` +
    `<span>Программа: ${escapeHtml(option.program_title)}</span>` +
    `<strong>Дерево: ${escapeHtml(option.tree_title)}</strong>` +
    (option.method_title ? `<span>Метод: ${escapeHtml(option.method_title)}</span>` : "") +
    `<span class="agent-chat-context-action">${proposal.awaiting_selection ? "Выбрать и продолжить" : "Связать чат"} →</span></button>`
  ).join("");
  return `<section class="agent-chat-context-suggestions" aria-label="Предложенные контексты">` +
    `<p>${proposal.awaiting_selection ? "Где продолжить работу?" : "Похоже, вопрос относится к…"}</p>` + buttons +
    `<button type="button" class="btn agent-chat-context-dismiss" data-context-option="general">${mainConversations.row?.program_id ? "Без привязки к дереву" : "Оставить общим"}</button>` +
    `<p role="status" data-context-error></p></section>`;
}

async function chooseAgentChatContext(event) {
  const button = event.target.closest('[data-context-option]');
  if (!button) return;
  const box = button.closest('.agent-chat-context-suggestions');
  const cid = mainConversations.row?.id;
  if (!cid || box.dataset.busy) return;
  box.dataset.busy = "true";
  box.querySelectorAll('button').forEach(b => b.disabled = true);
  try {
    const data = await KoiApi.chooseConversationContext(cid, {
      item_id: button.closest('[data-id]').dataset.id,
      option: button.dataset.contextOption === "general" ? null : Number(button.dataset.contextOption),
    });
    if (cid !== mainConversations.row?.id) return;
    mainConversations.row = data.item;
    await researchChatNavigation?.focusConversation(data.item);
    await refreshAgentChat({scrollToBottom: true});
    document.getElementById('agent-chat-input').focus();
  } catch (error) {
    if (box.isConnected) {
      box.querySelector('[data-context-error]').textContent = error.message;
      delete box.dataset.busy;
      box.querySelectorAll('button').forEach(b => b.disabled = false);
    }
  }
}

function outsideChanges(item) {
  if (!item.outside_changes?.length) return "";
  const en = document.documentElement.lang === "en";
  const names = en ? {created: "Created", modified: "Changed", deleted: "Deleted"} : {created: "Создан", modified: "Изменён", deleted: "Удалён"};
  const area = item.card_id ? "текущая карточка и её отчёт" : item.board_id ? "текущий канбан" : "материалы текущего чата";
  const files = item.outside_changes.map(change =>
    `<p>${names[change.kind]} · ${escapeHtml(change.name)}<br><button type="button" class="btn" data-review-change="${escapeHtml(change.id)}" data-turn="${escapeHtml(item.id)}">${en ? "Review changes" : "Посмотреть изменения"}</button></p>`).join("");
  if (en) return `<div class="agent-chat-reply agent-chat-reply--warning trust-warning" role="status"><strong>⚠ Changes outside this chat’s scope</strong><p>You or another agent may have edited these files while OpenCode was running. Review changes before restoring.</p>${files}</div>`;
  return `<div class="agent-chat-reply agent-chat-reply--warning trust-warning" role="status"><strong>⚠ Изменения вне области чата</strong><p>Область правок — ${area}${item.project_id ? ` в дереве «${escapeHtml(item.project_id)}»` : ""}. Во время работы OpenCode эти файлы могли изменить вы или другой агент. Сравните версии перед отменой.</p>${files}</div>`;
}

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-review-change]");
  if (!button) return;
  const {turn, reviewChange} = button.dataset;
  const dialog = document.createElement("dialog");
  dialog.className = "agent-advanced trust-review";
  dialog.setAttribute("aria-label", "Изменения вне области чата");
  dialog.innerHTML = `<h2>Проверка изменений</h2><p></p><pre class="aq-code"></pre><output role="status">Загрузка…</output>
    <div class="aq-actions"><button type="button" data-cancel>Закрыть</button><button type="button" class="aq-save" hidden>Отменить изменение</button></div>`;
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
  dialog.showModal();
  const status = dialog.querySelector("output");
  const undo = dialog.querySelector(".aq-save");
  try {
    const data = await KoiApi.reviewChange(turn, reviewChange);
    dialog.querySelector("p").textContent = data.name;
    dialog.querySelector("pre").textContent = data.diff ?? "Предпросмотр недоступен для этого файла.";
    status.textContent = data.can_undo ? "" : "Отмена доступна после завершения запроса для обычных текстовых файлов.";
    undo.textContent = data.kind === "created" ? "Удалить созданный файл" : "Восстановить версию до запуска";
    undo.hidden = !data.can_undo;
    undo.onclick = async () => {
      const action = data.kind === "created" ? "Удалить созданный файл" : "Восстановить прежнюю версию";
      if (!confirm(`${action} «${data.name}»?`)) return;
      undo.disabled = true;
      try {
        await KoiApi.reviewChange(turn, reviewChange, true);
        dialog.close();
        void refreshAgentChat();
        if (cardConversations?.row) void refreshReportInterview();
      } catch (error) { status.textContent = error.message; }
    };
  } catch (error) { status.textContent = error.message; }
});

function agentChatCardLinkHtml(item, conversation) {
  const scope = item.card_id ? item : conversation;
  const links = [...(item.card_links || [])];
  if (scope?.project_id && scope.board_id && scope.card_id && !links.some(link =>
    link.project_id === scope.project_id && link.board_id === scope.board_id && link.card_id === scope.card_id)) links.unshift(scope);
  return links.map(link => {
    const params = new URLSearchParams({ project: link.project_id, board: link.board_id, card: link.card_id });
    if (new URLSearchParams(location.search).has("desktop")) params.set("desktop", "1");
    const label = link.title ? `Открыть карточку «${link.title}»` : "Открыть карточку";
    return `<p class="agent-chat-card-source"><a class="agent-chat-card-link" data-chat-card-link href="?${escapeHtml(params.toString())}">${escapeHtml(label)}</a></p>`;
  }).join("");
}

async function openChatCard(params) {
  const projectId = params.get("project"), cardId = params.get("card");
  if (!projectId || !params.get("board") || !cardId) return;
  if (await saveCardReport() === false) return;
  try {
    const grouped = state.lab?.grouped;
    const target = resolveRequestedBranchId(projectId, grouped)
      ? resolvePreferredProjectId(projectId, grouped, state.lab.projectsById) : projectId;
    await focusLabProject(target, { reload: true });
    const matches = board => boardWriteProjectId(board) === projectId && board.cards.some(card => card.id === cardId);
    let board = getBoard(state.project, params.get("board"));
    if (!board || !matches(board)) board = Object.values(state.project.boards || {}).find(matches);
    const node = board && state.project.nodes.find(node => node.id === board.owner_node_id);
    if (!node) throw new Error("Card not found");
    openKanbanModal(node);
    await openCardReport(getBoardCard(board, cardId), board);
    if (state.reportCardId !== cardId || document.getElementById("card-report-modal").classList.contains("hidden")) return;
    const title = document.getElementById("card-report-card-title");
    title.tabIndex = -1;
    title.focus();
  } catch {
    setStatus("Не удалось открыть карточку. Проверьте, что дерево подключено, а карточка не удалена.", true);
  }
}

let gitSelectionToken;
const gitPublishLabel = "Создать ветку и отправить";
const gitSelection = new Set();
const gitSubmitting = new Map();

let gitView = {};
const gitScopeArea = {experiments: "Эксперименты", paper: "Статья", canvas: "Холст",
  literature_chat: "Литература", knowledge: "База знаний"};

function gitPanelHtml(row) {
  const panel = row.git_panel;
  if (!panel) return escapeHtml(row.git_error || "Проверяем состояние Git…");
  const scope = mainConversations.contextScope || {};
  const area = gitScopeArea[scope.kind] || "Дерево";
  const key = JSON.stringify([row.id, scope]);
  const selectionKey = JSON.stringify([row.id, row.git_snapshot, panel.plans?.map(p => p.id)]);
  if (gitSelectionToken !== selectionKey) {
    gitSelection.clear();
    gitSelectionToken = selectionKey;
  }
  if (gitView.key !== key) gitView = {key, direction: panel.behind ? "incoming" : "outgoing",
    filter: scope.card_id ? "card" : scope.board_id ? "method" : "tree", open: new Set([area])};
  const incoming = gitView.direction === "incoming";
  const busy = gitSubmitting.has(row.id) || row.pending;
  const action = (id, label, disabled) => `<button type="button" class="btn btn-primary" data-git-action="${id}" ${busy || disabled ? "disabled" : ""}>${escapeHtml(label)}</button>`;
  if (row.git_conflicts && row.git_conflicts === row.git_snapshot)
    return `<p>Какие версии сохранить при конфликте?</p>${action("merge-local","Локальные")}${action("merge-remote","Входящие")}`;
  if (gitSubmitting.has(row.id) || agentChatItems.some(i => i.status !== "answered" && i.purpose === "git_chat"))
    return '<div class="git-sync-progress" role="status"><progress aria-label="Синхронизация с Git"></progress>Идёт синхронизация с Git…</div>';
  const all = [...(panel.plans || []), ...panel.outgoing.map(item => ({...item, area:"Дерево"}))];
  const selected = all.filter(item => gitSelection.has(item.id));
  const history = panel.history?.[gitView.direction] || [];
  const visible = item => gitView.filter === "tree" || (gitView.filter === "card" ?
    item.card === scope.board_id + "/" + scope.card_id : item.card?.startsWith(scope.board_id + "/"));
  const names = [...new Set([area, ...Object.keys(panel.areas || {}), ...all.map(i => i.area)])];
  const tabs = [["incoming","Входящие"],["outgoing","Исходящие"]].map(([id,label]) =>
    `<button type="button" data-git-tab="${id}" aria-pressed="${gitView.direction === id}">${label}</button>`).join("");
  const filter = scope.board_id ? `<select aria-label="Область изменений" data-git-filter>${[["tree","Всё дерево"],["method","Метод"],["card","Карточка"]].filter(([id]) => id !== "card" || scope.card_id).map(([id,label]) =>
    `<option value="${id}" ${gitView.filter === id ? "selected" : ""}>${label}</option>`).join("")}</select>` : "";
  let sections = "";
  for (const name of names) {
    const index = gitAreaIndex(panel.areas?.[name] || [], incoming);
    const saved = history.filter(h => h.area === name && visible(h));
    const drafts = (incoming ? panel.incoming.map(i => ({...i,area:"Дерево"})) : all).filter(i => i.area === name && visible(i));
    // A single incoming commit owns all card summaries for this area.
    const items = incoming && saved.length === 1 && drafts.length
      ? [{...saved[0], label: [saved[0].label || saved[0].detail,
          ...drafts.map(d => [d.title, d.label || d.detail].filter(Boolean).join(" — "))].filter(Boolean).join(" · ")}]
      : [...drafts, ...saved];
    const count = gitView.filter === "tree" ? index.count :
      new Set(items.flatMap(i => i.paths)).size;
    const alert = panel.alerts?.[gitView.direction]?.includes(name);
    if (!count && !items.length && name !== area && !alert) continue;
    const code = encodeURIComponent(name);
    const open = gitView.open.has(name);
    const fileKey = i => row.id + "-" + gitView.direction + "-" + code + "-" + encodeURIComponent(i.id);
    const revisionOf = i => encodeURIComponent(JSON.stringify([i.title, i.detail, index.revision(i)]));
    const unread = !open && items.some(i => {
      try {
        const seen = localStorage.getItem("git-read:" + fileKey(i));
        return !seen || seen !== revisionOf(i);
      } catch { return true; }
    });
    const entries = !open ? "" : items.map((i, position) => {
      const proposed = !incoming && position < drafts.length;
      const id = encodeURIComponent(i.id);
      const revision = revisionOf(i);
      const description = i.label || i.detail || (incoming ? "Входящий коммит" : "Коммит готов к отправке");
      return `<li data-git-file="${fileKey(i)}" data-revision="${revision}"><label>
        ${proposed ? `<input type="checkbox" data-git-unit="${id}" ${gitSelection.has(i.id) ? "checked" : ""} ${busy ? "disabled" : ""}>` : ""}
        <span><strong>${escapeHtml(i.title)}</strong><small>${escapeHtml(description)}</small></span></label></li>`;
    }).join("");
    const generate = !incoming && drafts.some(i => i.file_group && !i.card) ?
      `<button type="button" class="git-generate" title="Сгенерировать разбиение на коммиты" aria-label="Сгенерировать коммиты · ${name}" data-git-action="generate" data-area="${code}" ${busy ? "disabled" : ""}>↻</button>` : "";
    const badge = drafts.length && !incoming ? `<span class="git-draft-count">${drafts.length} предл.</span>` : "";
    sections += `<div class="git-zone"><details class="git-area${unread ? " git-new" : ""}${alert && !items.length ? " git-attention" : ""}" data-zone="${code}" ${gitView.open.has(name) ? "open" : ""}>
      <summary><span>${escapeHtml(name)}</span><b>${count}</b><b>${saved.length || !badge ? saved.length : ""}${badge}</b></summary>
      ${!open ? "" : entries ? `<ul>${entries}</ul>` : `<p>${alert && gitView.filter !== "tree" ? "Изменения за пределами фильтра" : "Нет изменений"}</p>`}
      </details>${generate}</div>`;
  }
  const problem = panel.wrong_branch ? "Открыта другая ветка." : panel.merging ? "Слияние не завершено." :
    (incoming ? panel.incoming_problem : panel.history_problem || (panel.behind ? "Сначала получите входящие изменения." : ""));
  const label = panel.publish_branch ? gitPublishLabel : panel.ahead ? "Отправить все коммиты" : "Отправить";
  const footer = incoming ? action("pull", "Получить все · " + panel.behind, problem || !panel.behind) :
    action("push", label, problem || !(selected.length || panel.ahead));
  const info = incoming ? panel.authors.join(", ") : `Зон ${new Set(selected.map(i => i.area)).size} · Выбрано ${selected.length}`;
  return `<div class="git-tabs">${tabs}${filter}</div>
    <div class="git-columns"><span>Область</span><span>Файлы</span><span title="Сохранённые + предложенные">Коммиты</span></div>
    <div class="git-zones">${sections}</div>
    ${problem ? `<small class="git-problem">${escapeHtml(problem)}</small>` : ""}
    <div class="git-footer">${footer}<small>${escapeHtml(info)}</small></div>`;
}

let gitFileObserver;
const gitReadTimers = new Map();
const gitVisibleSince = new Map();

function watchGitFiles(log) {
  gitFileObserver?.disconnect();
  for (const timer of gitReadTimers.values()) clearTimeout(timer);
  gitReadTimers.clear();
  const files = log.querySelectorAll("[data-git-file]");
  const active = new Set([...files].map(file => file.dataset.gitFile));
  for (const id of gitVisibleSince.keys()) if (!active.has(id)) gitVisibleSince.delete(id);
  if (!files.length) return;
  gitFileObserver = new IntersectionObserver(entries => {
    for (const {target, intersectionRatio} of entries) {
      if (!target.isConnected) continue;
      const {gitFile, revision} = target.dataset;
      clearTimeout(gitReadTimers.get(target));
      if (document.hidden || intersectionRatio < 0.6 || !target.classList.contains("git-new")) {
        gitVisibleSince.delete(gitFile);
        continue;
      }
      if (gitVisibleSince.get(gitFile)?.revision !== revision)
        gitVisibleSince.set(gitFile, {revision, start: performance.now()});
      const elapsed = performance.now() - gitVisibleSince.get(gitFile).start;
      gitReadTimers.set(target, setTimeout(() => {
        if (document.hidden || !target.isConnected || !target.checkVisibility()) return;
        try { localStorage.setItem("git-read:" + target.dataset.gitFile, target.dataset.revision); } catch {}
        gitVisibleSince.delete(gitFile);
        target.classList.remove("git-new");
        const area = target.closest("details");
        area.classList.toggle("git-new", Boolean(area.querySelector("li.git-new")));
      }, Math.max(0, 1200 - elapsed)));
    }
  }, {root: log, threshold: 0.6});
  for (const file of files) {
    try { if (localStorage.getItem("git-read:" + file.dataset.gitFile) === file.dataset.revision) continue; } catch {}
    file.classList.add("git-new");
    file.closest("details").classList.add("git-new");
    gitFileObserver.observe(file);
  }
}

function bindGitPanel(log, row) {
  for (const tab of log.querySelectorAll("[data-git-tab]")) tab.onclick = () => {
    gitView.direction = tab.dataset.gitTab;
    renderAgentChatLog();
  };
  const filter = log.querySelector("[data-git-filter]");
  if (filter) filter.onchange = () => {
    gitView.filter = filter.value;
    gitSelection.clear();
    renderAgentChatLog();
  };
  for (const zone of log.querySelectorAll("[data-zone]")) zone.ontoggle = () => {
    if (!zone.isConnected) return;
    const name = decodeURIComponent(zone.dataset.zone);
    if (gitView.open.has(name) === zone.open) return;
    gitView.open[zone.open ? "add" : "delete"](name);
    renderAgentChatLog();
    log.querySelector(`[data-zone="${zone.dataset.zone}"] summary`)?.focus({preventScroll: true});
  };
  for (const checkbox of log.querySelectorAll("[data-git-unit]")) checkbox.onchange = () => {
    const id = decodeURIComponent(checkbox.dataset.gitUnit);
    gitSelection[checkbox.checked ? "add" : "delete"](id);
    renderAgentChatLog();
  };
  const review = document.querySelector("#git-chat-status button");
  review.disabled = Boolean(row.pending || gitSubmitting.has(row.id));
  for (const button of [review, ...log.querySelectorAll("[data-git-action]")]) {
    button.onclick = async () => {
      if (gitSubmitting.has(row.id) || row.pending) return;
      gitSubmitting.set(row.id, button.dataset.gitAction);
      const push = button.dataset.gitAction === "push";
      renderAgentChatLog({scrollToBottom: true});
      try {
        const res = await KoiApi.sendAgentQuestion({project_id: row.project_id, conversation_id: row.id,
          question: button.dataset.gitAction === "generate" ? "Сгенерируй коммиты · " + decodeURIComponent(button.dataset.area) : push ? (row.git_panel.publish_branch ? gitPublishLabel : "Отправить выбранные изменения") : button.dataset.gitAction === "review"
            ? "Проверить изменения" : button.dataset.gitAction === "merge-local"
              ? "Объединить с локальными вариантами" : button.dataset.gitAction === "merge-remote"
                ? "Объединить с входящими вариантами" : "Объединить изменения",
          git_snapshot: row.git_snapshot, git_selection: push ? [...gitSelection] : undefined});
        if (mainConversations.row?.id === row.id && res?.item) {
          agentChatItems = [res.item, ...agentChatItems.filter(i => i.id !== res.item.id)];
          syncAgentChatPolling();
        }
        await refreshAgentChat();
      } catch (err) { setAgentChatFormStatus(err.message, "error"); }
      finally { gitSubmitting.delete(row.id); renderAgentChatLog(); }
    };
  }
}

const knowledgeChatMarker = "\n\nКонтекст: база знаний проекта (knowledge/ и research.json).";

function knowledgeReplyText(answer) {
  // Older agents returned Markdown links to local project files.
  return (answer || "").replace(/\[([^\]\n]+)\]\((?:\/|file:\/\/|sandbox:\/|[A-Za-z]:[\\/]|(?:knowledge|reports)\/)[^\n]*?\.md\)/gi, "$1");
}

function chatAttachmentNames(names, canvas) {
  if (!canvas) return names;
  const result = [];
  for (let i = 0; i < names.length; i++) {
    const match = names[i].match(/^(Выделение · \d+)\.png$/);
    if (match && names[i + 1] === match[1] + ".json") {
      result.push(match[1]);
      i++;
    } else result.push(names[i]);
  }
  return result;
}

function renderAgentChatLog({ scrollToBottom = false } = {}) {
  if (agentChatItems.length && mainConversations?.deferWhileSelecting(renderAgentChatLog)) return;
  const log = document.getElementById("agent-chat-log");
  if (!log) return;
  const focusedCardLink = log.contains(document.activeElement) && document.activeElement.matches("[data-chat-card-link]") ? { id: document.activeElement.closest("article")?.dataset.id, href: document.activeElement.getAttribute("href") } : null;
  clearInlineLoaderHints(log);
  const stickToBottom = scrollToBottom || agentChatLogNearBottom(log);
  const prevScrollTop = log.scrollTop;
  const gitChat = mainConversations?.row?.kind === "git_sync";
  const gitDock = document.getElementById("git-dock");
  gitDock.hidden = !gitChat;
  if (!gitChat) { gitDock.source = null; gitView = {}; }
  const canvas = activeChatCanvas();
  const items = [...agentChatItems].reverse().filter(item =>
    !gitChat || item.purpose !== "git_notice" || item.git_notice_version >= 5);
  if (!items.length && !gitChat) {
    const hint = canvas ? "Попросите агента нарисовать схему или изменить выделение." : (mainConversations?.row || mainConversations?.contextScope)?.kind === "paper"
      ? "Задайте вопрос по статье или попросите агента помочь с текстом." : "Обсудите проект или дайте агенту задачу.";
    log.innerHTML = `<div class="agent-chat-empty"><p>${hint}</p></div>`;
    return;
  }
  const previousPending = new Set([...log.querySelectorAll(".is-pending")].map(el => el.dataset.id));
  let completedId;
  let hasResult = false;
  log.innerHTML = items
    .map((item) => {
      const status = item.status || "pending";
      const pending = status !== "answered";
      const isProcessing = status === "processing";
      const answering = item.streaming || item.acp_active || item.live;
      const isWarning = item.answer_kind === "warning";
      const pendingLabel = agentChatPendingLabel(item);
      const knowledgeTurn = item.question?.includes(knowledgeChatMarker);
      let reply = knowledgeTurn ? knowledgeReplyText(item.answer) : item.answer;
      if (canvas && !isWarning && (item.streaming || !pending)) {
        const drawing = reply?.match(/^```canvas[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/m);
        if (drawing) {
          canvas.applyDrawing(item.id, drawing[1]);
          reply = reply.replace(drawing[0], "").trim() || "Рисунок для холста";
        } else if (item.streaming) {
          reply = reply?.split(/^```canvas\b/m)[0].trim() || "Готовлю рисунок…";
        } else canvas.pendingDrawings.delete(item.id);
      }
      let answerHtml;
      if (item.streaming) {
        answerHtml = `<div class="agent-chat-reply reply">${formatAgentChatReply(reply)}</div>`;
      } else if (pending && item.question === syncQuestion && !item.awaitingDecision) {
        const sources = document.getElementById("experiments-workspace")?.failedSources;
        const message = isProcessing ? "Агент восстанавливает синхронизацию метрик…" : "Запрос на восстановление синхронизации в очереди.";
        answerHtml = `<div class="agent-chat-reply agent-chat-reply--pending" role="status">${message}${sources ? "<br>" + escapeHtml(sources) : ""}</div>`;
      } else if (isProcessing && answering) {
        answerHtml = agentChatTypingHtml(item);
      } else if (pending) {
        answerHtml =
          `<div class="agent-chat-reply agent-chat-reply--pending" role="status">${escapeHtml(pendingLabel)}</div>`;
      } else {
        const answer = gitChat ? (item.answer || "").replace(/```diff[\s\S]*?```/g, "").replace(/(?:^|\n)Изменённые файлы:[\s\S]*/, "").trim() : reply;
        answerHtml = `<div class="agent-chat-reply${isWarning ? " agent-chat-reply--warning" : ""}">${formatAgentChatReply(answer || "", item.purpose)}</div>`;
        const push = Array.isArray(item.git_selection);
        if (gitChat && item.purpose === "git_chat" && (push || item.question.startsWith("Объединить "))) {
          hasResult = true;
          const success = !isWarning && (push ? answer.startsWith("Отправлено в Git") : answer.startsWith("Изменения объединены."));
          const heading = success ? (push ? "Изменения отправлены в Git" : "Изменения получены из Git")
            : (push ? "Отправка не выполнена" : "Получение не выполнено");
          const count = push && item.git_selection.length ? `<p>Отправлено групп изменений: ${item.git_selection.length}</p>` : "";
          const body = success ? count : formatAgentChatReply(answer || "Проверьте состояние Git.");
          answerHtml = `<div role="status" class="agent-chat-reply git-operation-result${success ? "" : " agent-chat-reply--warning"}"><strong>${heading}</strong>${body}</div>`;
          if (previousPending.has(item.id)) completedId = item.id;
        }
      }
      return (
        `<article class="agent-chat-thread${pending ? " is-pending" : ""}${isProcessing ? " is-processing" : ""}" data-id="${escapeHtml(item.id)}" data-answered-at="${escapeHtml(item.answered_at || "")}">` +
        (item.purpose === "workflow_notice" ? `<strong>${escapeHtml(item.question)}</strong>` :
         item.purpose === "git_notice" ? "" : `<div class="agent-chat-q-row">` +
        `<div class="agent-chat-q me2">${item.paper_slug ? formatPaperReferences(item.question, escapeHtml) : formatAgentChatReply(knowledgeTurn ? item.question.split(knowledgeChatMarker)[0] : item.question)}</div>` +
        agentChatDeliveryHtml(item) +
        `</div>`) +
        (item.attachments?.length ? `<ul class="agent-chat-attachments agent-chat-attachments--sent" aria-label="Вложения">${chatAttachmentNames(item.attachments, canvas).map(name => `<li><span>${escapeHtml(name)}</span></li>`).join("")}</ul>` : "") +
        answerHtml + workflowAttachment(mainConversations, item.id) +
        (pending && item.streaming ? agentChatTypingHtml(item) : "") +
        outsideChanges(item) + agentChatContextSuggestionsHtml(item) +
        (knowledgeTurn ? "" : agentChatCardLinkHtml(item, mainConversations?.row)) +
        `<time>${escapeHtml(formatAgentChatTime(item.enqueued_at))}</time>` +
        `</article>`
      );
    })
    .join("");
  if (gitChat) {
    const previous = gitDock.querySelector(".git-zones")?.scrollTop || 0;
    const html = gitPanelHtml(mainConversations.row);
    const viewKey = JSON.stringify([gitView.key, gitView.direction, gitView.filter]);
    if (gitDock.source !== html || gitDock.token !== gitSelectionToken) {
      gitDock.source = html;
      gitDock.token = gitSelectionToken;
      gitDock.innerHTML = html;
      const zones = gitDock.querySelector(".git-zones");
      if (zones) zones.scrollTop = gitDock.viewKey === viewKey ? previous : 0;
      gitDock.viewKey = viewKey;
      watchGitFiles(gitDock);
    }
    bindGitPanel(gitDock, mainConversations.row);
  }
  if (focusedCardLink) log.querySelector(`[data-id="${CSS.escape(focusedCardLink.id)}"] [data-chat-card-link][href="${CSS.escape(focusedCardLink.href)}"]`)?.focus({ preventScroll: true });
  refreshInlineLoaderHints(log);
  if (completedId) {
    log.querySelector(`[data-id="${CSS.escape(completedId)}"] .git-operation-result`)?.scrollIntoView({block: "nearest"});
  } else if (stickToBottom) {
    log.scrollTop = log.scrollHeight;
  } else {
    log.scrollTop = prevScrollTop;
  }
}

function updateTreeGitAlert(actions) {
  const chat = mainConversations?.rows.find(row => row.kind === "git_sync" && row.project_id === actions.dataset.gitProject);
  let button = actions.querySelector(".canvas-git-alert");
  if (!chat?.git_panel?.behind) {
    button?.remove();
    return;
  }
  if (!button) {
    button = document.createElement("button");
    button.type = "button";
    button.className = "canvas-git-alert";
    button.textContent = "!";
    actions.lastElementChild.before(button);
  }
  button.title = "Открыть Git-чат · входящих коммитов: " + chat.git_panel.behind;
  button.setAttribute("aria-label", button.title);
  button.onclick = () => mainConversations.select(chat);
}

async function refreshAgentChat({ scrollToBottom = false } = {}) {
  try {
    const data = await mainConversations.refresh();
    if (!data) return;
    document.querySelectorAll(".canvas-tree-actions[data-git-project]").forEach(updateTreeGitAlert);
    agentChatItems = withLiveAnswer(data);
    void refreshKnowledgeAfterChat(data);
    syncConversationAgent(mainConversations, "agent-chat");
    renderAgentChatLog({ scrollToBottom });
    if (!document.getElementById("agent-chat-activity")?.classList.contains("hidden")) {
      void refreshAgentChatActivity();
    }
    syncAgentChatPolling();
  } catch {
    /* API may be restarting */
  }
}

async function refreshAgentChatActivity() {
  const pid = agentChatProjectId();
  const host = document.getElementById("agent-chat-activity");
  if (!host) return;
  try {
    if (!mainConversations.row) { host.textContent = "Пока нет запусков агента."; return; }
    const cid = mainConversations.row.id;
    const data = await KoiApi.conversationActivity(cid);
    if (cid !== mainConversations.row?.id) return;
    const items = (data.items || []).filter((item) => item.events?.length);
    host.innerHTML = items.length ? items.map((item) =>
      `<section><h3>${escapeHtml(item.question)}</h3>${item.events.map((event) =>
        `<p><time>${escapeHtml(formatAgentChatTime(event.at))}</time>${escapeHtml(event.message)}</p>`
      ).join("")}</section>`
    ).join("") : "Пока нет запусков агента для этого проекта.";
  } catch {
    if (pid !== agentChatProjectId()) return;
    host.textContent = "Не удалось загрузить журнал работы агента.";
  }
}

function showAgentChatTab(tab) {
  const activity = tab === "activity";
  document.getElementById("agent-chat-log")?.classList.toggle("hidden", activity);
  document.getElementById("agent-chat-activity")?.classList.toggle("hidden", !activity);
  const button = document.getElementById("agent-chat-tab-activity");
  button?.classList.toggle("is-active", activity);
  button?.setAttribute("aria-pressed", String(activity));
  button?.setAttribute("aria-label", activity ? "Показать переписку" : "Журнал работы агента");
  button?.setAttribute("title", activity ? "Показать переписку" : "Журнал работы агента");
  if (activity) void refreshAgentChatActivity();
}

function syncAgentChatPolling() {
  const panel = document.getElementById("agent-chat-panel");
  const panelOpen = panel && !panel.classList.contains("hidden");
  const shouldPoll = panelOpen || agentChatHasPending();
  if (shouldPoll && !agentChatPollTimer) {
    let polling = false;
    agentChatPollTimer = setInterval(async () => {
      if (polling) return;
      polling = true;
      try { await refreshAgentChat(); }
      finally { polling = false; }
    }, AGENT_CHAT_POLL_MS);
  } else if (!shouldPoll && agentChatPollTimer) {
    clearInterval(agentChatPollTimer);
    agentChatPollTimer = null;
  }
}

function agentChatProjectId() {
  return mainConversations?.row ? mainConversations.row.project_id :
    mainConversations?.contextScope?.project_id || (mainConversations?.currentProjectOnly ? primaryMemberProjectId() : null);
}

function resizeAgentChatInput() {
  const input = document.getElementById("agent-chat-input");
  if (!input) return;
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
}

function updateAgentChatScope() {
  const el = document.getElementById("agent-chat-scope");
  const selectedId = agentChatProjectId();
  if (selectedId !== agentChatDisplayedProjectId) {
    agentChatDisplayedProjectId = selectedId;
    agentChatItems = [];
    renderAgentChatLog();
    const activity = document.getElementById("agent-chat-activity");
    if (activity) activity.textContent = "";
    if (!document.getElementById("agent-chat-panel")?.classList.contains("hidden")) {
      void refreshAgentChat({ scrollToBottom: true });
    }
  }
  if (!el) return;
  const { label } = agentChatContext();
  if (label) {
    el.textContent = label;
    el.hidden = false;
  } else {
    el.textContent = "";
    el.hidden = true;
  }
}

let foldedChat = null;

function workspaceChatVisible(workspace) {
  return workspace.classList.contains("is-chat-open") || !workspace.classList.contains("is-chat-list-hidden");
}

function syncChatChevron() {
  const button = document.getElementById("workspace-chat-fold");
  if (!button) return;
  const workspace = document.getElementById("workspace");
  const panel = document.getElementById("agent-chat-panel");
  const visible = workspaceChatVisible(workspace);
  button.hidden = !visible;
  button.setAttribute("aria-expanded", String(visible));
  if (!visible) return;
  let target = ".research-chat-heading";
  if (workspace.classList.contains("is-chat-open")) target = ".agent-chat-header";
  else if (workspace.classList.contains("is-managing-trees")) target = ".unified-navigation-heading";
  const header = panel.querySelector(target);
  if (button.parentElement !== header) {
    const focused = document.activeElement === button;
    header.append(button);
    if (focused) button.focus({preventScroll: true});
  }
  button.disabled = false;
  button.title = "Свернуть чат";
  button.setAttribute("aria-label", button.title);
}

function syncWorkspaceSidebarToggle() {
  syncChatChevron();
  const trigger = document.getElementById("btn-agent-chat");
  const workspace = document.getElementById("workspace");
  const open = usesChatNavigation() ? workspaceChatVisible(workspace) : workspace.classList.contains("is-chat-open");
  const label = open ? "Скрыть чат" : "Открыть чат";
  if (trigger) trigger.disabled = false;
  trigger?.setAttribute("aria-expanded", String(open));
  trigger?.setAttribute("aria-label", label);
  if (trigger) trigger.title = label;
}

function toggleWorkspaceSidebar() {
  const workspace = document.getElementById("workspace");
  const visible = workspaceChatVisible(workspace);
  const project = state.project?.id;
  const scope = mainConversations?.contextScope;
  const conversationId = mainConversations?.row?.id;
  if (!visible && !document.getElementById("knowledge-modal").classList.contains("hidden") && !knowledgeChatContext) {
    void openKnowledgeChat({list: true});
    return;
  }
  const resume = !visible && foldedChat && foldedChat.project === project && foldedChat.scope === scope && foldedChat.conversationId === conversationId;
  foldedChat = visible && workspace.classList.contains("is-chat-open") ? {project, scope, conversationId} : null;
  workspace.classList.toggle("is-chat-list-hidden", visible);
  toggleAgentChatPanel(Boolean(resume));
  scheduleMindmapRender();
}

function toggleAgentChatPanel(open) {
  const panel = document.getElementById("agent-chat-panel");
  const workspace = document.getElementById("workspace");
  if (!panel) return;
  const show = open ?? !workspace?.classList.contains("is-chat-open");
  if (workspace?.classList.contains("compact-chat")) {
    panel.querySelector(".conversation-sidebar").inert = show;
    panel.querySelector(".conversation-content").inert = !show;
  }
  if (show) workspace?.classList.remove("is-sidebar-hidden");
  panel.classList.toggle("hidden", !show && !workspace?.classList.contains("unified-navigation"));
  workspace?.classList.toggle("is-chat-open", show);
  document.body.classList.toggle("chat-open", show);
  syncWorkspaceSidebarToggle(!workspace?.classList.contains("is-sidebar-hidden"));
  if (show) {
    void refreshAppSettings();
    void refreshCliAgents();
    updateAgentChatScope();
    showAgentChatTab("chat");
    void refreshAgentChat({ scrollToBottom: true });
    document.getElementById("agent-chat-input")?.focus();
  } else {
    syncAgentChatPolling();
  }
  // The two chat views share geometry; keep the map camera where the reader left it.
  if (!workspace?.classList.contains("compact-chat")) scheduleMindmapRender();
}

function setAgentChatFormStatus(message = "", kind = "") {
  const status = document.getElementById("agent-chat-form-status");
  if (!status) return;
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle("is-error", kind === "error");
}

const CLI_AGENT_KEY = "koi-chat-cli-agent";

const CLI_MODEL_KEY = "koi-chat-cli-model:";
const cliModelLists = new Map();
const cliModelLabels = new Map();
let cliMenu = null;

function chatCliAgent(panel = "agent-chat") {
  const value = document.querySelector(`#${panel}-form [data-cli-agent]:not(:disabled)`)?.value || "";
  return value || undefined;
}

function chatCliModel(panel = "agent-chat") {
  const select = document.querySelector(`#${panel}-form [data-cli-agent]:not(:disabled)`);
  return (select?.value && select.dataset.model) || undefined;
}

function savedCliModel(agent) {
  try { return localStorage.getItem(CLI_MODEL_KEY + agent) || ""; } catch { return ""; }
}

function loadCliModels(agent) {
  if (!cliModelLists.has(agent)) {
    cliModelLists.set(agent, KoiApi.getAgentModels(agent).then((data) => {
      const models = Array.isArray(data?.models) ? data.models : [];
      models.forEach((model) => cliModelLabels.set(`${agent}\n${model.id}`, model.label || model.id));
      if (!models.length) cliModelLists.delete(agent);
      return models;
    }).catch(() => { cliModelLists.delete(agent); return []; }));
  }
  return cliModelLists.get(agent);
}

function renderCliTrigger(select) {
  const button = select.cliTrigger;
  if (!button) return;
  const agent = select.selectedOptions[0];
  const model = select.dataset.model || "";
  const label = cliModelLabels.get(`${select.value}\n${model}`);
  button.disabled = select.disabled;
  button.textContent = agent ? agent.textContent + (!select.modelSettings && model ? ` · ${label || model}` : "") : "Нет доступных";
  if (trustOpenCode(select.value)) button.textContent += document.documentElement.lang === "en" ? " · Trusted" : " · Доверенный";
  button.title = agent ? `Агент: ${agent.textContent}${select.modelSettings ? "" : `. Модель: ${model || "по умолчанию"}`}` : "Нет доступных агентов";
  if (select.modelSettings) {
    select.modelSettings.disabled = select.disabled;
    select.modelSettings.title = `Модель: ${label || model || "по умолчанию"}`;
  }
  if (model && !label) void loadCliModels(select.value).then(() => cliModelLabels.has(`${select.value}\n${model}`) && renderCliTrigger(select));
}

function applyCliChoice(select, agent, model) {
  select.value = agent;
  select.dataset.model = model || "";
  renderCliTrigger(select);
}

function setCliChoice(agent, model) {
  try {
    localStorage.setItem(CLI_AGENT_KEY, agent);
    if (model) localStorage.setItem(CLI_MODEL_KEY + agent, model);
    else localStorage.removeItem(CLI_MODEL_KEY + agent);
  } catch { /* private mode */ }
  document.querySelectorAll("[data-cli-agent]").forEach((select) => applyCliChoice(select, agent, model));
}

function closeCliMenu(focusTrigger = false) {
  if (!cliMenu) return;
  const { root, select, cleanup } = cliMenu;
  cliMenu = null;
  cleanup();
  root.remove();
  select.cliTrigger.setAttribute("aria-expanded", "false");
  if (focusTrigger) select.cliTrigger.focus();
}

function openCliMenu(select) {
  const reopen = cliMenu?.select !== select;
  closeCliMenu();
  if (!reopen || select.disabled) return;
  const trigger = select.cliTrigger;
  const providerOnly = Boolean(select.modelSettings);
  const root = document.createElement("div");
  root.className = "agent-cli-menu chat-menu-layer";
  root.popover = "manual";
  const agents = document.createElement("div");
  agents.className = "agent-cli-menu__panel";
  agents.setAttribute("role", "menu");
  agents.setAttribute("aria-label", "Агент");
  agents.innerHTML = [...select.options].map((option) => `<button type="button" role="menuitemradio" ${providerOnly ? "" : 'aria-haspopup="menu" aria-expanded="false"'} aria-checked="${option.value === select.value}" data-agent="${escapeHtml(option.value)}"><span>${escapeHtml(option.textContent)}</span></button>`).join("");
  const models = document.createElement("div");
  models.className = "agent-cli-menu__panel agent-cli-menu__models";
  models.setAttribute("role", "menu");
  models.hidden = true;
  const scroller = document.createElement("div");
  scroller.className = "agent-cli-menu__scroll";
  models.append(scroller);
  root.append(agents, models);
  document.body.append(root);
  root.showPopover();

  const anchor = trigger.getBoundingClientRect();
  const above = anchor.top - agents.offsetHeight - 8;
  agents.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - agents.offsetWidth - 8))}px`;
  agents.style.top = `${above >= 8 ? above : anchor.bottom + 8}px`;

  let openItem = null;
  let hoverTimer = 0;
  const placeModels = () => {
    if (!openItem || models.hidden) return;
    const panel = agents.getBoundingClientRect();
    const row = openItem.getBoundingClientRect();
    let left = panel.right + 6;
    if (left + models.offsetWidth > innerWidth - 8) left = Math.max(8, panel.left - models.offsetWidth - 6);
    const top = Math.min(Math.max(8, row.top + row.height / 2 - models.offsetHeight / 2), innerHeight - models.offsetHeight - 8);
    models.style.left = `${left}px`;
    models.style.top = `${Math.max(8, top)}px`;
  };
  const showModels = async (item, focusSelected = false) => {
    const agent = item.dataset.agent;
    if (openItem !== item) {
      openItem = item;
      agents.querySelectorAll("[data-agent]").forEach((row) => {
        row.classList.toggle("is-open", row === item);
        row.setAttribute("aria-expanded", String(row === item));
      });
      models.hidden = false;
      models.setAttribute("aria-label", `Модели ${item.textContent}`);
      scroller.innerHTML = `<p class="agent-cli-menu__note">Загружаем модели…</p>`;
      placeModels();
      const list = await loadCliModels(agent);
      if (cliMenu?.root !== root || openItem !== item) return;
      const current = agent === select.value ? select.dataset.model || "" : savedCliModel(agent);
      scroller.innerHTML = [{ id: "", label: "По умолчанию" }, ...list].map((model) => `<button type="button" role="menuitemradio" aria-checked="${model.id === current}" data-model="${escapeHtml(model.id)}" title="${escapeHtml(model.id || "Модель из настроек CLI")}"><span>${escapeHtml(model.label || model.id)}</span></button>`).join("");
      placeModels();
      const checked = models.querySelector('[aria-checked="true"]') || models.querySelector("[data-model]");
      scroller.scrollTop = checked.offsetTop - scroller.clientHeight / 2 + checked.offsetHeight / 2;
    }
    if (focusSelected) (models.querySelector('[aria-checked="true"]') || models.querySelector("[data-model]"))?.focus();
  };

  agents.addEventListener("pointerover", (event) => {
    if (providerOnly) return;
    const item = event.target.closest("[data-agent]");
    if (!item || item === openItem) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => void showModels(item), openItem ? 120 : 0);
  });
  models.addEventListener("pointerenter", () => clearTimeout(hoverTimer));
  agents.addEventListener("click", (event) => {
    const item = event.target.closest("[data-agent]");
    if (!item) return;
    if (providerOnly) {
      if (select.value !== item.dataset.agent) setCliChoice(item.dataset.agent, savedCliModel(item.dataset.agent));
      closeCliMenu(true);
    } else void showModels(item);
  });
  models.addEventListener("click", (event) => {
    const item = event.target.closest("[data-model]");
    if (!item || !openItem) return;
    setCliChoice(openItem.dataset.agent, item.dataset.model);
    closeCliMenu(true);
  });
  root.addEventListener("keydown", (event) => {
    const inModels = models.contains(document.activeElement);
    const items = [...(inModels ? models : agents).querySelectorAll("button")];
    const index = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (!providerOnly && !inModels && index >= 0 && ["ArrowRight", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      void showModels(items[index], true);
    } else if (inModels && event.key === "ArrowLeft") {
      event.preventDefault();
      openItem?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (inModels) openItem?.focus();
      else closeCliMenu(true);
    } else if (event.key === "Tab") {
      closeCliMenu();
    }
  });
  const outside = (event) => {
    if (!root.contains(event.target) && !trigger.contains(event.target)) closeCliMenu();
  };
  const dismiss = (event) => {
    if (!root.contains(event.target)) closeCliMenu();
  };
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("resize", dismiss);
  window.addEventListener("scroll", dismiss, true);
  cliMenu = {
    root, select,
    cleanup: () => {
      clearTimeout(hoverTimer);
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    },
  };
  trigger.setAttribute("aria-expanded", "true");
  const current = agents.querySelector('[aria-checked="true"]') || agents.querySelector("[data-agent]");
  current?.focus();
  if (current && !providerOnly) void showModels(current);
}

function initCliPickers() {
  document.querySelectorAll("[data-cli-agent]").forEach((select) => {
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "agent-cli-select agent-cli-trigger";
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    if (select.form?.id === "agent-chat-form") {
      select.modelSettings = document.getElementById("btn-agent-model-settings");
      bindModelSettings(select, select.modelSettings, loadCliModels, setCliChoice);
    }
    trigger.setAttribute("aria-label", select.modelSettings ? "Выбрать агента" : "Выбрать агента и модель");
    select.hidden = true;
    select.after(trigger);
    select.cliTrigger = trigger;
    trigger.addEventListener("click", () => openCliMenu(select));
    trigger.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      if (!cliMenu) openCliMenu(select);
    });
    renderCliTrigger(select);
  });
}

async function refreshCliAgents() {
  let agents = [];
  try {
    const data = await KoiApi.getAgentBackends();
    agents = Array.isArray(data?.cli) ? data.cli : [];
  } catch {
    agents = [];
  }
  const available = agents.filter((agent) => agent.available && agent.id);
  let saved = "";
  try { saved = localStorage.getItem(CLI_AGENT_KEY) || ""; } catch { saved = ""; }
  const chosen = (available.some(agent => agent.id === saved) ? saved : available[0]?.id) || "";
  try {
    if (chosen) localStorage.setItem(CLI_AGENT_KEY, chosen);
    else localStorage.removeItem(CLI_AGENT_KEY);
  } catch { /* private mode */ }
  document.querySelectorAll("[data-cli-agent]").forEach((select) => {
    select.innerHTML = available.length
      ? available.map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.label)}</option>`).join("")
      : `<option value="">Нет доступных</option>`;
    select.disabled = !available.length;
    applyCliChoice(select, chosen, chosen ? savedCliModel(chosen) : "");
    delete select.dataset.conversation;
  });
  if (mainConversations) syncConversationAgent(mainConversations, "agent-chat");
  if (cardConversations) syncConversationAgent(cardConversations, "report-interview");
}

async function confirmChatResearchScope(projectId, boardId) {
  const project = state.project?.id === projectId ? state.project : await KoiApi.getProject(projectId);
  const board = boardId ? project.boards?.[boardId] : null;
  const method = board && project.nodes?.find(n => n.id === board.owner_node_id);
  if (boardId && !method) throw new Error("Не удалось найти метод. Откройте его канбан заново.");
  return confirmResearchScope({methodTitle: method?.title, projectTitle: project.title});
}

async function submitAgentQuestion(e) {
  e.preventDefault();
  if (mainConversations.live) return;
  const input = document.getElementById("agent-chat-input");
  if (document.getElementById("btn-agent-chat-send")?.disabled) return;
  const draftText = input.value;
  const files = mainConversations.attachments;
  const text = draftText.trim() || (files.length ? "Посмотри вложения." : "");
  if (!text) {
    setAgentChatFormStatus("Напишите вопрос перед отправкой.", "error");
    input?.focus();
    return;
  }
  const projectId = agentChatProjectId();
  if (projectId && isCompositeVirtualId(projectId)) {
    setAgentChatFormStatus("Сначала выберите проект для чата.", "error");
    return;
  }

  if (!(mainConversations.row || mainConversations.contextScope)?.card_id && /^\/(?:grill-me|grill_me|prose|compress|run|make_report)(?:\s|$)/i.test(text)) {
    setAgentChatFormStatus("Откройте карточку, чтобы выполнить эту команду.", "error");
    return;
  }
  if (isResearchStart(text) && !projectId) {
    setAgentChatFormStatus("Сначала выберите дерево для автоисследования.", "error");
    return;
  }
  const { method_id, node_id } = agentChatContext();
  const selectedScope = mainConversations.row || mainConversations.contextScope;
  const knowledge = selectedScope?.kind === "knowledge" ? {
    path: selectedScope.document_path || selectedScope.knowledge_paths?.[0],
    question: selectedScope === mainConversations.contextScope ? knowledgeChatContext?.question : null,
  } : null;
  mainConversations.sending = true;
  mainConversations.syncSendButton();
  setAgentChatFormStatus("Отправляем вопрос…");

  try {
    const command = reportChatCommand(text);
    const epoch = mainConversations.epoch;
    const attachments = await Promise.all(files.flatMap(file => file.canvasFiles || [file]).map(readChatAttachment));
    const scope = mainConversations.row || mainConversations.contextScope;
    const boardId = scope?.board_id;
    const researchScope = isResearchStart(text)
      ? await confirmChatResearchScope(projectId, boardId) : null;
    if (epoch !== mainConversations.epoch) return;
    if (isResearchStart(text) && !researchScope) { setAgentChatFormStatus(""); return; }
    const conversation = await mainConversations.ensure();
    const cid = conversation.id;
    const drawingCanvas = activeChatCanvas();
    const res = await KoiApi.sendAgentQuestion({
      project_id: conversation.project_id,
      conversation_id: cid,
      board_id: conversation.board_id,
      card_id: conversation.card_id,
      git_snapshot: conversation.git_snapshot,
      question: knowledge ? command.question + "\n\n" + [
        "Контекст: база знаний проекта (knowledge/ и research.json).",
        knowledge.path && `Файл: ${knowledge.path}`,
        knowledge.question && `Исследовательский вопрос: ${knowledge.question}`,
      ].filter(Boolean).join("\n") : command.question,
      research_scope: researchScope || undefined,
      purpose: conversation.card_id ? command.purpose : command.purpose === "question" ? "question" : "agent",
      report_markdown: conversation.card_id && conversation.card_id === state.reportCardId && conversation.project_id === reportWriteProjectId() && conversation.board_id === state.reportBoardId ? document.getElementById("card-report-editor").value : undefined,
      method_id: method_id || undefined,
      node_id: node_id || undefined,
      cli_agent: chatCliAgent(),
      cli_model: chatCliModel(),
      ...codexOptions(chatCliAgent(), chatCliModel()),
      trusted_opencode: trustOpenCode(chatCliAgent()),
      ...(attachments.length ? {attachments} : {}),
    });
    if (!res?.item?.id) throw new Error("Сервер не подтвердил отправку. Попробуйте ещё раз.");
    drawingCanvas?.pendingDrawings.add(res.item.id);
    if (cid !== mainConversations.row?.id) {
      const saved = mainConversations.drafts.get(cid);
      if (saved) {
        if (saved.text === draftText) saved.text = "";
        saved.files = saved.files.filter(file => !files.includes(file));
      }
      return;
    }
    agentChatItems = [res.item, ...agentChatItems.filter((i) => i.id !== res.item.id)];
    showAgentChatTab("chat");
    renderAgentChatLog({ scrollToBottom: true });
    if (input.value === draftText) input.value = "";
    mainConversations.setAttachments(mainConversations.attachments.filter(file => !files.includes(file)));
    resizeAgentChatInput();
    syncAgentChatPolling();
    setAgentChatFormStatus("");
    void refreshAgentChat();
  } catch (err) {
    setAgentChatFormStatus(err.message || "Не удалось отправить вопрос.", "error");
  } finally {
    mainConversations.sending = false;
    mainConversations.syncSendButton();
  }
}

function updateAgentChatKeyNotice() {
  const el = document.getElementById("agent-chat-key-notice");
  if (!el) return;
  if (isInboxAgentMode()) {
    updateAgentChatInboxNotice();
    return;
  }
  document.getElementById("agent-chat-inbox-notice")?.classList.add("hidden");
  if (isApiAgentMode()) {
    if (appSettings.cursor_api_key_configured) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    const url = appSettings.cursor_api_key_url || "https://cursor.com/dashboard/integrations";
    el.classList.remove("hidden");
    el.innerHTML =
      'Режим API недоступен без ключа Cursor API. ' +
      `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Как получить ключ</a>`;
    return;
  }
  if (isLocalAgentMode()) {
    el.classList.add("hidden");
    el.textContent = "";
    return;
  }
  el.classList.remove("hidden");
  el.textContent = 'Режим hooks: откройте чат агента в IDE — вопросы подхватятся при старте/stop сессии.';
}

async function refreshAppSettings() {
  try {
    const settings = await KoiApi.getSettings();
    appSettings = settings.agent_chat_mode === "local"
      ? settings
      : await KoiApi.saveAgentChatSettings({ agent_chat_mode: "local" });
    appSettings.chat_inbox_configured = Boolean(appSettings.chat_inbox_configured);
    appSettings.chat_inbox_watcher_running = Boolean(appSettings.chat_inbox_watcher_running);
    appSettings.paper_inbox_configured = Boolean(appSettings.paper_inbox_configured);
    appSettings.paper_inbox_watcher_running = Boolean(appSettings.paper_inbox_watcher_running);
    try {
      if (appSettings.chat_inbox_configured) {
        localStorage.setItem(INBOX_CONFIGURED_KEY, "1");
      } else {
        localStorage.removeItem(INBOX_CONFIGURED_KEY);
        localStorage.removeItem(INBOX_HINT_DISMISSED_KEY);
      }
    } catch {
      /* private mode */
    }
    updateAgentChatKeyNotice();
    updateAgentChatInboxNotice();
    updatePaperInboxNotice();
    return appSettings;
  } catch {
    return appSettings;
  }
}

let syncStatus = null;
let syncPollTimer = null;
let rqDiscoveryPollTimer = null;
const RQ_DISCOVERY_POLL_MS = 4000;
const RQ_DISCOVERY_AUTO_MS = 60 * 1000;
const PROJECT_DISCOVERY_POLL_MS = 3000;
let projectDiscoveryRevision = 0;
let projectDiscoveryPollTimer = null;
const displayedDiscoveries = new Set();
const pendingKnowledgeToasts = new Map();
const RQ_DISCOVERY_SEEN_KEY = "koi-rq-discoveries-seen";
const RQ_DISCOVERY_READ_KEY = "koi-rq-discoveries-read";

let rqDiscoveryFeed = [];
let rqBellPanelOpen = false;
const rqDiscoverySessionStartedAt = Date.now();

function loadSeenRqDiscoveryKeys() {
  try {
    const raw = localStorage.getItem(RQ_DISCOVERY_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function rememberSeenRqDiscoveryKeys(keys) {
  if (!keys.length) return;
  const seen = loadSeenRqDiscoveryKeys();
  for (const key of keys) seen.add(key);
  const trimmed = [...seen].slice(-200);
  localStorage.setItem(RQ_DISCOVERY_SEEN_KEY, JSON.stringify(trimmed));
}

function loadReadRqDiscoveryKeys() {
  try {
    const raw = localStorage.getItem(RQ_DISCOVERY_READ_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function rememberReadRqDiscoveryKeys(keys) {
  if (!keys.length) return;
  const read = loadReadRqDiscoveryKeys();
  for (const key of keys) read.add(key);
  const trimmed = [...read].slice(-200);
  localStorage.setItem(RQ_DISCOVERY_READ_KEY, JSON.stringify(trimmed));
}

function filterUnseenRqDiscoveries(items) {
  const seen = loadSeenRqDiscoveryKeys();
  return (items || []).filter((d) => d?.key && !seen.has(d.key));
}

function rqDiscoveryUnreadCount() {
  const read = loadReadRqDiscoveryKeys();
  return rqDiscoveryFeed.filter((d) => d?.key && !read.has(d.key)).length;
}

function formatRqDiscoveryWhen(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const diff = Date.now() - dt.getTime();
  if (diff < 60_000) return "только что";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} мин назад`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} ч назад`;
  return dt.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

const usesAgentMessageBell = () => document.documentElement.dataset.appVariant === "quick";
let openActiveChat;
let activeChatCount = 0;
let agentBellRequest = 0;


const notificationObjectTitles = new Map();

function notificationSource(row) {
  const project = state.lab?.projectsById?.[row.project_id];
  const board = getBoard(project, row.board_id);
  const path = row.document_path || row.knowledge_paths?.[0];
  const review = row.review_id || row.literature_run_id;
  let area = "Дерево", object = "";
  if (row.card_id || row.board_id) {
    area = row.card_id ? (row.kind === "report" ? "Отчёт" : "Карточка") : "Канбан";
    object = row.card_id ? board?.cards?.find(c => c.id === row.card_id)?.title : project?.nodes?.find(n => n.id === board?.owner_node_id)?.title;
  } else if (row.kind === "experiments") area = "Эксперименты";
  else if (row.kind === "canvas") area = "Холст";
  else if (row.kind === "knowledge") {
    area = "Знания";
    object = path?.split("/").pop().replace(/\.md$/i, "");
  } else if (row.kind === "paper") {
    area = "Статья";
    object = row.paper_slug;
  } else if (["literature_chat", "literature"].includes(row.kind)) {
    area = "Литература";
    object = row.review_title || review;
  } else if (row.kind === "git_sync") area = "Синхронизация Git";
  const treeId = researchChatNavigation?.groups().flatMap(group => group.trees)
    .find(tree => tree.projectIds.includes(row.project_id))?.id || row.project_id;
  const option = treeId && document.querySelector(`#tree-context-select option[value="${CSS.escape(treeId)}"]`);
  const tree = option ? option.dataset.name || treeNumberLabel(option.dataset.number)
    : state.lab?.grouped?.tree_names?.[treeId] || (row.project_id || mainConversations?.titleForScope?.(row));
  const origin = row.project_id ? [tree, area, notificationObjectTitles.get(row.id) || object || row.card_id || row.board_id]
    : [row.program_id && tree, row.kind === "experiments" ? area : "Общий чат"];
  return origin.filter(Boolean);
}

async function refreshAgentMessageBell(showList = rqBellPanelOpen) {
  const request = ++agentBellRequest;
  const list = document.getElementById("rq-bell-list");
  const empty = document.getElementById("rq-bell-empty");
  try {
    const [{ items = [] }] = await Promise.all([KoiApi.listConversations({active_only: true}), restoreArchivedTrees()]);
    if (request !== agentBellRequest) return;
    const chats = items.filter(row => row.active_id && !row.archived && isMonitorProjectAllowed(row.project_id));
    activeChatCount = chats.length;
    document.getElementById("rq-bell-badge").classList.toggle("needs-action", chats.some(row => row.waiting));
    updateRqBellBadge();
    if (!showList || !rqBellPanelOpen) return;
    const renderMessages = () => {
      const focused = document.activeElement?.closest("#rq-bell-list li")?.dataset.chat;
      list.replaceChildren(...chats.map(row => {
        const li = document.createElement("li");
        li.className = "rq-bell-item";
        li.dataset.chat = row.id;
        const card = document.createElement("article");
        const title = conversationDisplayTitle(row.title) || "Новый чат";
        renderMessageCard(card, {
          title,
          author: row.backend || "Агент",
          text: row.preview === title ? "" : row.preview,
          date: row.updated_at,
          decision: row.waiting,
          openChat: async () => {
            if (!mainConversations) return;
            setRqBellPanelOpen(false);
            try {
              await openActiveChat(row);
            } catch (error) {
              setStatus(error.message, true);
            }
            await refreshAgentMessageBell();
          },
        });
        const source = document.createElement("div");
        source.className = "chat-origin";
        notificationSource(row).forEach((part, index, parts) => {
          if (index) source.append(" › ");
          const label = document.createElement(index === parts.length - 1 ? "strong" : "span");
          label.textContent = part;
          source.append(label);
        });
        if (row.cycle) {
          const status = document.createElement("span");
          status.textContent = row.cycle === "waiting" ? "Цикл ждёт следующего шага" : "Цикл выполняется";
          source.append(document.createElement("br"), status);
        }
        card.prepend(source);
        card.onclick = event => { if (!event.target.closest("button")) card.querySelector("button")?.click(); };
        li.append(card);
        return li;
      }));
      if (focused) list.querySelector(`[data-chat="${CSS.escape(focused)}"] button`)?.focus({preventScroll:true});
      filterAgentBellMessages();
    };
    renderMessages();
    const projects = new Set(chats.filter(row => (row.paper_slug || row.review_id || row.literature_run_id) && !notificationObjectTitles.get(row.id)).map(row => row.project_id).filter(Boolean));
    if (!projects.size) return;
    await Promise.allSettled([...projects].flatMap(project => {
      const rows = chats.filter(row => row.project_id === project);
      const requests = [];
      if (rows.some(row => row.paper_slug)) requests.push(KoiApi.listProjectPapers(project).then(({papers}) => {
        for (const row of rows.filter(row => row.paper_slug)) {
          notificationObjectTitles.set(row.id, papers?.find(p => p.slug === row.paper_slug)?.title);
        }
      }));
      if (rows.some(row => row.review_id || row.literature_run_id)) requests.push(KoiApi.listLiteratureRuns(project).then(({runs}) => {
        for (const row of rows.filter(row => row.review_id || row.literature_run_id)) {
          notificationObjectTitles.set(row.id, runs?.find(r => (r.run_id || r.query_hash) === (row.review_id || row.literature_run_id))?.question);
        }
      }));
      return requests;
    }));
    if (request !== agentBellRequest || !rqBellPanelOpen) return;
    renderMessages();
  } catch {
    if (request === agentBellRequest && showList && rqBellPanelOpen) {
      empty.textContent = "Не удалось загрузить сообщения агентов.";
      empty.classList.remove("hidden");
    }
  }
}

function updateRqBellBadge() {
  const badge = document.getElementById("rq-bell-badge");
  const btn = document.getElementById("btn-rq-bell");
  if (!badge || !btn) return;
  const unread = usesAgentMessageBell() ? activeChatCount : rqDiscoveryUnreadCount();
  const title = usesAgentMessageBell() ? "Активные чаты" : "Открытия";
  if (unread > 0) {
    badge.textContent = usesAgentMessageBell() ? String(unread) : unread > 9 ? "+9" : `+${unread}`;
    badge.classList.remove("hidden");
    btn.classList.add("has-unread");
    btn.title = usesAgentMessageBell() ? `${title}: ${unread}` : `${title}: ${unread} новых`;
  } else {
    badge.classList.add("hidden");
    btn.classList.remove("has-unread");
    btn.title = title;
  }
  btn.setAttribute("aria-label", btn.title);
}

function renderRqBellList() {
  if (usesAgentMessageBell()) return;
  const list = document.getElementById("rq-bell-list");
  const empty = document.getElementById("rq-bell-empty");
  if (!list || !empty) return;

  const read = loadReadRqDiscoveryKeys();
  if (!rqDiscoveryFeed.length) {
    list.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");
  list.innerHTML = rqDiscoveryFeed
    .map((d) => {
      const author = escapeHtml((d.author || "коллега").trim());
      const unread = d.key && !read.has(d.key);
      const when = formatRqDiscoveryWhen(d.discovered_at);
      const project = d.project_id
        ? `<span class="rq-bell-item__project">${escapeHtml(d.project_id)}</span>`
        : "";
      return `
        <li class="rq-bell-item${unread ? " is-unread" : ""}" data-key="${escapeHtml(d.key || "")}">
          <div class="rq-bell-item__head">
            <span class="rq-bell-item__author">${author}</span>
            ${project}
            ${when ? `<time class="rq-bell-item__when">${escapeHtml(when)}</time>` : ""}
          </div>
          <p class="rq-bell-item__title">ответил(а) на исследовательский вопрос</p>
          <p class="rq-bell-item__q">${escapeHtml(d.question || "")}</p>
          <p class="rq-bell-item__a">${escapeHtml(d.answer || "")}</p>
        </li>`;
    })
    .join("");
}

function filterAgentBellMessages() {
  const query = (document.getElementById("agent-bell-search")?.value || "").toLocaleLowerCase().trim();
  for (const li of document.querySelectorAll("#rq-bell-list > li")) {
    li.hidden = !li.textContent.toLocaleLowerCase().includes(query);
  }
  const empty = document.getElementById("rq-bell-empty");
  empty.textContent = activeChatCount ? "Чаты не найдены" : "Нет активных чатов";
  empty.classList.toggle("hidden", Boolean(document.querySelector("#rq-bell-list > li:not([hidden])")));
}

function setRqBellPanelOpen(open) {
  const panel = document.getElementById("rq-bell-panel");
  const btn = document.getElementById("btn-rq-bell");
  rqBellPanelOpen = open;
  if (!panel || !btn) return;
  panel.classList.toggle("hidden", !open);
  panel.hidden = !open;
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  if (usesAgentMessageBell()) {
    const sidebar = document.getElementById("agent-chat-conversations");
    const workspace = document.getElementById("workspace");
    if (open && sidebar) {
      if (panel.parentElement !== sidebar) sidebar.append(panel);
      workspace.classList.remove("is-chat-list-hidden", "is-managing-trees");
      toggleAgentChatPanel(false);
    }
    sidebar?.classList.toggle("is-agent-bell-open", open);
    syncWorkspaceSidebarToggle();
    if (open) void refreshAgentMessageBell(true);
    return;
  }
  if (open) {
    const unreadKeys = rqDiscoveryFeed
      .filter((d) => d?.key && !loadReadRqDiscoveryKeys().has(d.key))
      .map((d) => d.key);
    rememberReadRqDiscoveryKeys(unreadKeys);
    updateRqBellBadge();
    renderRqBellList();
  }
}

function unreadKnowledge(projectId) {
  const read = loadReadRqDiscoveryKeys();
  const seen = loadSeenRqDiscoveryKeys();
  return rqDiscoveryFeed.filter(d => d.project_id === projectId && seen.has(d.key) && !read.has(d.key));
}

function updateKnowledgeIndicator() {
  const button = document.getElementById("btn-knowledge");
  if (!button) return;
  const projectId = isCompositeView() ? primaryMemberProjectId() : state.project?.id;
  const unread = unreadKnowledge(projectId);
  button.classList.toggle("has-discoveries", !!unread.length);
  button.setAttribute("aria-label", unread.length ? "База знаний проекта, есть новые открытия" : "База знаний проекта");
  const stack = document.getElementById("rq-discovery-stack");
  if (stack?.firstChild && !unread.some(d => d.key === stack.firstChild.dataset.key)) stack.replaceChildren();
  const discovery = pendingKnowledgeToasts.get(projectId);
  if (discovery && button.getClientRects().length) {
    pendingKnowledgeToasts.delete(projectId);
    const count = new Set(unread.map(d => d.question_id)).size;
    if (unread.some(d => d.key === discovery.key)) showRqDiscoveryToast(discovery, count);
  }
}

function finishKnowledgeVisit() {
  if (!displayedDiscoveries.size) return;
  rememberReadRqDiscoveryKeys([...displayedDiscoveries]);
  displayedDiscoveries.clear();
  updateKnowledgeIndicator();
}

function positionKnowledgeToast() {
  const stack = document.getElementById("rq-discovery-stack");
  if (!stack?.firstChild) return;
  const rect = document.getElementById("btn-knowledge").getBoundingClientRect();
  const center = rect.left + rect.width / 2;
  const left = Math.max(12, Math.min(center - stack.offsetWidth / 2, innerWidth - stack.offsetWidth - 12));
  stack.style.left = left + "px";
  stack.style.top = rect.bottom + 10 + "px";
  stack.style.setProperty("--tip", center - left + "px");
}
window.addEventListener("resize", positionKnowledgeToast);

function showRqDiscoveryToast(discovery, count) {
  const stack = document.getElementById("rq-discovery-stack");
  const button = document.getElementById("btn-knowledge");
  if (!document.getElementById("knowledge-modal").classList.contains("hidden")) {
    if (!activeKnowledgeEditor && document.querySelector("#knowledge-body .knowledge-overview") &&
        !document.querySelector("#knowledge-body dialog[open]")) void loadKnowledgeTab();
    return;
  }
  const el = document.createElement("article");
  el.dataset.key = discovery.key;
  el.className = "rq-discovery-toast";
  el.innerHTML = `
    <button type="button" class="rq-discovery-toast__open">
      <strong>${count > 1 ? "Новые открытия" : "Новое открытие"}</strong>${count > 1 ? ` <strong>· ${count}</strong>` : ""}
      <span translate="no">${escapeHtml(discovery.question)}</span>
      ${discovery.answer ? `<span class="rq-discovery-preview" translate="no">${escapeHtml(discovery.answer)}</span>` : ""}
    </button>
    <button type="button" class="rq-discovery-toast__close" aria-label="Закрыть">×</button>
  `;
  stack.replaceChildren(el);
  positionKnowledgeToast();
  el.querySelector(".rq-discovery-toast__open").onclick = () => button.click();
  el.querySelector(".rq-discovery-toast__close").onclick = () => el.remove();
  setTimeout(() => el.remove(), RQ_DISCOVERY_AUTO_MS);
}

function mergeRqDiscoveryFeed(items) {
  if (!items?.length) return;
  const known = new Set(rqDiscoveryFeed.map((d) => d.key));
  for (const item of items) {
    if (!item?.key || known.has(item.key)) continue;
    rqDiscoveryFeed.unshift(item);
    known.add(item.key);
  }
  rqDiscoveryFeed.sort(
    (a, b) =>
      new Date(b.discovered_at || 0).getTime() - new Date(a.discovered_at || 0).getTime()
  );
  rqDiscoveryFeed = rqDiscoveryFeed.slice(0, 80);
  updateRqBellBadge();
  if (rqBellPanelOpen) renderRqBellList();
}

async function loadRqDiscoveryFeed() {
  try {
    const data = await KoiApi.getRqDiscoveriesFeed(80);
    if (data?.items?.length) mergeRqDiscoveryFeed(data.items);
    else updateRqBellBadge();
    updateKnowledgeIndicator();
  } catch {
    updateRqBellBadge();
  }
}

async function presentRqDiscoveries(items) {
  if (!items?.length) return;
  const normalized = items.map((d) => ({
    ...d,
    discovered_at: d.discovered_at || new Date().toISOString(),
  }));
  mergeRqDiscoveryFeed(normalized);

  const fresh = filterUnseenRqDiscoveries(items);
  if (fresh.length) {
    const keys = fresh.map(d => d.key);
    rememberSeenRqDiscoveryKeys(keys);
    for (const d of fresh) pendingKnowledgeToasts.set(d.project_id, d);
    updateKnowledgeIndicator();
  }
  try {
    await KoiApi.ackRqDiscoveries();
  } catch {
    /* server ack is best-effort */
  }
}

async function refreshProjectsForDiscoveries(discoveries) {
  const ids = new Set(discoveries.map((d) => d.project_id).filter(Boolean));
  if (!ids.size) return;
  const currentId = state.project?.id;
  if (!currentId || !ids.has(currentId)) return;
  try {
    if (state.lab?.projectsById) {
      await focusLabProject(currentId, { reload: true });
    } else if (isCompositeVirtualId(currentId)) {
      state.project = await KoiApi.getComposite(currentId.slice("composite:".length));
      renderMindmap();
    } else {
      state.project = await KoiApi.getProject(currentId);
      renderMindmap();
    }
    const openKanban = state.project?.nodes?.find((n) => n.id === state.kanbanNodeId);
    if (openKanban?.board_id && state.project.boards) {
      renderKanbanBoard(state.project.boards[openKanban.board_id]);
    }
    const mqNode = state.project?.nodes?.find((n) => n.id === state.questionsNodeId);
    if (mqNode) renderMethodQuestionsBody(mqNode);
  } catch (err) {
    console.warn("Project refresh after RQ discovery failed:", err.message);
  }
}

async function checkPendingRqDiscoveries() {
  try {
    const data = await KoiApi.getRqDiscoveries();
    let discoveries = data?.discoveries || [];
    if (!discoveries.length) {
      const feed = await KoiApi.getRqDiscoveriesFeed();
      discoveries = filterUnseenRqDiscoveries(feed?.items || []).filter(
        (item) =>
          new Date(item.discovered_at || 0).getTime() >= rqDiscoverySessionStartedAt
      );
    }
    if (!discoveries.length) return;
    await presentRqDiscoveries(discoveries);
    await refreshProjectsForDiscoveries(discoveries);
  } catch {
    /* git/sync may be unavailable */
  }
}

function initRqBell() {
  const btn = document.getElementById("btn-rq-bell");
  const wrap = document.querySelector(".rq-bell-wrap");
  if (!btn || !wrap) return;

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    setRqBellPanelOpen(!rqBellPanelOpen);
  });

  document.addEventListener("click", (e) => {
    if (!rqBellPanelOpen) return;
    if (wrap.contains(e.target) || document.getElementById("rq-bell-panel")?.contains(e.target)) return;
    setRqBellPanelOpen(false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && rqBellPanelOpen) setRqBellPanelOpen(false);
  });

  if (usesAgentMessageBell()) {
    const panel = document.getElementById("rq-bell-panel");
    panel.setAttribute("aria-label", "Активные чаты");
    panel.querySelector(".rq-bell-panel__title").textContent = "Активные чаты";
    panel.querySelector(".rq-bell-panel__hint").hidden = true;
    panel.querySelector(".rq-bell-panel__head").insertAdjacentHTML("afterend",
      '<div class="note-controls"><form class="note-search"><input type="search" id="agent-bell-search" placeholder="Поиск…" aria-label="Поиск чатов"></form></div>');
    const search = panel.querySelector(".note-search");
    search.addEventListener("submit", (event) => { event.preventDefault(); filterAgentBellMessages(); });
    search.addEventListener("input", filterAgentBellMessages);
    document.getElementById("rq-bell-empty").textContent = "Загружаем чаты…";
    void refreshAgentMessageBell();
    setInterval(() => {
      if (!document.hidden) void refreshAgentMessageBell();
    }, 5000);
  } else {
    void loadRqDiscoveryFeed();
  }
  renderRqBellList();
  updateRqBellBadge();
}

function applySyncStatus(data) {
  syncStatus = data;
  const btn = document.getElementById("btn-sync");
  const badge = document.getElementById("sync-behind-badge");
  applyProjectListPullStatus();
  if (!btn) return;

  if (!data?.ok) {
    btn.classList.remove("has-updates");
    setSyncError(data?.error || "Git недоступен");
    if (badge) badge.classList.add("hidden");
    return;
  }

  const behind = Number(data.behind) || 0;
  btn.classList.toggle("has-updates", behind > 0);
  if (!btn.classList.contains("has-error")) {
    btn.title =
      behind > 0
        ? `Синхронизировать: на origin ${behind} новых коммитов`
        : "Синхронизировать с git";
  }
  if (badge) {
    if (behind > 0) {
      badge.textContent = behind > 9 ? "9+" : String(behind);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }
}

function treePullAffectsCurrent(projectId) {
  const currentId = state.project?.id;
  if (!currentId || !projectId) return false;
  if (currentId === projectId) return true;
  if (!isCompositeView()) return false;
  return (state.project?.members || []).some(
    (m) => (m.project_id || m.id) === projectId
  );
}

/** Per-tree git pull; independent of the topbar Sync (can run in parallel). */
async function runTreeProjectSync(projectId) {
  if (!projectId || treeSyncingIds.has(projectId)) return;

  treeSyncingIds.add(projectId);
  const liveBtn = () =>
    Array.from(document.querySelectorAll(".project-list__pull")).find(
      (el) => el.dataset.pullProjectId === projectId
    );
  liveBtn()?.classList.add("is-syncing");
  liveBtn()?.classList.remove("has-error");
  liveBtn()?.setAttribute("aria-busy", "true");
  setStatus(`Git pull: ${projectId}…`);

  try {
    const result = await KoiApi.pullSync(projectId);

    if (result.action === "pulled") {
      const currentId = state.project?.id;
      const shouldReload = treePullAffectsCurrent(projectId);
      await loadProjectList(currentId);
      if (shouldReload && currentId) {
        if (isCompositeVirtualId(currentId)) {
          await switchComposite(currentId.slice("composite:".length));
        } else {
          await switchProject(currentId);
        }
      }
      if (result.rq_discoveries?.length) {
        await presentRqDiscoveries(result.rq_discoveries);
      } else {
        await loadRqDiscoveryFeed();
      }
      setStatus(`Git pull «${projectId}»: готово`);
      return;
    }

    if (result.action === "none") {
      setStatus(`Git pull «${projectId}»: уже актуально`);
      return;
    }

    const msg =
      result.message || result.error || "Синхронизация не выполнена";
    setStatus(msg, true);
    const btn = liveBtn();
    if (btn) {
      btn.classList.add("has-error");
      btn.title = msg;
    }
  } catch (err) {
    setStatus(err.message, true);
    const btn = liveBtn();
    if (btn) {
      btn.classList.add("has-error");
      btn.title = err.message;
    }
  } finally {
    treeSyncingIds.delete(projectId);
    const btn = liveBtn();
    btn?.classList.remove("is-syncing");
    btn?.removeAttribute("aria-busy");
    void refreshSyncStatus();
  }
}

async function refreshSyncStatus({ fetch = true } = {}) {
  try {
    const data = await KoiApi.getSyncStatus(fetch);
    applySyncStatus(data);
    return data;
  } catch {
    applySyncStatus({ ok: false, error: "Не удалось проверить git" });
    return null;
  }
}

async function runProjectSync() {
  const btn = document.getElementById("btn-sync");
  if (btn?.classList.contains("is-syncing")) return;

  btn?.classList.add("is-syncing");
  setSyncError(null);
  try {
    const result = await KoiApi.pullSync();
    applySyncStatus(result);

    if (result.action === "pulled") {
      const currentId = state.project?.id;
      await loadProjectList(currentId);
      if (currentId) await switchProject(currentId);
      if (result.rq_discoveries?.length) {
        await presentRqDiscoveries(result.rq_discoveries);
      } else {
        await loadRqDiscoveryFeed();
      }
      setSyncError(null);
      return;
    }

    if (result.action === "none") {
      setSyncError(null);
      return;
    }

    const isError =
      result.action === "failed" ||
      result.action === "blocked" ||
      result.needs_console;
    if (isError) {
      setSyncError(result.message || "Синхронизация не выполнена");
    }
  } catch (err) {
    setSyncError(err.message);
  } finally {
    btn?.classList.remove("is-syncing");
    void refreshSyncStatus();
  }
}

function initSync() {
  initRqBell();
  if (usesAgentMessageBell()) void loadRqDiscoveryFeed();
  document.getElementById("btn-sync")?.addEventListener("click", () => {
    void runProjectSync();
  });
  // Automatic remote checks belong to the daily/done scheduler.
  void refreshSyncStatus({ fetch: false });
  void checkPendingRqDiscoveries();
  if (syncPollTimer) clearInterval(syncPollTimer);
  syncPollTimer = null;
  if (rqDiscoveryPollTimer) clearInterval(rqDiscoveryPollTimer);
  rqDiscoveryPollTimer = setInterval(() => {
    void checkPendingRqDiscoveries();
  }, RQ_DISCOVERY_POLL_MS);
}

let agentEdits = [];
let agentRevisions = {};
const agentReadOnlyText = "Агент работает · только просмотр";

function agentEditingTree(id, boardId, cardId) {
  return agentEdits.some(edit => edit.area === "tree" && edit.project_id === id &&
    (!edit.board_id || edit.board_id === boardId) && (!edit.card_id || edit.card_id === cardId));
}

function agentEditingReport() {
  return agentEditingTree(reportWriteProjectId(), state.reportBoardId, state.reportCardId);
}

function syncAgentReportLock() {
  if (!state.reportCardId || reportLinkedReadOnly || isHubMode()) return;
  const locked = agentEditingReport();
  const editor = getReportBlockEditor();
  if (editor.readOnly !== locked) {
    editor.readOnly = locked;
    if (!editor.host.querySelector(".report-block-input")) editor.paint();
  }
  document.getElementById("report-edit-note").hidden = !locked;
  document.getElementById("card-report-save").disabled = locked;
  document.getElementById("card-report-tags").inert = locked;
  const status = document.getElementById("report-save-status");
  if (locked) {
    status.dataset.agentLocked = "true";
    status.textContent = state.reportDirty ? "Ваши изменения не сохранены" : agentReadOnlyText;
  } else if (status.dataset.agentLocked) {
    delete status.dataset.agentLocked;
    status.textContent = state.reportDirty ? "Есть изменения" : "Сохранено";
  }
}

function refreshAgentBoard() {
  const project = state.project;
  if (!project) return;
  const node = project.nodes.find(n => n.id === state.kanbanNodeId);
  const board = node && getBoardForNode(project, node);
  if (isKanbanModalOpen() && !document.querySelector("#kanban-modal .inline-edit-field:not(.hidden)")) {
    if (board) {
      fillKanbanNodeMeta(node);
      renderActiveKanbanView(board, node);
    } else hideModal("kanban-modal");
  }
  if (state.reportCardId && !reportLinkedReadOnly) {
    const reportBoard = getBoard(project, state.reportBoardId);
    const card = reportBoard && getBoardCard(reportBoard, state.reportCardId);
    if (card) {
      document.getElementById("card-report-card-title").textContent = card.title;
      renderCardReportTags(card);
    }
  }
  const current = project.nodes.find(n => n.id === state.activeNodeId);
  if (current && !document.getElementById("node-modal").classList.contains("hidden") &&
      !document.querySelector("#node-edit-block .inline-edit-field:not(.hidden)")) fillNodeEdit(current);
}

async function refreshAgentTrees(edits, revisions) {
  const treeScopes = rows => JSON.stringify(rows.filter(edit => edit.area === "tree"));
  const changed = new Set([...Object.keys(agentRevisions), ...Object.keys(revisions)]
    .filter(id => agentRevisions[id] !== revisions[id]));
  if (!changed.size && treeScopes(edits) === treeScopes(agentEdits)) return true;

  const projects = state.lab.projectsById;
  const targets = Object.values(projects).filter(project => changed.has(project.id) ||
    project.members?.some(member => changed.has(member.project_id)));
  const updates = await Promise.all(targets.map(project => isCompositeVirtualId(project.id)
    ? KoiApi.getComposite(project.id.slice("composite:".length)) : KoiApi.getProject(project.id)));
  if (projects !== state.lab.projectsById || document.querySelector("#nodes-layer [contenteditable], #kanban-modal .inline-edit-field:not(.hidden)")) return false;
  for (const project of updates) {
    projects[project.id] = project;
    if (state.project?.id === project.id) state.project = project;
  }
  agentEdits = edits;
  renderLabMindmap({preserveCamera: true});
  refreshAgentBoard();
  agentRevisions = revisions;
  return true;
}

async function syncAgentWorkspace(previous) {
  const canvas = document.querySelector(".project-canvas[open]");
  const literature = document.querySelector("#literature-workspace:not([hidden])");
  const knowledge = !document.getElementById("knowledge-modal").classList.contains("hidden");
  const status = document.getElementById("agent-edit-status");
  const active = (area, id) => edit => edit.area === area && edit.project_id === id;

  if (canvas) {
    const busy = agentEdits.some(active("canvas", canvas.dataset.projectId));
    status.hidden = !busy;
    canvas.setAgentBusy(busy);
  } else if (literature) {
    const projectId = literature.dataset.projectId;
    const here = active("literature", projectId);
    const busy = agentEdits.some(here);
    status.hidden = !busy;
    if (busy || previous.some(here)) literature.contentWindow.postMessage({type: "agent-edit", projectId, busy}, location.origin);
  } else if (isPaperModalOpen()) {
    status.hidden = !agentEditingPaper();
    if (agentEditingPaper() || previous.some(edit => edit.area === "paper")) {
      updatePaperEditorLock();
      await pollPaperDiskChanges();
    }
  } else if (knowledge) {
    const here = active("knowledge", knowledgeState.projectId);
    const locked = path => agentEdits.some(edit => here(edit) && (!edit.knowledge_paths.length || edit.knowledge_paths.includes(path)));
    status.hidden = activeKnowledgeEditor ? !locked(knowledgeState.docPath) : !agentEdits.some(here);
    if (agentEdits.some(here) || previous.some(here)) {
      if (activeKnowledgeEditor) await activeKnowledgeEditor.syncAgent(locked(knowledgeState.docPath));
      else {
        await refreshKnowledgeAfterChat({}, true);
        for (const button of document.querySelectorAll(".knowledge-document-delete")) {
          button.disabled = locked(button.previousElementSibling?.dataset.knowledgePath);
        }
      }
    }
  } else {
    status.hidden = !agentEditingTree(state.project?.id) || Boolean(state.reportCardId);
  }
  if (state.reportCardId && !reportLinkedReadOnly) {
    syncAgentReportLock();
    if (agentEditingReport() || previous.some(active("tree", reportWriteProjectId()))) {
      await refreshOpenReportFromServer(reportIdentity());
    }
  }
}

async function pollAgentEdits() {
  try {
    if (!state.lab?.projectsById) return;
    const {edits, revisions} = await KoiApi.agentEdits();
    const previous = agentEdits;
    if (!edits.length && !previous.length && !Object.keys(agentRevisions).length) return;
    if (!await refreshAgentTrees(edits, revisions)) return;
    agentEdits = edits;
    await syncAgentWorkspace(previous);
  } catch (error) {
    console.warn("Agent update:", error.message);
  } finally {
    setTimeout(pollAgentEdits, agentEdits.length ? 750 : 1500);
  }
}

async function refreshProjectDiscovery() {
  try {
    const data = await KoiApi.getProjectDiscovery(projectDiscoveryRevision);
    if (!data?.ok) return;
    // Leave this revision pending while the user is choosing tags.
    if (isKanbanModalOpen() && document.querySelector("#kanban-board .kb-inline-tags")) return;
    const changes = data.changes || {};
    const added = changes.added || [];
    const removed = changes.removed || [];
    const changed = (changes.changed || []).filter(item => !(item.id in agentRevisions));
    if (!added.length && !removed.length && !changed.length) {
      projectDiscoveryRevision = data.revision ?? projectDiscoveryRevision;
      return;
    }

    const currentId = state.project?.id;
    const previousNode = state.project?.nodes?.find((n) => n.id === state.kanbanNodeId);
    const previousBoard = previousNode && getBoardForNode(state.project, previousNode);
    await loadLab();
    if (currentId) {
      await loadProjectList(currentId);
      if (state.lab?.projectsById?.[currentId]) {
        state.project = state.lab.projectsById[currentId];
        setActiveProjectInList(currentId);
      }
    } else {
      await loadProjectList();
    }

    renderLabMindmap({
      preserveCamera: !added.length && !removed.length,
      fitLab: (added.length > 0 || removed.length > 0) && getViewMode() === "chief",
    });
    const node = state.project?.nodes?.find((n) => n.id === state.kanbanNodeId);
    const board = node && getBoardForNode(state.project, node);
    if (board && isKanbanModalOpen() && JSON.stringify(board) !== JSON.stringify(previousBoard)) {
      if (document.querySelector("#kanban-board .kb-inline-tags")) return;
      renderActiveKanbanView(board, node);
    }
    projectDiscoveryRevision = data.revision ?? projectDiscoveryRevision;

    for (const item of added) {
      const title = (item.title || item.id || "проект").trim();
      setStatus(`Новый проект на диске: ${title}`);
    }
  } catch (err) {
    console.warn("Project discovery poll failed:", err.message);
  }
}

function initProjectDiscoveryPoll() {
  void refreshProjectDiscovery();
  if (projectDiscoveryPollTimer) clearInterval(projectDiscoveryPollTimer);
  projectDiscoveryPollTimer = setInterval(() => {
    void refreshProjectDiscovery();
  }, PROJECT_DISCOVERY_POLL_MS);
}

function initSettings() {
  document.getElementById("btn-dismiss-inbox-hint")?.addEventListener("click", () => {
    dismissInboxHint();
  });
  document.getElementById("btn-show-inbox-hint")?.addEventListener("click", () => {
    showInboxHint();
  });
  document.getElementById("btn-copy-inbox-bootstrap")?.addEventListener("click", () => {
    void copyInboxBootstrap(document.getElementById("agent-chat-inbox-copy-status"));
  });
  document.getElementById("btn-mark-inbox-configured")?.addEventListener("click", () => {
    void markInboxConfigured().then(() => {
      showAgentChatInboxPrompt("");
      const status = document.getElementById("agent-chat-inbox-copy-status");
      if (status) status.textContent = "Inbox отмечен как настроенный.";
    });
  });
  document.getElementById("agent-chat-inbox-prompt-copy")?.addEventListener("click", async () => {
    const status = document.getElementById("agent-chat-inbox-prompt-status");
    await copyAgentChatInboxPrompt(status);
  });
  void refreshAppSettings();
}

function syncConversationAgent(controller, panel) {
  const select = document.querySelector(`#${panel}-form [data-cli-agent]`);
  const backend = controller.row?.backend;
  if (select && select.dataset.conversation !== controller.row?.id) {
    if (backend && [...select.options].some(o => o.value === backend)) applyCliChoice(select, backend, controller.row?.model ?? savedCliModel(backend));
    select.dataset.conversation = controller.row?.id || "";
  }
}

function withLiveAnswer(data) {
  return (data.items || []).map(item => data.live?.item_id === item.id
    ? { ...item, acp_active: true, awaitingDecision: Boolean(data.live.permission), ...(data.live.text ? { answer: data.live.text, streaming: true } : {}) } : item);
}

function mountResearchWorkspace(workspace, dock, treeLink) {
  const experimentsButton = document.createElement("button");
  experimentsButton.id = "btn-experiments";
  experimentsButton.className = "workspace-dock__item";
  experimentsButton.title = "Эксперименты";
  experimentsButton.setAttribute("aria-label", experimentsButton.title);
  experimentsButton.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3v14h16M5 13l4-5 3 2 5-7"/></svg>';
  if (!window.__HUB__) treeLink.after(experimentsButton);
  const experiments = experimentsPanel(KoiApi, async project => {
    await syncWorkspaceChatContext();
    const inScope = () => !experiments.hidden && experiments.dataset.project === project &&
      mainConversations.contextScope?.kind === "experiments" &&
      mainConversations.contextScope.project_id === project;
    if (!inScope()) return;
    workspace.classList.remove("is-chat-list-hidden");
    const chats = await KoiApi.listConversations({project_id: project});
    if (!inScope()) return;
    const existing = chats.items.find(row => row.kind === "experiments" && row.pending && row.last_message_preview === syncQuestion);
    if (existing) {
      await mainConversations.select(existing);
      return;
    }
    const {item} = await KoiApi.createConversation({
      project_id: project, kind: "experiments", title: "Синхронизация метрик",
    });
    if (!inScope()) return;
    await mainConversations.select(item);
    if (!inScope() || mainConversations.row?.id !== item.id) return;
    const agent = chatCliAgent(), model = chatCliModel();
    const res = await KoiApi.sendAgentQuestion({
      project_id: project, conversation_id: item.id, question: syncQuestion, purpose: "agent",
      cli_agent: agent, cli_model: model, ...codexOptions(agent, model),
    });
    if (!res?.item?.id) throw new Error("Не удалось отправить запрос агенту.");
    if (inScope() && mainConversations.row?.id === item.id) {
      agentChatItems = [res.item, ...agentChatItems.filter(i => i.id !== res.item.id)];
      renderAgentChatLog({scrollToBottom: true});
      await refreshAgentChat({scrollToBottom: true});
    }
  });
  workspace.append(experiments);
  experimentsButton.addEventListener("click", async () => {
    if (!await leaveCardWorkspace()) return;
    const url = new URL(location.href);
    for (const key of ["board", "card", "discuss"]) url.searchParams.delete(key);
    history.replaceState(history.state, "", url);
    experiments.open(state.project?.id);
    updateSelection();
    void syncWorkspaceChatContext();
  });
  const literature = document.createElement("iframe");
  literature.id = "literature-workspace";
  literature.title = "Обзор литературы";
  literature.hidden = true;
  const paper = document.getElementById("paper-modal");
  const knowledge = document.getElementById("knowledge-modal");
  workspace.append(literature, paper, knowledge);
  const related = document.getElementById("btn-related-work");
  const paperButton = document.getElementById("btn-paper");
  const knowledgeButton = document.getElementById("btn-knowledge");

  const canvasButton = document.getElementById("btn-project-canvas");
  const treeModes = workspace.querySelector(".view-control--canvas");
  function activeTool() {
    if (!experiments.hidden) return experimentsButton;
    return workspace.querySelector(".project-canvas[open]") ? canvasButton : !literature.hidden ? related : !paper.classList.contains("hidden") ? paperButton
      : !knowledge.classList.contains("hidden") ? knowledgeButton : treeLink;
  }
  async function changeTree(target, fitProgram = false) {
    const tool = activeTool();
    if (activeKnowledgeEditor && !await activeKnowledgeEditor.flush()) return;
    if (state.reportDirty && !await saveCardReport()) return;
    if (paperState.texDirty && !await savePaperTex()) return;
    const canvas = workspace.querySelector(".project-canvas[open]");
    if (canvas && !await canvas.leaveCanvas()) return;
    if (activeKnowledgeEditor) detachKnowledgeEditor();
    if (tool === paperButton) stopPaperPollingAll();
    if (!document.getElementById("card-report-modal").classList.contains("hidden")) closeCardReport();
    if (!document.getElementById("kanban-modal").classList.contains("hidden")) hideModal("kanban-modal");
    researchChatNavigation.followActive = true;
    researchChatNavigation.keepAllPrograms = false;
    if (tool === treeLink) setViewMode(fitProgram ? "teamlead" : "researcher", {rerender: false});
    await focusLabProject(target, {animate: tool === treeLink, fitTree: !fitProgram});
    const url = new URL(location.href);
    url.searchParams.set("project", target);
    for (const key of ["board", "card", "paper", "paper_comment", "paper_range", "paper_rev", "path", "discuss"]) url.searchParams.delete(key);
    if (tool === knowledgeButton) url.searchParams.set("knowledge", "1");
    history.replaceState(history.state, "", url);

    if (tool === knowledgeButton) {
      await openKnowledgeModal();
    } else if (tool === experimentsButton) {
      experiments.open(target);
      await syncWorkspaceChatContext();
    } else if (tool === related) {
      if (isCompositeView() && !state.literatureBranchId) setLiteratureBranchId(primaryMemberProjectId());
      openLiterature();
    } else if (tool === paperButton) {
      openPaperModal();
    } else if (tool === canvasButton) {
      await openActiveProjectCanvas();
    }
  }

  const select = document.getElementById("tree-context-select");
  const path = select.closest("nav");
  const treeLabel = path.querySelector(".tree-context__name");
  if (!isHubMode()) wireTreeName(treeLabel, () => select.value, () => openLevel("tree"));
  path.addEventListener("click", event => openLevel(event.target.closest("[data-path-level]")?.dataset.pathLevel));
  function openLevel(level) {
    if (level && activeTool() === treeLink) labNavigation?.goToLevel(level);
  }
  select.addEventListener("change", () => switchTree(select.value));

  async function switchTree(target, fitProgram = false) {
    syncTreeContext(state.project?.id);
    if (!target || select.disabled) return false;
    if (target === state.project?.id) {
      if (fitProgram) labNavigation?.goToLevel("program");
      return true;
    }
    select.disabled = true;
    try {
      await changeTree(target, fitProgram);
      return state.project?.id === target;
    } catch (error) {
      setStatus(error.message, true);
      return false;
    } finally {
      select.disabled = false;
      syncTreeContext(state.project?.id);
    }
  }

  async function openProgram(id) {
    const nav = researchChatNavigation;
    const group = nav.groups().find(group => group.id === id);
    if (!group?.trees.length) return;
    const tree = group.trees.find(tree => tree.id === state.project?.id) || group.trees[0];
    const tool = activeTool();
    // Fit the row to the space left after the chat list opens.
    if (tool === treeLink && !nav.controller.contextScope) nav.openList();
    if (!await switchTree(tree.id, tool === treeLink)) return;
    if (tool === treeLink) return nav.selectGroup(group);
    if (tool === knowledgeButton) return openKnowledgeChat({list: true});
    if (tool !== paperButton || activePaperEntry()) nav.openList();
  }

  let chatArea;
  function rememberChatVisibility() {
    if (!chatArea) return;
    try {
      localStorage.setItem(chatArea, String(workspaceChatVisible(workspace)));
    } catch { /* Storage may be disabled. */ }
  }
  window.addEventListener("pagehide", rememberChatVisibility);

  function updateSelection() {
    const active = activeTool();
    const area = "koi-chat-visible:" + (active.id || "trees");
    if (area !== chatArea) {
      rememberChatVisibility();
      chatArea = area;
      let saved = null;
      try { saved = localStorage.getItem(area); } catch { /* Use the area default. */ }
      const visible = saved === null ? active === treeLink || active === experimentsButton : saved === "true";
      workspace.classList.toggle("is-chat-list-hidden", !visible);
      toggleAgentChatPanel(false);
    }
    treeModes.hidden = active !== treeLink;
    for (const crumb of path.querySelectorAll("[data-path-level]")) {
      crumb.disabled = active !== treeLink;
    }
    updateViewChrome();
    syncChatChevron();
    for (const button of [treeLink, experimentsButton, related, paperButton, knowledgeButton, canvasButton]) {
      if (button === active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  }
  const observer = new MutationObserver(updateSelection);
  for (const panel of [paper, knowledge]) observer.observe(panel, { attributes: true, attributeFilter: ["class"] });

  observer.observe(workspace, { childList: true });
  updateSelection();

  function leaveTool(event) {
    const canvas = workspace.querySelector(".project-canvas[open]");
    if (canvas) {
      const control = event.target.closest("button, a");
      event.preventDefault();
      event.stopImmediatePropagation();
      void canvas.leaveCanvas().then(closed => {
        if (closed && control?.isConnected) control.click();
      });
      return;
    }
    if (!paper.classList.contains("hidden")) {
      paper.querySelector(".modal-close").click();
      if (!paper.classList.contains("hidden")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }
    if (!knowledge.classList.contains("hidden")) hideModal("knowledge-modal");
    const leavingExperiments = !experiments.hidden;
    experiments.close();
    const leavingLiterature = !literature.hidden;
    literature.hidden = true;
    updateSelection();
    if (leavingLiterature || leavingExperiments) void syncWorkspaceChatContext();
  }
  dock.addEventListener("click", event => {
    const button = event.target.closest(".workspace-dock__item");
    if (!button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const covered = button === experimentsButton && (isKanbanModalOpen() || state.reportCardId);
    if (!covered && button !== treeLink && button.getAttribute("aria-current") === "page") {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    leaveTool(event);
    if (event.defaultPrevented || button !== related) return;
    event.preventDefault();
    openLiterature();
  }, true);
  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== literature.contentWindow ||
        event.data?.type !== "literature-scope" || event.data.project !== literature.dataset.projectId) return;
    literature.dataset.reviewId = event.data.review || "";
    if (!literature.hidden) void syncWorkspaceChatContext();
  });
  function openLiterature(row) {
    const url = new URL(related.href);
    const review = row?.review_id || row?.literature_run_id;
    if (row) url.searchParams.set("project", row.project_id);
    if (review) url.searchParams.set("review", review);
    url.searchParams.set("embedded", "1");
    if (window.researchOSDesktop || new URLSearchParams(location.search).get("desktop") === "1") {
      url.searchParams.set("desktop", "1");
    }
    literature.dataset.projectId = url.searchParams.get("project") || primaryMemberProjectId();
    if (literature.src !== url.href || (row && literature.dataset.reviewId !== (review || ""))) {
      literature.dataset.reviewId = review || "";
      literature.src = url.href;
    }
    literature.hidden = false;
    updateSelection();
    void syncWorkspaceChatContext();
  }
  openActiveChat = async row => {
    if (await researchChatNavigation.leaveContext() === false) return;
    const project = row.project_id;
    if (row.card_id) {
      await openChatCard(new URLSearchParams({project, board: row.board_id, card: row.card_id}));
      if (state.reportCardId !== row.card_id || reportWriteProjectId() !== project) return;
    } else if (project) {
      const grouped = state.lab.grouped;
      const target = resolveRequestedBranchId(project, grouped)
        ? resolvePreferredProjectId(project, grouped, state.lab.projectsById) : project;
      await focusLabProject(target, {reload: true, fitTree: true});
      if (isCompositeView() && target !== project) setLiteratureBranchId(project);
      if (row.board_id) {
        const board = getBoard(state.project, row.board_id);
        const node = state.project.nodes.find(n => n.id === board?.owner_node_id);
        if (!node || boardWriteProjectId(board) !== project) throw new Error("Доска не найдена");
        openKanbanModal(node);
      } else if (row.kind === "knowledge") {
        const path = row.document_path || row.knowledge_paths?.[0];
        if (path) await openKnowledgeDocumentPage(project, path);
        else await openKnowledgeModal();
      } else if (row.kind === "paper") {
        paperState.activeKey = row.paper_slug ? `${project}:${row.paper_slug}` : null;
        await openPaperModal();
      } else if (["literature", "literature_chat"].includes(row.kind)) openLiterature(row);
      else if (row.kind === "canvas") await openActiveProjectCanvas();
      else if (row.kind === "experiments") experiments.open(project);
    }
    updateSelection();
    await syncWorkspaceChatContext();
    if (!project) await researchChatNavigation.focusConversation(row);
    await mainConversations.openNotification(row, row.active_id);
    const decision = mainConversations.controls.querySelector(".wf-requests, .permission-card");
    if (decision) decision.scrollIntoView({block: "nearest"});
    else if (row.waiting && row.cycle) mainConversations.flowButton?.click();
    else mainConversations.log.scrollTop = mainConversations.log.scrollHeight;
  };

  for (const section of document.querySelectorAll(".conversation-rail")) {
    section.addEventListener("click", event => {
      const control = event.target.closest("button, a");
      if (!control || control.matches("#btn-agent-chat, #btn-rq-bell, [data-research-collapse]") || control.closest(".rq-bell-wrap")) return;
      if (control.matches('.program-folder:not([data-program-id="global"])')) {
        event.stopPropagation();
        void openProgram(control.dataset.programId);
        return;
      }
      leaveTool(event);
    }, true);
  }
}

function initUnifiedNavigation() {
  if (isHubMode() || !usesChatNavigation()) return;
  const sidebar = document.getElementById("agent-chat-conversations");
  localStorage.removeItem(LAB_HIDDEN_TREES_KEY);
  if (state.lab) state.lab.hiddenTreeIds = new Set();
  const workspace = document.getElementById("workspace");
  workspace.classList.add("unified-navigation", "compact-chat");
  document.body.classList.add("navigation-left", "unified-workspace");
  const header = document.querySelector(".topbar");
  new ResizeObserver(() => {
    workspace.style.setProperty("--workspace-header-height", `${header.getBoundingClientRect().height}px`);
  }).observe(header);
  const panel = document.getElementById("agent-chat-panel");
  workspace.prepend(panel);
  const layout = panel.querySelector(".conversation-layout");
  layout.prepend(layout.querySelector(".conversation-rail"), sidebar);
  const toolbar = document.querySelector(".topbar-row > .toolbar");
  const chatToggle = document.getElementById("btn-agent-chat");
  chatToggle.setAttribute("aria-controls", "agent-chat-panel");
  chatToggle.classList.remove("btn-chat-toggle");
  chatToggle.classList.add("conversation-icon-button");
  layout.querySelector(".conversation-nav-toggle").remove();
  layout.querySelector(".conversation-rail").prepend(chatToggle);
  layout.querySelector(".conversation-rail").append(document.getElementById("btn-app-variant"));
  chatToggle.after(toolbar.querySelector(".rq-bell-wrap"));
  const dock = document.querySelector(".workspace-dock");
  const treeLink = document.createElement("a");
  treeLink.className = "workspace-dock__item";
  treeLink.href = "#mindmap-viewport";
  treeLink.title = "Деревья";
  treeLink.setAttribute("aria-label", "Деревья");
  treeLink.setAttribute("aria-current", "page");
  treeLink.innerHTML = '<span class="liquid-icon liquid-icon--TreeSection" aria-hidden="true"></span>';
  document.getElementById("mindmap-viewport").tabIndex = -1;
  dock.prepend(treeLink);
  mountResearchWorkspace(workspace, dock, treeLink);
  dock.setAttribute("aria-label", "Рабочие области");
  toolbar.before(dock);
  document.getElementById("agent-chat-panel").classList.remove("hidden");
  syncWorkspaceSidebarToggle(true);
  sidebar.setAttribute("aria-label", "Навигация по исследованиям");
  const heading = document.createElement("h2"); heading.className = "unified-navigation-title";
  heading.textContent = "Управление деревьями";
  const navigationHeading = document.createElement("div"); navigationHeading.className = "unified-navigation-heading";
  navigationHeading.append(heading);
  layout.querySelector("[data-current-project]").remove();
  const actions = document.createElement("div"); actions.className = "unified-navigation-actions research-tree-actions";
  const archive = document.getElementById("projects-archive-bar");
  const createProject = document.getElementById("btn-new-project");
  createProject.className = "btn conversation-create";
  createProject.textContent = "Новое дерево";
  createProject.title = "Создать дерево исследований";
  createProject.setAttribute("aria-label", "Создать дерево исследований");
  createProject.insertAdjacentHTML("afterbegin", '<span class="liquid-icon liquid-icon--TreeSection" aria-hidden="true"></span>');
  actions.append(createProject, archive);
  const list = document.getElementById("project-list");
  const chats = document.createElement("div"); chats.className = "unified-chat-navigation";
  chats.append(list);
  const management = document.createElement("div"); management.className = "research-tree-management";
  management.append(navigationHeading, actions, chats);
  sidebar.replaceChildren(management);
  const openList = () => {
    workspace.classList.remove("is-chat-list-hidden", "is-managing-trees");
    researchChatNavigation.host.append(actions);
    toggleAgentChatPanel(false);
  };
  researchChatNavigation = new ResearchChatNavigation({ sidebar,
    rail: layout.querySelector(".conversation-rail"),
    activeTree: () => state.project?.id,
    groups: () => {
      const grouped = state.lab?.grouped;
      const groups = [...(grouped?.groups || [])];
      if (grouped?.ungrouped?.length) groups.push({id: "ungrouped", title: "Без программы", projects: grouped.ungrouped});
      const hidden = hiddenCompositeMemberIds(grouped);
      const programs = groups.map((group, index) => ({ id: group.id || "program-" + index, title: group.title,
        trees: programLayoutItems(group, hidden).filter(tree => !isTreeArchived(tree.id)).map(tree => ({ ...tree,
          projectIds: tree.kind === "composite" ? [...(group.composites.find(c => compositeVirtualId(c.id) === tree.id)?.member_ids || [])].sort((a, b) => Number(b === state.literatureBranchId) - Number(a === state.literatureBranchId)) : [tree.id]
        }))
      })).filter(group => group.trees.length);
      const trees = [...new Map(programs.flatMap(group => group.trees).map(tree => [tree.id, tree])).values()];
      return [...programs, {id: "all", title: "Все чаты", icon: "all", trees}, {id: "global", title: "Общие чаты", icon: "chat", trees: []}];
    },
    chooseTree: async id => {
      if (id === "global") return;
      if (activeKnowledgeEditor && !document.getElementById("knowledge-modal").classList.contains("hidden")) {
        if (!await activeKnowledgeEditor.flush()) return;
        detachKnowledgeEditor();
        hideModal("knowledge-modal");
      }
      if (state.lab?.projectsById?.[id]) return focusLabProject(id, {animate: true, fitTree: researchChatNavigation.quick});
      if (isCompositeVirtualId(id)) return switchComposite(id.slice("composite:".length));
      return switchProject(id);
    },
    leaveContext: async () => {
      const canvas = workspace.querySelector(".project-canvas[open]");
      if (canvas && !await canvas.leaveCanvas()) return false;
      const literature = document.getElementById("literature-workspace");
      if ((literature && !literature.hidden) || document.querySelector("#experiments-workspace:not([hidden])")) treeLink.click();
      if (!document.getElementById("paper-modal").classList.contains("hidden")) {
        document.querySelector("#paper-modal .modal-close")?.click();
        if (!document.getElementById("paper-modal").classList.contains("hidden")) return false;
      }
      if (!document.getElementById("card-report-modal").classList.contains("hidden")) {
        await closeReportModal();
        if (!document.getElementById("card-report-modal").classList.contains("hidden")) return false;
      }
      if (activeKnowledgeEditor && !await activeKnowledgeEditor.flush()) return false;
      if (!document.getElementById("knowledge-modal").classList.contains("hidden")) hideModal("knowledge-modal");
      hideModal("kanban-modal");
      await syncWorkspaceChatContext();
    }, openList, collapse: toggleWorkspaceSidebar
  });
  researchChatNavigation.host.append(actions);
  if (researchChatNavigation.quick) {
    createProject.className = 'btn conversation-icon-button research-quick-create-tree';
    createProject.replaceChildren(createProject.querySelector(".liquid-icon"));
    document.getElementById('btn-app-variant').before(createProject);
  }
  for (const type of ["pointerdown", "wheel"]) document.getElementById("mindmap-viewport").addEventListener(type, () => {
    researchChatNavigation.followActive = true;
  }, {passive: true});
  const manage = document.createElement("button"); manage.type = "button";
  manage.className = "conversation-icon-button research-manage";
  manage.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>'; manage.title = "Управление деревьями"; manage.setAttribute("aria-label", "Управление деревьями");
  manage.setAttribute("aria-pressed", "false");
  manage.onclick = () => document.getElementById("btn-app-variant").click();
  layout.querySelector(".conversation-rail").insertBefore(manage, document.getElementById("btn-app-variant"));
  if (researchChatNavigation.quick) {
    document.getElementById("btn-app-variant").innerHTML = '<span class="liquid-icon liquid-icon--Settings" aria-hidden="true"></span>';
  }
  const chatHeader = panel.querySelector(".agent-chat-header");
  const back = document.getElementById("btn-chat-collapse"); back.setAttribute("aria-label", "Вернуться к чатам"); back.title = "Вернуться к чатам";
  chatHeader.prepend(back);
  const newChat = document.createElement("button"); newChat.type = "button"; newChat.className = "conversation-icon-button research-chat-new";
  newChat.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4Z"/></svg>'; newChat.title = "Новый чат"; newChat.setAttribute("aria-label", "Новый чат");
  newChat.onclick = () => void researchChatNavigation.create();
  chatHeader.append(newChat);
  panel.querySelector(".conversation-content").inert = !workspace.classList.contains("is-chat-open");
  const positionWorkspace = () => {
    const rect = document.getElementById("agent-chat-panel").getBoundingClientRect();
    document.body.style.setProperty("--workspace-chat-edge", `${rect.width ? rect.right : 0}px`);
    document.body.style.setProperty("--workspace-header-bottom", `${document.querySelector(".topbar").getBoundingClientRect().bottom}px`);
  };
  const path = document.getElementById("tree-context");
  new ResizeObserver(() => {
    workspace.style.setProperty("--tree-path-width", `${path.getBoundingClientRect().width}px`);
  }).observe(path);
  new MutationObserver(syncChatChevron).observe(workspace, {attributes: true, attributeFilter: ["class"]});
  syncChatChevron();
  new ResizeObserver(positionWorkspace).observe(document.getElementById("agent-chat-panel"));
  new ResizeObserver(positionWorkspace).observe(document.querySelector(".topbar"));
  window.addEventListener("resize", positionWorkspace);
  attachMainChatResize(document.getElementById("agent-chat-panel"), KoiApi);
  const clearTreeDrag = () => {
    sidebar.classList.remove("is-tree-dragging");
    sidebar.querySelectorAll('.is-dragging,.is-tree-drop-target').forEach(el => el.classList.remove('is-dragging','is-tree-drop-target'));
    if (mainConversations) mainConversations.dragging = false;
  };
  archive.title = "Перетащите дерево в архив";
  sidebar.addEventListener("dragstart", event => {
    const title = event.target.closest('.project-list__btn[data-archive-tree-id]');
    if (!title) return;
    event.stopImmediatePropagation();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-researcheros-tree', title.dataset.archiveTreeId);
    title.classList.add('is-dragging'); sidebar.classList.add('is-tree-dragging');
    mainConversations.dragging = true;
  }, true);
  sidebar.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes('application/x-researcheros-tree')) return;
    if (!event.target.closest('#projects-archive-bar [data-archive-nav="open"]')) return;
    event.preventDefault(); event.stopImmediatePropagation(); event.dataTransfer.dropEffect = 'move';
    archive.classList.add('is-tree-drop-target');
  }, true);
  archive.addEventListener('dragleave', event => {
    if (!archive.contains(event.relatedTarget)) archive.classList.remove('is-tree-drop-target');
  });
  sidebar.addEventListener('dragend', () => { if (sidebar.classList.contains('is-tree-dragging')) clearTreeDrag(); }, true);
  sidebar.addEventListener('drop', event => {
    const id = event.dataTransfer.getData('application/x-researcheros-tree');
    if (!id || !event.target.closest('#projects-archive-bar [data-archive-nav="open"]')) return;
    event.preventDefault(); event.stopImmediatePropagation(); clearTreeDrag();
    void setTreeArchived(id, true);
  }, true);

  sidebar.addEventListener("click", event => {
    const toggle = event.target.closest("[data-tree-branches]");
    if (!toggle) return;
    const branches = toggle.closest(".project-list__item").querySelector(":scope > .project-list--branches");
    branches.hidden = !branches.hidden;
    toggle.setAttribute("aria-expanded", String(!branches.hidden));
  });
}

function activeChatCanvas() {
  const scope = mainConversations?.row || mainConversations?.contextScope;
  const canvas = document.querySelector(".project-canvas[open]");
  return scope?.kind === "canvas" && canvas?.dataset.projectId === scope.project_id ? canvas : null;
}

window.addEventListener("project-canvas-context", () => void syncWorkspaceChatContext());

async function syncWorkspaceChatContext() {
  if (isHubMode() || !usesChatNavigation() || !mainConversations) return;
  const visible = id => !document.getElementById(id).classList.contains("hidden");
  let scope = null, title = "";
  const experiments = document.querySelector("#experiments-workspace:not([hidden])");
  const frame = document.getElementById("literature-workspace");
  const paper = visible("paper-modal") && activePaperEntry();
  const canvas = document.querySelector(".project-canvas[open]");
  if (canvas) {
    scope = {project_id: canvas.dataset.projectId, kind: "canvas"};
    title = "Холст";
  } else if (experiments?.dataset.project) {
    scope = {project_id: experiments.dataset.project, kind: "experiments"};
    title = "Эксперименты";
  } else if (frame && !frame.hidden && frame.dataset.projectId) {
    scope = {project_id: frame.dataset.projectId, kind: "literature_chat"};
    if (frame.dataset.reviewId) scope.review_id = frame.dataset.reviewId;
    title = scope.review_id ? "Обзор литературы" : "Литература";
  } else if (visible("paper-modal") && paperScopeProjectIds().length) {
    scope = {project_id: paper?.project_id || paperScopeProjectIds()[0], kind: "paper", paper_slug: paper?.slug};
    title = paper ? [paperTabLabel(paper), paperTabContext(paper)].filter(Boolean).join(" · ") : "Статья";
  } else if (visible("knowledge-modal") && knowledgeState.projectId) {
    scope = {project_id: knowledgeState.projectId, kind: "knowledge"};
    if (activeKnowledgeEditor && knowledgeState.docPath) scope.document_path = knowledgeState.docPath;
    title = scope.document_path?.split("/").at(-1) || "Знания проекта";
  } else if (visible("card-report-modal") && state.reportCardId) {
    scope = {project_id: reportWriteProjectId(), board_id: state.reportBoardId, card_id: state.reportCardId, kind: "report"};
    title = document.getElementById("card-report-card-title").textContent;
  } else if (visible("kanban-modal")) {
    const node = state.project?.nodes.find(node => node.id === state.kanbanNodeId);
    const board = node && getBoardForNode(state.project, node);
    if (board) { scope = {project_id: boardWriteProjectId(board), board_id: board.id}; title = node.title; }
  }
  document.body.classList.toggle("has-paper-chat", Boolean(paper));
  document.body.classList.toggle("has-work-context", Boolean(scope?.board_id));
  mainConversations.contextTitle = title;
  if (scope) mainConversations.collapsedProjects.delete(scope.project_id);
  const changed = mainConversations.setContext(scope);
  if (changed) foldedChat = null;
  syncWorkspaceSidebarToggle();
  if (changed) { renderUnifiedNavigation(); agentChatItems = []; renderAgentChatLog(); await refreshAgentChat(); }
  else renderUnifiedNavigation();
}

function renderUnifiedNavigation(controller = mainConversations) {
  if (!researchChatNavigation) return;
  const sidebar = controller?.sidebar;
  if (researchChatNavigation && controller) researchChatNavigation.render(controller);
  if (!sidebar || controller.dragging) return;
  const managing = sidebar.closest(".workspace").classList.contains("is-managing-trees");
  const actions = sidebar.querySelector(".research-tree-actions");
  const host = managing ? sidebar.querySelector(".research-tree-management") : researchChatNavigation.host;
  if (actions.parentElement !== host) host.append(actions);
  sidebar.closest(".conversation-layout").querySelector(".research-manage").setAttribute("aria-pressed", String(managing));
  const active = sidebar.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = active?.dataset.focusKey;
  const scroll = sidebar.scrollTop;
  const composites = (state.lab?.grouped?.groups || []).flatMap(group => group.composites || []);
  const list = document.getElementById("project-list");
  for (const title of list.querySelectorAll(".project-list__btn")) {
    const row = title.closest(".project-list__row");
    const item = row.parentElement;
    item.classList.add("conversation-group");
    const composite = composites.find(c => c.id === title.dataset.compositeId);
    const pid = title.dataset.projectId || title.dataset.branchId || (composite?.member_ids?.length === 1 ? composite.member_ids[0] : null);
    const key = title.dataset.compositeId ? "composite:" + title.dataset.compositeId : pid;
    if (!title.querySelector(".unified-tree-title")) {
      const text = document.createElement("span"); text.className = "unified-tree-title";
      text.textContent = title.textContent.trim().replace(/^[⎇↳]\s*/, "");
      title.replaceChildren(text);
      title.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="5" rx="1.5"/><rect x="2" y="17" width="6" height="5" rx="1.5"/><rect x="16" y="17" width="6" height="5" rx="1.5"/><path d="M12 7v5M5 17v-5h14v5"/></svg>');
    }
    title.title = title.textContent.trim();
    // Tree visibility is controlled through the archive, not a second eye toggle.
    row.querySelectorAll('.project-list__eye,.project-list__archive').forEach(button => button.remove());
    if (!title.dataset.branchId && !row.querySelector('[data-tree-menu]')) {
      title.draggable = true; title.dataset.archiveTreeId = key;
      const trigger = document.createElement('button'); trigger.type = 'button';
      trigger.className = 'unified-tree-menu'; trigger.dataset.treeMenu = key;
      trigger.setAttribute('aria-label','Действия с деревом'); trigger.title = 'Действия с деревом';
      trigger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>';
      const menu = document.createElement('div'); menu.className = 'tree-actions-popover';
      menu.id = 'tree-actions-' + crypto.randomUUID(); menu.setAttribute('popover','auto');
      menu.setAttribute('aria-label','Действия с деревом');
      trigger.setAttribute('popovertarget',menu.id);
      const action = document.createElement('button'); action.type = 'button';
      action.className = 'tree-archive-action'; action.autofocus = true;
      action.dataset.archiveTreeId = key;
      action.textContent = projectsArchiveOpen ? 'Вернуть из архива' : 'В архив';
      action.onclick = async () => {
        const archive = !projectsArchiveOpen;
        menu.hidePopover(); await setTreeArchived(key, archive);
        document.querySelector('#projects-archive-bar button')?.focus();
      };
      menu.append(action);
      menu.addEventListener('beforetoggle', event => {
        if (event.newState !== 'open') return;
        const rect = trigger.getBoundingClientRect();
        menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 208, rect.right - 200))}px`;
        menu.style.top = `${Math.max(8, Math.min(window.innerHeight - 72, rect.bottom + 4))}px`;
      });
      row.append(trigger, menu);
    }

    const branches = item.querySelector(":scope > .project-list--branches");
    if (branches && !row.querySelector("[data-tree-branches]")) {
      const toggle = document.createElement("button"); toggle.type = "button";
      toggle.className = "unified-project-toggle"; toggle.dataset.treeBranches = key;
      toggle.setAttribute("aria-label", "Ветки дерева");
      toggle.setAttribute("aria-expanded", "false");
      toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
      branches.hidden = true; row.append(toggle);
    }
  }
  sidebar.scrollTop = scroll;
  if (focusKey && !active?.isConnected) [...sidebar.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === focusKey)?.focus({preventScroll: true});
}

function initConversationLists() {
  initUnifiedNavigation();
  const projectName = id => state.lab?.projectsById?.[id]?.title || id;
  mainConversations = new ChatConversations({ api: KoiApi, main: true,
    titleForScope: isHubMode() ? null : scope => scope?.kind === "experiments" ? "Эксперименты" : researchChatNavigation?.groups().flatMap(g => g.trees).find(t => scope?.project_id && t.projectIds.includes(scope.project_id))?.title || researchChatNavigation?.groups().find(g => g.id === scope?.program_id)?.title || (scope?.project_id ? projectName(scope.project_id) : "Общий чат"),
    renderNavigation: isHubMode() || !usesChatNavigation() ? null : renderUnifiedNavigation,
    sidebar: document.getElementById("agent-chat-conversations"),
    controls: document.getElementById("agent-chat-controls"),
    input: document.getElementById("agent-chat-input"),
    scope: () => ({ project_id: primaryMemberProjectId() }),
    changed: async (options = {}) => {
      if (options.open !== false) {
        if (mainConversations.contextScope && innerWidth <= 900) document.getElementById("workspace").classList.add("is-chat-list-hidden");
        if (!document.getElementById("workspace").classList.contains("is-chat-open")) toggleAgentChatPanel(true);
      }
      agentChatItems = []; renderAgentChatLog(); await refreshAgentChat();
    }, projectName });
  cardConversations = new ChatConversations({ api: KoiApi,
    sidebar: document.getElementById("report-interview-conversations"),
    controls: document.getElementById("report-interview-controls"),
    input: document.getElementById("report-interview-input"),
    scope: () => ({ project_id: reportWriteProjectId(), board_id: state.reportBoardId, card_id: state.reportCardId, kind: "report" }),
    changed: async () => { reportInterviewItems = []; reportInterviewSignature = ""; renderReportInterview(); await refreshReportInterview(); }, projectName });
  restoreVariantDrafts({ main: mainConversations, card: cardConversations });
  void refreshAgentChat();
}

function initAgentChat() {
  initConversationLists();
  if (!usesChatNavigation()) attachMainChatResize(document.getElementById("agent-chat-panel"), KoiApi);
  for (const id of ["agent-chat-log", "report-interview-log"]) {
    document.getElementById(id).addEventListener("click", event => {
      const link = event.target.closest("[data-chat-card-link]");
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      void openChatCard(new URL(link.href).searchParams);
    });
  }
  document.getElementById("agent-chat-log").addEventListener("click", event => void chooseAgentChatContext(event));
  attachSkillMenu(document.getElementById("agent-chat-input"), { getProjectId: agentChatProjectId, getCardId: () => (mainConversations.row || mainConversations.contextScope)?.card_id, getMethodId: () => (mainConversations.row || mainConversations.contextScope)?.board_id });
  const chatFiles = document.getElementById("agent-chat-files");
  document.getElementById("btn-agent-chat-attach").addEventListener("click", () => {
    if (mainConversations.row?.kind === "git_sync") {
      setAgentChatFormStatus("Вложения доступны в обычном чате.", "error");
      return;
    }
    chatFiles.click();
  });
  function addChatFiles(incoming) {
    if (!incoming.length) return;
    if (mainConversations.row?.kind === "git_sync") {
      setAgentChatFormStatus("Вложения доступны в обычном чате.", "error");
      return;
    }
    const files = [...mainConversations.attachments, ...incoming];
    if (files.flatMap(file => file.canvasFiles || [file]).length > 5 || files.reduce((bytes, file) => bytes + file.size, 0) > 10 * 1024 * 1024) {
      setAgentChatFormStatus("Можно прикрепить до 5 файлов общим размером до 10 МБ.", "error");
      return;
    }
    mainConversations.setAttachments(files);
    setAgentChatFormStatus("");
  }
  document.addEventListener("canvas-files", async event => {
    if (event.target !== activeChatCanvas()) return;
    if (!mainConversations.row) await mainConversations.newChat(mainConversations.contextScope);
    if (!mainConversations.row || event.target !== activeChatCanvas()) return;
    toggleAgentChatPanel(true);
    showAgentChatTab("chat");
    const [png, json] = event.detail;
    addChatFiles([{name: png.name.slice(0, -4), size: png.size + json.size, canvasFiles: [png, json]}]);
    mainConversations.input.focus();
  });
  chatFiles.addEventListener("change", () => {
    addChatFiles(chatFiles.files);
    chatFiles.value = "";
  });
  const composer = chatFiles.closest(".agent-chat-composer");
  composer.addEventListener("paste", event => {
    if (!event.clipboardData?.files.length) return;
    event.preventDefault();
    addChatFiles(event.clipboardData.files);
  });
  composer.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  composer.addEventListener("drop", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    addChatFiles(event.dataTransfer.files);
  });
  attachSkillMenu(document.getElementById("report-interview-input"), { getProjectId: reportWriteProjectId });
  initCliPickers();
  void refreshCliAgents();
  document.getElementById("btn-chat-collapse")?.addEventListener("click", () => {
    document.getElementById("workspace").classList.remove("is-chat-list-hidden");
    mainConversations.closeNotification();
    toggleAgentChatPanel(false);
    void refreshAgentChat();
    if (knowledgeChatContext) {
      const trigger = knowledgeChatContext.trigger;
      (trigger?.isConnected ? trigger : document.querySelector("#knowledge-modal .modal-close"))?.focus();
      return;
    }
    const selected = document.querySelector('#agent-chat-conversations [aria-pressed="true"]');
    (selected?.offsetParent ? selected : document.querySelector('.research-program[aria-pressed="true"]') || document.getElementById('btn-agent-chat'))?.focus();
  });
  document.getElementById("btn-agent-chat")?.addEventListener("click", () => {
    if (usesChatNavigation()) toggleWorkspaceSidebar();
    else toggleAgentChatPanel();
  });
  document.getElementById("agent-chat-form")?.addEventListener("submit", (e) => {
    void submitAgentQuestion(e);
  });
  document.getElementById("agent-chat-input")?.addEventListener("input", () => {
    setAgentChatFormStatus("");
    resizeAgentChatInput();
  });
  document.getElementById("agent-chat-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  });
  document.getElementById("agent-chat-tab-activity")?.addEventListener("click", () => showAgentChatTab(document.getElementById("agent-chat-activity").classList.contains("hidden") ? "activity" : "chat"));
}


const BRAND_TAGLINES = [
  "Discovery through collaboration across minds",
  "Every experiment should make the next one smarter",
  "Creating a memory that grows with every question",
  "Organizing ideas for discovery",
  "Making research cumulative, not repetitive.",
];

const TAGLINE_ROTATE_MS = 60_000;
const TAGLINE_FADE_MS = 450;

function initTaglineRotation() {
  const el = document.getElementById("brand-tagline");
  if (!el) return;

  let index = Math.floor(Math.random() * BRAND_TAGLINES.length);
  el.textContent = BRAND_TAGLINES[index];

  setInterval(() => {
    el.classList.add("is-fading");
    setTimeout(() => {
      index = (index + 1) % BRAND_TAGLINES.length;
      el.textContent = BRAND_TAGLINES[index];
      el.classList.remove("is-fading");
    }, TAGLINE_FADE_MS);
  }, TAGLINE_ROTATE_MS);
}

/* ------------------------- База знаний проекта ------------------------- */

const knowledgeState = { tab: "index", docPath: null, projectId: null, request: 0 };

/** Относительная ссылка из markdown → путь от корня проекта (с обработкой «..»). */
function resolveKbPath(fromDoc, href) {
  const clean = href.split(/[?#]/)[0];
  const parts = fromDoc ? fromDoc.split("/").slice(0, -1) : [];
  for (const seg of clean.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

function updateKnowledgeChrome() {
  const isLog = knowledgeState.tab === "log";
  const crumb = document.getElementById("knowledge-breadcrumb");
  if (crumb) {
    crumb.hidden = isLog || !knowledgeState.docPath;
    const cur = document.getElementById("knowledge-current-path");
    if (cur) cur.textContent = knowledgeState.docPath || "";
  }
  const title = document.getElementById("knowledge-modal-title");
  if (title && state.project) title.textContent = state.lab?.projectsById?.[knowledgeState.projectId]?.title || state.project.title;
}

/** Перехват ссылок в контейнере: внутренние .md открываем в этой же модалке. */
function hookKnowledgeLinks(container) {
  container.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href") || "";
    if (/^(https?:)?\/\//i.test(href) || href.startsWith("#") || href.startsWith("mailto:")) {
      a.setAttribute("target", "_blank");
      return;
    }
    const resolved = a.dataset.knowledgePath || resolveKbPath(knowledgeState.docPath, href);
    if (!resolved.endsWith(".md") && !a.dataset.knowledgePath) {
      a.removeAttribute("href");
      return;
    }
    if (!isHubMode()) {
      a.href = knowledgeDocumentUrl(knowledgeState.projectId, resolved);
    }
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (!isHubMode() || resolved.endsWith(".html")) {
        openKnowledgeDocumentPage(knowledgeState.projectId, resolved);
        return;
      }
      knowledgeState.tab = "index";
      knowledgeState.docPath = resolved;
      void loadKnowledgeTab();
    });
  });
}

function renderKnowledgeMarkdown(md) {
  const body = document.getElementById("knowledge-body");
  if (!body) return;
  // Медиа в отчётах ссылаются на assets/… относительно папки документа —
  // переписываем в URL ассет-эндпоинта, иначе графики и видео не грузятся.
  const docPath = knowledgeState.docPath;
  const assetUrlFn =
    docPath && state.project
      ? (markdownPath) =>
          KoiApi.knowledgeAssetUrl(
            knowledgeState.projectId,
            resolveKbPath(docPath, markdownPath)
          )
      : undefined;
  body.innerHTML = renderMarkdown(md, { collapsibleSections: false, assetUrlFn });
  hookKnowledgeLinks(body);
  body.scrollTop = 0;
}

let activeKnowledgeEditor = null;

function knowledgeDocumentUrl(projectId, path) {
  const url = new URL(location.href);
  url.searchParams.set("project", projectId);
  url.searchParams.set("knowledge", "1");
  url.searchParams.delete("card");
  url.searchParams.delete("discuss");
  if (path) url.searchParams.set("path", path);
  else url.searchParams.delete("path");
  return url;
}

function syncKnowledgeDocumentChats() {
  if (!usesChatNavigation() || isHubMode() || document.getElementById("knowledge-modal").classList.contains("hidden")) return;
  knowledgeChatContext = {projectId: knowledgeState.projectId, path: knowledgeState.docPath, question: "", trigger: document.activeElement};
  document.body.classList.add("has-knowledge-chat");
  void syncWorkspaceChatContext();

}

function detachKnowledgeEditor() {
  activeKnowledgeEditor?.dispose();
  activeKnowledgeEditor = null;
  const page = document.getElementById("knowledge-document-page");
  page.hidden = true;
  page.parentElement.querySelector(":scope > .modal-panel").inert = false;
}

async function openKnowledgeDocumentPage(projectId, path, push = true) {
  const fromDocument = Boolean(activeKnowledgeEditor);
  if (activeKnowledgeEditor && !await activeKnowledgeEditor.flush()) return;
  detachKnowledgeEditor();
  ++knowledgeState.request;
  knowledgeState.projectId = projectId;
  knowledgeState.docPath = path;
  showModal("knowledge-modal");
  const host = document.getElementById("knowledge-document-page");
  host.hidden = false;
  host.parentElement.querySelector(":scope > .modal-panel").inert = true;
  if (push) {
    if (!fromDocument) history.replaceState(history.state, "", knowledgeDocumentUrl(projectId, null));
    history.pushState(null, "", knowledgeDocumentUrl(projectId, path));
  }
  activeKnowledgeEditor = mountKnowledgeEditor(host, projectId, path, {
    documentUrl: next => knowledgeDocumentUrl(projectId, next),
    openDocument: next => openKnowledgeDocumentPage(projectId, next),
    renamed: next => {
      knowledgeState.docPath = next;
      syncKnowledgeDocumentChats();
      if (!document.getElementById("knowledge-modal").classList.contains("hidden")) {
        history.replaceState(history.state, "", knowledgeDocumentUrl(projectId, next));
      }
    },
    close: () => {
      const lastPath = knowledgeState.docPath;
      detachKnowledgeEditor();
      knowledgeState.docPath = null;
      syncKnowledgeDocumentChats();
      history.replaceState(history.state, "", knowledgeDocumentUrl(projectId, null));
      void loadKnowledgeTab().then(() => {
        document.querySelector(`#knowledge-body [data-knowledge-path="${CSS.escape(lastPath)}"]`)?.focus();
      });
    },
  });
  syncKnowledgeDocumentChats();
}

window.addEventListener("popstate", async () => {
  const params = new URLSearchParams(location.search);
  if (params.get("knowledge") === "1" && params.has("path")) {
    await openKnowledgeDocumentPage(params.get("project"), params.get("path"), false);
  } else if (activeKnowledgeEditor) {
    if (!await activeKnowledgeEditor.flush()) return;
    detachKnowledgeEditor();
    knowledgeState.docPath = null;
    if (params.get("knowledge") === "1") { syncKnowledgeDocumentChats(); void loadKnowledgeTab(); }
    else hideModal("knowledge-modal");
  }
});

let knowledgeChatRefreshPending = false;
let knowledgeChatRevision = "";

let knowledgeAgentSummary = "";
async function refreshKnowledgeAfterChat(data, live = false) {
  const {projectId, request} = knowledgeState;
  const modal = document.getElementById("knowledge-modal");
  const visible = () => modal && !modal.classList.contains("hidden") && !activeKnowledgeEditor &&
    !modal.querySelector("dialog[open]") && modal.querySelector(".knowledge-overview");
  if (!visible() || knowledgeChatRefreshPending) return;
  const revisions = (mainConversations.rows || [])
    .filter(row => row.project_id === projectId && row.latest_answer_at)
    .map(row => row.id + ":" + row.latest_answer_at);
  if (data.conversation?.project_id === projectId) {
    for (const item of data.items || []) {
      if (item.status === "answered" && item.question?.includes(knowledgeChatMarker))
        revisions.push(item.id + ":" + item.answered_at);
    }
  }
  if (!live && !revisions.length) return;
  const revision = projectId + "|" + revisions.sort().join("|");
  if (!live && revision === knowledgeChatRevision) return;
  knowledgeChatRefreshPending = true;
  try {
    const summary = await KoiApi.getKnowledgeSummary(projectId);
    if (request !== knowledgeState.request || !visible()) return;
    const snapshot = JSON.stringify(summary);
    if (!live || snapshot !== knowledgeAgentSummary) renderKnowledgeDashboard(summary);
    knowledgeAgentSummary = snapshot;
    knowledgeChatRevision = revision;
  } catch {
    // The normal conversation poll retries while this revision is pending.
  } finally {
    knowledgeChatRefreshPending = false;
  }
}

function renderKnowledgeDashboard(summary) {
  const body = document.getElementById("knowledge-body");
  if (!body) return;
  const projectId = summary.project_id;
  if (document.getElementById("knowledge-modal").classList.contains("hidden")) return;
  const ids = new Set(summary.findings?.map(row => row.id));
  const unread = unreadKnowledge(projectId).filter(d => ids.has(d.question_id));
  mountKnowledgeDashboard(body, summary, {
    newQuestions: new Set(unread.map(d => d.question_id)),
    upload: file => uploadKnowledgeDocument(projectId, file),
    createBlank: () => KoiApi.createBlankKnowledgeDocument(projectId),
    deleteDocument: isHubMode() ? null : name => KoiApi.deleteKnowledgeDocument(projectId, name),
    openDocument: path => openKnowledgeDocumentPage(projectId, path),
    discuss: options => openKnowledgeChat({ ...options, projectId }),
    hookLinks: hookKnowledgeLinks,
  });
  for (const d of unread) displayedDiscoveries.add(d.key);
}

async function loadKnowledgeTab() {
  const { projectId, docPath, tab } = knowledgeState;
  if (!projectId) return;
  const request = ++knowledgeState.request;
  updateKnowledgeChrome();
  const body = document.getElementById("knowledge-body");
  if (body) body.innerHTML = '<p class="md-empty">Загрузка…</p>';
  try {
    if (tab === "log" || docPath) {
      const md = tab === "log"
        ? await KoiApi.getKnowledgeLog(projectId)
        : await KoiApi.getKnowledgeFile(projectId, docPath);
      if (request === knowledgeState.request) renderKnowledgeMarkdown(md);
    } else {
      const summary = await KoiApi.getKnowledgeSummary(projectId);
      if (request === knowledgeState.request) renderKnowledgeDashboard(summary);
    }
  } catch (err) {
    if (body && request === knowledgeState.request) body.innerHTML = `<p class="md-empty">Не удалось загрузить базу знаний: ${escapeHtml(err.message)}</p>`;
  }
}

window.addEventListener("pageshow", event => {
  if (!activeKnowledgeEditor && event.persisted && knowledgeState.projectId && !document.getElementById("knowledge-modal").classList.contains("hidden")) void loadKnowledgeTab();
});

async function leaveCardWorkspace() {
  const report = document.getElementById("card-report-modal");
  if (!report.classList.contains("hidden")) {
    await closeReportModal();
    if (!report.classList.contains("hidden")) return false;
  }
  if (isKanbanModalOpen()) hideModal("kanban-modal");
  return true;
}

async function openKnowledgeModal() {
  if (!await leaveCardWorkspace()) return;
  if (activeKnowledgeEditor && !await activeKnowledgeEditor.flush()) {
    showModal("knowledge-modal");
    return;
  }
  detachKnowledgeEditor();
  const projectId = isCompositeView() ? primaryMemberProjectId() : state.project?.id;
  if (knowledgeState.projectId !== projectId) finishKnowledgeVisit();
  knowledgeState.projectId = projectId;
  document.getElementById("rq-discovery-stack")?.replaceChildren();
  if (!knowledgeState.projectId) return;
  knowledgeState.tab = "index";
  knowledgeState.docPath = null;
  showModal("knowledge-modal");
  syncKnowledgeDocumentChats();
  await loadKnowledgeTab();
}

const PAPER_TOAST_MS = 3200;

const PAPER_COMMENT_ICONS = {
  copy: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>`,
  send: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z"/></svg>`,
  resolve: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>`,
  reopen: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 6v3l4-4-4-4v3c-4.42 0-8 3.58-8 8 0 1.57.46 3.03 1.24 4.26L6.7 14.8A5.87 5.87 0 0 1 6 12c0-3.31 2.69-6 6-6zm6.76 1.74L17.3 9.2c.44.84.7 1.79.7 2.8 0 3.31-2.69 6-6 6v-3l-4 4 4 4v-3c4.42 0 8-3.58 8-8 0-1.57-.46-3.03-1.24-4.26z"/></svg>`,
  delete: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>`,
  alert: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>`,
  save: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z"/></svg>`,
  cancel: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`,
  agent: `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 2.5 13.8 8 19.5 9.2 13.8 10.5 12 16 10.2 10.5 4.5 9.2 10.2 8z"/></svg>`,
};

function showPaperToast(message, { variant = "success" } = {}) {
  const stack =
    document.getElementById("paper-toast-stack") ||
    paperEls().modal?.querySelector(".paper-toast-stack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = `paper-toast paper-toast--${variant}`;
  el.setAttribute("role", "status");
  el.innerHTML = `
    <span class="paper-toast__icon">${variant === "error" ? PAPER_COMMENT_ICONS.alert : PAPER_COMMENT_ICONS.check}</span>
    <span class="paper-toast__text">${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  requestAnimationFrame(() => el.classList.add("is-visible"));
  setTimeout(() => {
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), 220);
  }, PAPER_TOAST_MS);
}

function paperCommentBtn(label, icon, attrs, extraClass = "", { iconOnly = false } = {}) {
  const safeLabel = escapeHtml(label);
  const a11y = `aria-label="${safeLabel}" title="${safeLabel}"`;
  if (iconOnly) {
    return `<button type="button" class="paper-comment-btn paper-comment-btn--icon ${extraClass}" ${a11y} ${attrs}>
      <span class="paper-comment-btn__icon">${icon}</span>
    </button>`;
  }
  return `<button type="button" class="paper-comment-btn ${extraClass}" ${a11y} ${attrs}>
    <span class="paper-comment-btn__icon">${icon}</span>
    <span class="paper-comment-btn__label">${safeLabel}</span>
  </button>`;
}

function paperCommentStatusHtml(comment, stale = false) {
  if (comment.resolved) {
    return `<span class="paper-comment-card__status is-resolved">Resolved</span>`;
  }
  if (stale) {
    return `<span class="paper-comment-card__status is-stale">Устарел</span>`;
  }
  return `<span class="paper-comment-card__status is-open">Review</span>`;
}

function paperCommentQuoteHtml(snippet) {
  if (!snippet) return "";
  return `<blockquote class="paper-comment-card__quote">${snippet}</blockquote>`;
}

function markPaperCopyButton(btn, copied = true) {
  if (!btn) return;
  const iconEl = btn.querySelector(".paper-comment-btn__icon");
  if (!btn.dataset.originalLabel) {
    btn.dataset.originalLabel = btn.getAttribute("aria-label") || "Копировать";
  }
  if (iconEl && !btn.dataset.originalIcon) {
    btn.dataset.originalIcon = iconEl.innerHTML;
  }
  btn.classList.toggle("is-copied", copied);
  const label = copied ? "Скопировано" : btn.dataset.originalLabel;
  btn.setAttribute("aria-label", label);
  btn.setAttribute("title", label);
  if (iconEl) {
    iconEl.innerHTML = copied
      ? PAPER_COMMENT_ICONS.check.replace('width="16"', 'width="14"').replace('height="16"', 'height="14"')
      : btn.dataset.originalIcon;
  }
  const textLabel = btn.querySelector(".paper-comment-btn__label");
  if (textLabel) textLabel.textContent = label;
  if (copied) {
    clearTimeout(btn._copyResetTimer);
    btn._copyResetTimer = setTimeout(() => markPaperCopyButton(btn, false), 2000);
  }
}

/* --------------------- Статья по проекту (NeurIPS PDF) --------------------- */

const paperPreview = createPaperPreview();
const paperFiles = createPaperFiles(KoiApi, async () => {
  if (await loadProjectPapers() === false || !isPaperModalOpen()) return;
  renderPaperTabs();
  await refreshPaperStatus();
});

const paperState = {
  listRequest: 0,
  pollTimer: null,
  texPollTimer: null,
  versionsPollTimer: null,
  lastRemoteTexMtime: null,
  lastRemotePdfMtime: null,
  pendingRemoteTexMtime: null,
  lastTexKey: null,
  activeKey: null,
  papers: [],
  texText: "",
  texLines: [],
  comments: [],
  commentAgents: {},
  commentAgentTimers: {},
  selectedLineStart: null,
  selectedLineEnd: null,
  selectedCharStart: null,
  selectedCharEnd: null,
  selectedText: "",
  activeCommentId: null,
  composeOpen: false,
  pendingDeepLink: null,
  workspaceRequest: 0,
  texDirty: false,
  texSaving: false,
  texCompiling: false,
  texSavedAt: 0,
  collabKey: null,
  collabApplying: false,
  collabPeers: [],
  collabNetwork: null,
  collabProposal: null,
  viewedSha: null,
  liveTexBeforeView: "",
  texDirtyBeforeView: false,
  paperVersions: [],
  paperVersionsDirty: false,
  paperVersionsBehind: 0,
  paperSyncing: false,
  collabProposalResolving: false,
  gutterLineCount: 0,
};
const PAPER_INBOX_CONFIGURED_KEY = "koi_paper_inbox_configured";
const PAPER_TEX_POLL_MS = 3000;
const PAPER_TEX_SAVE_GRACE_MS = 15000;
const paperCollab = createPaperCollabClient({
  getLocalText: () => paperEls().texInput?.value || paperState.texText || "",
  // Git dirtiness is represented by document_hash/base_document_hash.
  // It must not turn a committed versions-rail state into a live edit.
  getLocalDirty: () => Boolean(paperState.texDirty),
  onState: ({ text, applyToEditor = true }) => {
    applyRemoteCollabText(text, { applyToEditor });
  },
  onPresence: () => {
    updatePaperCollabUi();
  },
  getComments: () => paperState.comments,
  onComments: (payload) => {
    void applyRemotePaperComments(payload);
  },
  onConflict: (conflict) => {
    const reason = conflict?.reason || "конфликт с правкой на диске";
    showPaperToast(`Collaboration: ${reason}`, { variant: "error" });
    const status = paperEls().texCollab;
    if (status) {
      status.textContent = "конфликт — оставьте текущий текст или перезагрузите";
      status.dataset.collabConflict = "true";
      status.classList.add("is-conflict");
      status.classList.remove("hidden");
    }
  },
  onProposal: (proposal, resolution = "") => {
    paperState.collabProposal = proposal || null;
    paperState.collabProposalResolving = false;
    if (proposal) setPaperCommentsOpen(true);
    renderPaperCollabProposal();
    updatePaperSaveUi();
    if (!proposal && resolution === "accepted") {
      showPaperToast("Предложение принято");
    } else if (!proposal && resolution === "rejected") {
      showPaperToast("Предложение отклонено");
    }
  },
  onStatus: (status) => {
    paperState.collabPeers = status?.peers || [];
    paperState.collabNetwork = status?.network || null;
    updatePaperCollabUi();
  },
  onMaterialized: (event) => {
    paperState.paperVersionsDirty = true;
    if (event?.tex_mtime != null) paperState.lastRemoteTexMtime = event.tex_mtime;
    updatePaperSaveUi();
    const entry = activePaperEntry();
    if (entry) void loadPaperVersions(entry.project_id, entry.slug);
  },
});

function paperCollabRoomLabel(network) {
  const room = String(network?.roomId || "").trim();
  return room ? ` · ${room}` : "";
}

function paperCollabTransportLabel(network) {
  const found = Number(network?.signalingPeerCount);
  const ice = String(network?.iceState || "").trim();
  const parts = [];
  if (Number.isFinite(found) && found > 0) parts.push(`пиры ${found}`);
  if (ice && ice !== "idle") parts.push(`ice ${ice}`);
  return parts.length ? ` · ${parts.join(" · ")}` : "";
}

function paperCollabDebugTitle(network, peerId = "") {
  const parts = [];
  if (network?.roomId) parts.push(`room ${network.roomId}`);
  if (network?.gitCommit) parts.push(`git ${String(network.gitCommit).slice(0, 8)}`);
  if (peerId) parts.push(`peer ${peerId}`);
  if (network?.signaling != null) parts.push(`signaling ${network.signaling ? "on" : "off"}`);
  if (network?.signalingPeerCount != null) parts.push(`found ${network.signalingPeerCount}`);
  if (network?.iceState) parts.push(`ice ${network.iceState}`);
  if (network?.connectionState) parts.push(`pc ${network.connectionState}`);
  if (network?.remotePeerCount != null) parts.push(`p2p ${network.remotePeerCount}`);
  return parts.join(" · ");
}

function updatePaperCollabUi() {
  const el = paperEls().texCollab;
  if (!el) return;
  const network = paperState.collabNetwork;
  const roomLabel = paperCollabRoomLabel(network);
  const relayCount = Number(network?.relayPeerCount) || 0;
  const found = Number(network?.signalingPeerCount) || 0;
  if (relayCount > 0) {
    el.dataset.stableRelay = "1";
    el.dataset.stableRelayAt = String(Date.now());
  }
  const holdRelay =
    el.dataset.stableRelay === "1" &&
    Date.now() - Number(el.dataset.stableRelayAt || 0) < 4000;
  if (!paperCollab.isActive() && relayCount === 0 && found === 0 && !holdRelay) {
    el.classList.add("hidden");
    el.classList.remove("is-conflict");
    delete el.dataset.collabConflict;
    delete el.dataset.stableRelay;
    el.removeAttribute("title");
    return;
  }
  el.classList.remove("hidden");
  if (el.dataset.collabConflict === "true") return;
  el.title = paperCollabDebugTitle(network, paperCollab.peerId);
  const count = Math.max(2, 1 + found, 1 + relayCount);
  let next = "live" + roomLabel;
  if (relayCount > 0 || holdRelay) next = `relay · ${count}${roomLabel}`;
  else if (network?.enabled && (network?.signaling || found)) next = `P2P · ожидание${roomLabel}`;
  if (el.textContent === next) return;
  el.textContent = next;
  el.classList.remove("is-conflict");
}

function renderPaperCollabProposal() {
  const els = paperEls();
  const proposal = paperState.collabProposal;
  const summary = document.getElementById("paper-proposal-summary");
  summary?.classList.toggle("hidden", !proposal);
  const title = document.getElementById("paper-proposal-title");
  if (title) title.textContent = proposal?.conflict
    ? "Конфликт: этот фрагмент изменился во время работы агента. Скопируйте нужные правки и отклоните предложение."
    : proposal?.title || "Предлагаемые изменения";
  updatePaperEditorLock();
  if (els.proposalPreview) {
    els.proposalPreview.classList.toggle("hidden", !proposal);
    els.proposalPreview.innerHTML = proposal
      ? (proposal.segments || [])
          .map((segment) => {
            const kind = ["insert", "delete"].includes(segment.kind)
              ? ` paper-proposal-preview__${segment.kind}`
              : "";
            return `<span class="${kind.trim()}">${escapeHtml(segment.text || "")}</span>`;
          })
          .join("")
      : "";
  }
  if (els.texInput) els.texInput.readOnly = Boolean(proposal) || Boolean(paperState.viewedSha) || agentEditingPaper();
  void renderPaperCommentMargin();
  requestAnimationFrame(syncPaperLayoutMetrics);
}

async function resolvePaperProposalAll(accept) {
  const entry = activePaperEntry();
  const proposal = paperState.collabProposal;
  if (!entry || !proposal || agentEditingPaper() || paperState.collabProposalResolving) return;
  paperState.collabProposalResolving = true;
  renderPaperCollabProposal();
  try {
    const resolve = accept ? KoiApi.acceptPaperCollabProposal : KoiApi.rejectPaperCollabProposal;
    await resolve(entry.project_id, entry.slug, proposal.id);
    paperState.collabProposal = null;
  } catch (err) {
    showPaperToast(err.message || "Предложение изменилось", { variant: "error" });
  } finally {
    paperState.collabProposalResolving = false;
    renderPaperCollabProposal();
    updatePaperSaveUi();
  }
}

document.getElementById("paper-proposal-accept-all")?.addEventListener("click", () => void resolvePaperProposalAll(true));
document.getElementById("paper-proposal-reject-all")?.addEventListener("click", () => void resolvePaperProposalAll(false));

async function resolvePaperCollabProposalHunk(hunkId, resolution) {
  const proposal = paperState.collabProposal;
  const paper = activePaperEntry();
  if (!proposal || !paper || agentEditingPaper() || paperState.collabProposalResolving || paperCommentAgentBusy()) return;
  paperState.collabProposalResolving = `${proposal.id}:${hunkId}`;
  renderPaperCollabProposal();
  try {
    if (resolution === "accepted") {
      const result = await KoiApi.acceptPaperCollabProposalHunk(
        paper.project_id,
        paper.slug,
        proposal.id,
        hunkId
      );
      paperState.collabProposal = result.proposal || null;
    } else {
      const result = await KoiApi.rejectPaperCollabProposalHunk(
        paper.project_id,
        paper.slug,
        proposal.id,
        hunkId
      );
      paperState.collabProposal = result.proposal || null;
    }
    paperState.collabProposalResolving = false;
    renderPaperCollabProposal();
  } catch {
    paperState.collabProposalResolving = false;
    renderPaperCollabProposal();
    showPaperToast("Предложение уже изменилось — проверьте новую версию", {
      variant: "error",
    });
  }
}

function applyRemoteCollabText(next, { applyToEditor = true } = {}) {
  if (paperState.viewedSha) {
    paperState.viewedSha = null;
    paperState.liveTexBeforeView = "";
    paperState.texDirtyBeforeView = false;
    updatePaperEditorLock();
    renderPaperVersions();
  }
  const ta = paperEls().texInput;
  const prev = ta?.value ?? paperState.texText ?? "";
  if (!next && prev) return;
  if (prev === next || !applyToEditor) {
    paperState.texText = prev === next ? next : paperState.texText;
    if (prev === next) paperState.texLines = next.split("\n");
    return;
  }
  const start = ta?.selectionStart ?? 0;
  const end = ta?.selectionEnd ?? 0;
  paperState.collabApplying = true;
  setTexEditorContent(next, { markClean: !paperState.texDirty });
  requestAnimationFrame(syncPaperLayoutMetrics);
  if (ta) {
    const mappedStart = paperCollab.mapOffset(prev, next, start);
    const mappedEnd = paperCollab.mapOffset(prev, next, end);
    try {
      ta.setSelectionRange(mappedStart, mappedEnd);
    } catch {
      /* ignore invalid range */
    }
  }
  paperState.collabApplying = false;
}

async function ensurePaperCollab(projectId, slug) {
  const key = `${projectId}:${slug}`;
  if (paperState.collabKey === key && paperCollab.isActive()) return;
  paperState.collabKey = key;
  try {
    await paperCollab.connect(projectId, slug);
    updatePaperCollabUi();
  } catch {
    paperState.collabKey = null;
    updatePaperCollabUi();
  }
}

async function stopPaperCollab() {
  paperState.collabKey = null;
  paperState.collabPeers = [];
  await paperCollab.disconnect();
  updatePaperCollabUi();
}
let paperInboxBootstrapCopied = false;
let lastPaperInboxMessage = "";

function isPaperInboxConfigured() {
  return Boolean(appSettings.paper_inbox_configured);
}

function isPaperInboxOperational() {
  return isPaperInboxConfigured() && Boolean(appSettings.paper_inbox_watcher_running);
}

function paperInboxBootstrapText() {
  return (
    lastPaperInboxMessage ||
    appSettings.paper_inbox_bootstrap_prompt ||
    ""
  );
}

function updatePaperInboxNotice() {
  const box = document.getElementById("paper-inbox-message");
  const markBtn = document.getElementById("paper-inbox-mark-configured");
  const watcherEl = document.getElementById("paper-inbox-watcher-status");
  if (!box) return;

  const show = isInboxAgentMode() && !isPaperInboxConfigured();
  box.classList.toggle("hidden", !show);

  if (markBtn) {
    markBtn.disabled = !paperInboxBootstrapCopied;
    markBtn.title = paperInboxBootstrapCopied
      ? "Отметить Paper Inbox как настроенный"
      : "Сначала скопируйте сообщение и вставьте в Cursor";
  }

  if (watcherEl) {
    if (!isInboxAgentMode()) {
      watcherEl.textContent = "";
    } else if (isPaperInboxConfigured() && !appSettings.paper_inbox_watcher_running) {
      watcherEl.textContent =
        "Watcher не запущен — выполните ./scripts/koi-serve.sh start";
    } else if (isPaperInboxOperational()) {
      watcherEl.textContent = "Paper Inbox готов — генерация подхватится автоматически.";
    } else {
      watcherEl.textContent = "";
    }
  }
}

async function copyPaperInboxBootstrap(statusEl) {
  const text = paperInboxBootstrapText();
  if (!text) {
    if (statusEl) statusEl.textContent = "Bootstrap ещё не загружен — обновите страницу.";
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    paperInboxBootstrapCopied = true;
    updatePaperInboxNotice();
    if (statusEl) {
      statusEl.textContent =
        "Скопировано — вставьте в чат «ResearcherOS Paper Inbox» в Cursor.";
      setTimeout(() => {
        if (statusEl.textContent.startsWith("Скопировано")) statusEl.textContent = "";
      }, 5000);
    }
    return true;
  } catch {
    if (statusEl) statusEl.textContent = "Не удалось скопировать.";
    return false;
  }
}

async function markPaperInboxConfigured() {
  try {
    await KoiApi.setInboxConfigured(true, "paper");
    appSettings.paper_inbox_configured = true;
    try {
      localStorage.setItem(PAPER_INBOX_CONFIGURED_KEY, "1");
    } catch {
      /* private mode */
    }
    updatePaperInboxNotice();
    return true;
  } catch {
    return false;
  }
}

function paperScopeProjectIds() {
  if (isCompositeView() && state.project?.members?.length) {
    return state.project.members.map((member) => member.project_id).filter(Boolean);
  }
  const pid = state.project?.id;
  if (pid && !isCompositeVirtualId(pid)) return [pid];
  return [];
}

function paperTabKey(paper) {
  return `${paper.project_id}:${paper.slug}`;
}

function activePaperEntry() {
  if (!paperState.papers.length) return null;
  return (
    paperState.papers.find((paper) => paperTabKey(paper) === paperState.activeKey) ||
    paperState.papers[0]
  );
}

function paperTabLabel(paper) {
  const title = paper.title || paper.slug;
  if (isCompositeView() && paper.project_id) {
    const member = state.project?.members?.find((m) => m.project_id === paper.project_id);
    const short =
      member?.title?.split(/[—\-·]/)[0]?.trim() ||
      member?.title ||
      paper.project_id;
    return `${short} · ${title}`;
  }
  return title;
}

function paperEls() {
  return {
    modal: document.getElementById("paper-modal"),
    title: document.getElementById("paper-modal-title"),
    tabs: document.getElementById("paper-tabs"),
    generate: document.getElementById("btn-paper-generate"),
    pdfLink: document.getElementById("paper-pdf-link"),
    status: document.getElementById("paper-status"),
    empty: document.getElementById("paper-empty"),
    split: document.getElementById("paper-split"),
    frame: document.getElementById("paper-frame"),
    pdfMissing: document.getElementById("paper-pdf-missing"),
    texScroll: document.getElementById("paper-tex-scroll"),
    texScrollInner: document.getElementById("paper-tex-scroll-inner"),
    texGutter: document.getElementById("paper-tex-gutter"),
    texInput: document.getElementById("paper-tex-input"),
    proposalPreview: document.getElementById("paper-proposal-preview"),
    texMirror: document.getElementById("paper-tex-mirror"),
    commentMargin: document.getElementById("paper-comment-margin"),
    texDirty: document.getElementById("paper-tex-dirty"),
    texCollab: document.getElementById("paper-collab-status"),
    texExternalChange: document.getElementById("paper-tex-external-change"),
    texSave: document.getElementById("btn-paper-tex-save"),
    texCompile: document.getElementById("btn-paper-tex-compile"),
    texSelection: document.getElementById("paper-tex-selection"),
    commentAdd: document.getElementById("btn-paper-comment-add"),
    commentsCount: document.getElementById("paper-comments-count"),
    versions: document.getElementById("paper-versions"),
    versionsList: document.getElementById("paper-versions-list"),
    versionCurrent: document.getElementById("paper-version-current"),
    versionPush: document.getElementById("btn-paper-version-push"),
    panel: document.querySelector(".paper-panel"),
  };
}

function paperTabContext(paper) {
  const sameTitle = paperState.papers.filter(item => paperTabLabel(item) === paperTabLabel(paper));
  if (sameTitle.length < 2) return "";
  const folder = paper.path && paper.path !== "." ? `paper/${paper.path}` : "paper/";
  return sameTitle.some(item => item.project_id !== paper.project_id) ? `${paper.project_id} · ${folder}` : folder;
}

function renderPaperTabs() {
  const { tabs } = paperEls();
  const papers = paperState.papers;
  const entry = activePaperEntry();
  const scope = mainConversations?.contextScope;
  if (isPaperModalOpen() && (entry?.slug !== scope?.paper_slug || entry?.project_id !== scope?.project_id)) {
    void syncWorkspaceChatContext();
  }
  const panel = document.getElementById("paper-tab-panel");
  const focusedKey = tabs.contains(document.activeElement) ? document.activeElement.dataset.paperKey : null;
  tabs.hidden = !papers.length;
  if (tabs.hidden) {
    tabs.replaceChildren();
    panel.removeAttribute("role");
    panel.removeAttribute("aria-labelledby");
    return;
  }
  panel.setAttribute("role", "tabpanel");
  tabs.replaceChildren(...papers.map((paper, index) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `paper-article-tab-${index}`;
    tab.dataset.paperKey = paperTabKey(paper);
    const selected = tab.dataset.paperKey === paperState.activeKey;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(selected));
    tab.setAttribute("aria-controls", panel.id);
    tab.tabIndex = selected ? 0 : -1;
    if (selected) panel.setAttribute("aria-labelledby", tab.id);
    const title = document.createElement("span");
    title.textContent = paperTabLabel(paper);
    tab.append(title);
    const context = paperTabContext(paper);
    if (context) {
      const folder = document.createElement("small");
      folder.textContent = context.replace(/paper\/(.+)$/, "$1");
      tab.append(folder);
    }
    tab.title = context ? `${title.textContent} · ${context}` : title.textContent;
    return tab;
  }));
  if (focusedKey) Array.from(tabs.children).find(tab => tab.dataset.paperKey === focusedKey)?.focus({ preventScroll: true });
}

function activatePaperTab(key) {
  paperState.activeKey = key;
  paperState.lastTexKey = null;
  paperState.lastRemoteTexMtime = null;
  paperState.lastRemotePdfMtime = null;
  paperState.pendingRemoteTexMtime = null;
  paperState.texDirty = false;
  paperState.activeCommentId = null;
  resetPaperSelection();
  paperPreview.clear();
  renderPaperTabs();
  renderPaperFromEntry(activePaperEntry());
  void refreshPaperStatus({ quiet: true });
}

function bindPaperTabs() {
  const { tabs } = paperEls();
  tabs.addEventListener("click", event => {
    const key = event.target.closest("button")?.dataset.paperKey;
    if (!key || key === paperState.activeKey) return;
    if (paperState.texDirty && !window.confirm("Есть несохранённые изменения в main.tex. Переключить статью?")) {
      tabs.querySelector('[aria-selected="true"]')?.focus();
      return;
    }
    activatePaperTab(key);
  });
  tabs.addEventListener("keydown", event => {
    const tab = event.target.closest('[role="tab"]');
    if (!tab) return;
    let next;
    switch (event.key) {
      case "ArrowLeft": next = tab.previousElementSibling || tabs.lastElementChild; break;
      case "ArrowRight": next = tab.nextElementSibling || tabs.firstElementChild; break;
      case "Home": next = tabs.firstElementChild; break;
      case "End": next = tabs.lastElementChild; break;
      default: return;
    }
    event.preventDefault();
    next.focus();
  });
}

function bindNewPaperTab() {
  const dialog = document.getElementById("paper-new-dialog");
  const form = document.getElementById("paper-new-form");
  const { draftTitle, project } = form.elements;
  const status = document.getElementById("paper-new-status");
  const cancel = document.getElementById("paper-new-cancel");
  const submit = form.querySelector("[type=submit]");
  let requestId;
  document.getElementById("paper-new-tab").addEventListener("click", () => {
    const ids = paperScopeProjectIds();
    if (!ids.length) return;
    form.reset();
    status.textContent = "";
    requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    project.replaceChildren(...ids.map(id => new Option(state.lab?.projectsById?.[id]?.title || id, id)));
    project.value = activePaperEntry()?.project_id || ids[0];
    project.closest("label").hidden = ids.length === 1;
    dialog.showModal();
    draftTitle.focus();
  });
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (submit.disabled) event.preventDefault(); });
  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape") event.stopPropagation();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const title = draftTitle.value.trim();
    if (!title) {
      status.textContent = "Введите название статьи.";
      draftTitle.focus();
      return;
    }
    if (paperState.texDirty && !window.confirm("Есть несохранённые изменения в main.tex. Открыть новую статью?")) return;
    const projectId = project.value;
    const scope = paperState.listRequest;
    for (const control of form.elements) control.disabled = true;
    status.textContent = "Создание статьи…";
    try {
      const paper = await createNeuripsDraft(projectId, title, requestId);
      dialog.close();
      if (scope !== paperState.listRequest || !isPaperModalOpen()) return;
      paperState.papers.push(paper);
      activatePaperTab(paperTabKey(paper));
      document.querySelector('#paper-tabs [aria-selected="true"]')?.focus();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      for (const control of form.elements) control.disabled = false;
    }
  });
}

async function loadProjectPapers() {
  const request = ++paperState.listRequest;
  const projectIds = paperScopeProjectIds();
  if (!projectIds.length) {
    paperState.papers = [];
    paperState.activeKey = null;
    return;
  }
  const payloads = await Promise.all(projectIds.map((id) => KoiApi.listProjectPapers(id)));
  if (request !== paperState.listRequest || !isPaperModalOpen()) return false;
  const merged = [];
  projectIds.forEach((projectId, index) => {
    for (const paper of payloads[index]?.papers || []) {
      merged.push({ ...paper, project_id: projectId });
    }
  });
  paperState.papers = merged;
  if (!merged.length) {
    paperState.activeKey = `${projectIds[0]}:default`;
    return;
  }
  if (!paperState.activeKey || !merged.some((paper) => paperTabKey(paper) === paperState.activeKey)) {
    const withPdf = merged.find((paper) => paper.pdf_exists);
    paperState.activeKey = paperTabKey(withPdf || merged[0]);
  }
}

function showEmptyPaper() {
  const els = paperEls();
  els.title.textContent = state.project?.title || "Статья";
  els.empty.textContent = "В этом дереве пока нет статьи.";
  const projectId = paperScopeProjectIds()[0];
  void paperFiles.show(projectId ? { project_id: projectId, slug: "default", tex_exists: false } : null, state.project?.title);
  paperState.paperVersions = [];
  paperState.paperVersionsDirty = false;
  paperState.viewedSha = null;
  renderPaperVersions();
  els.status.textContent = "";
  els.generate.classList.remove("hidden");
  els.generate.disabled = false;
  els.pdfLink.classList.add("hidden");
  els.pdfLink.removeAttribute("href");
  setPaperViewerVisible({ empty: true });
}

function renderPaperFromEntry(entry) {
  if (!entry) {
    showEmptyPaper();
    return;
  }
  void paperFiles.show(entry, state.project?.title);
  renderPaperState({ ...entry, slug: entry.slug });
}

function stopPaperPolling() {
  if (paperState.pollTimer) {
    clearInterval(paperState.pollTimer);
    paperState.pollTimer = null;
  }
}

function stopPaperTexPolling() {
  if (paperState.texPollTimer) {
    clearInterval(paperState.texPollTimer);
    paperState.texPollTimer = null;
  }
  if (paperState.versionsPollTimer) {
    clearInterval(paperState.versionsPollTimer);
    paperState.versionsPollTimer = null;
  }
}

function startPaperTexPolling() {
  stopPaperTexPolling();
  paperState.texPollTimer = setInterval(() => {
    void pollPaperDiskChanges();
  }, PAPER_TEX_POLL_MS);
  paperState.versionsPollTimer = setInterval(() => {
    const entry = activePaperEntry();
    if (entry && !paperState.paperSyncing) {
      void loadPaperVersions(entry.project_id, entry.slug);
    }
  }, 20000);
}

function isPaperModalOpen() {
  return !paperEls().modal?.classList.contains("hidden");
}

function isPaperWorkspaceVisible() {
  return isPaperModalOpen() && paperEls().panel?.classList.contains("is-workspace");
}

function showPaperTexExternalChangeBanner(show = true) {
  paperEls().texExternalChange?.classList.toggle("hidden", !show);
}

function dismissPaperTexExternalChange() {
  paperState.pendingRemoteTexMtime = null;
  showPaperTexExternalChangeBanner(false);
}

async function syncPaperTexRemoteMtime(projectId, slug) {
  try {
    const meta = await KoiApi.getPaperTexMeta(projectId, slug);
    if (meta?.tex_mtime != null) paperState.lastRemoteTexMtime = meta.tex_mtime;
    return meta;
  } catch {
    return null;
  }
}

async function reloadPaperTexFromDisk({ quiet = false, remoteText = null } = {}) {
  const entry = activePaperEntry();
  if (!entry) return false;
  try {
    const text = remoteText ?? (await KoiApi.getPaperTex(entry.project_id, entry.slug));
    if (text === paperState.texText) {
      await syncPaperTexRemoteMtime(entry.project_id, entry.slug);
      dismissPaperTexExternalChange();
      return true;
    }
    paperState.lastTexKey = null;
    paperState.composeOpen = false;
    dismissPaperTexExternalChange();
    setTexEditorContent(text, { markClean: true });
    await syncPaperTexRemoteMtime(entry.project_id, entry.slug);
    if (!quiet) showPaperToast("main.tex перезагружен с диска");
    return true;
  } catch (err) {
    if (!quiet && paperEls().status) {
      paperEls().status.textContent = `Не удалось перезагрузить main.tex: ${err.message}`;
    }
    return false;
  }
}

async function pollPaperDiskChanges() {
  const entry = activePaperEntry();
  if (!entry || !isPaperWorkspaceVisible()) return;
  if (paperState.texSaving) return;

  try {
    const st = await KoiApi.getPaperStatus(entry.project_id, entry.slug);
    if (!isActivePaper(entry.project_id, entry.slug)) return;
    await pollPaperPdfChanges(entry, st);
    if (!paperState.texCompiling) {
      await pollPaperTexChanges(entry, st);
    }
  } catch {
    /* transient network errors */
  }
}

async function pollPaperPdfChanges(entry, st) {
  if (!st?.pdf_exists) return;
  const remoteMtime = st.pdf_mtime;
  if (remoteMtime == null) return;

  if (paperState.lastRemotePdfMtime == null) {
    paperState.lastRemotePdfMtime = remoteMtime;
    return;
  }

  if (remoteMtime === paperState.lastRemotePdfMtime) return;

  paperState.lastRemotePdfMtime = remoteMtime;
  showPaperPdf(entry.project_id, entry.slug, remoteMtime);
  const idx = paperState.papers.findIndex((paper) => paperTabKey(paper) === paperTabKey(entry));
  if (idx >= 0) {
    paperState.papers[idx] = {
      ...paperState.papers[idx],
      pdf_exists: true,
      pdf_mtime: remoteMtime,
      page_counts: st?.page_counts ?? paperState.papers[idx].page_counts,
    };
    renderPaperTabs();
  }
}

async function pollPaperTexChanges(entry, st) {
  if (paperCollab.isActive()) return;
  if (Date.now() - paperState.texSavedAt < PAPER_TEX_SAVE_GRACE_MS) return;

  const remoteMtime = st?.tex_mtime;
  if (remoteMtime == null) return;

  if (paperState.lastRemoteTexMtime == null) {
    paperState.lastRemoteTexMtime = remoteMtime;
    return;
  }

  if (Math.abs(remoteMtime - paperState.lastRemoteTexMtime) < 0.001) return;

  let remoteText = null;
  try {
    remoteText = await KoiApi.getPaperTex(entry.project_id, entry.slug);
  } catch {
    return;
  }

  if (!isActivePaper(entry.project_id, entry.slug)) return;
  if (remoteText === paperState.texText) {
    paperState.lastRemoteTexMtime = remoteMtime;
    paperState.pendingRemoteTexMtime = null;
    showPaperTexExternalChangeBanner(false);
    return;
  }

  if (paperState.texDirty || paperState.composeOpen) {
    paperState.pendingRemoteTexMtime = remoteMtime;
    showPaperTexExternalChangeBanner(true);
    return;
  }

  paperState.lastRemoteTexMtime = remoteMtime;
  await reloadPaperTexFromDisk({ quiet: true, remoteText });
  showPaperToast("main.tex обновлён с диска");
}

function stopPaperPollingAll() {
  ++paperState.listRequest;
  paperPreview.clear();
  stopPaperPolling();
  stopPaperTexPolling();
  void stopPaperCollab();
}

function showPaperLoader(step = "Генерация статьи…") {
  showKoiLoader("paper-loader", { step, pool: "paper" });
}

function hidePaperLoader() {
  hideKoiLoader("paper-loader");
}

function isActivePaper(projectId, slug) {
  return isPaperModalOpen() && activePaperEntry()?.project_id === projectId && paperState.activeKey === paperViewerKey(projectId, slug);
}

function paperViewerKey(projectId, slug) {
  return `${projectId}:${slug}`;
}

function paperLineRangeLabel(lineStart, lineEnd) {
  if (!lineStart) return "";
  if (lineEnd === lineStart) return `строка ${lineStart}`;
  return `строки ${lineStart}–${lineEnd}`;
}

function commentAnchorMeta(comment) {
  const anchor = comment?.anchor || {};
  return {
    start: Number(anchor.line_start) || 1,
    end: Number(anchor.line_end) || Number(anchor.line_start) || 1,
    charStart: anchor.char_start ?? null,
    charEnd: anchor.char_end ?? null,
    selectedText: anchor.selected_text || "",
  };
}

function commentLinesFor(comment) {
  const { start, end } = commentAnchorMeta(comment);
  return { start, end };
}

function paperSelectionLabel() {
  const {
    selectedLineStart: start,
    selectedLineEnd: end,
    selectedCharStart: cs,
    selectedCharEnd: ce,
    selectedText,
  } = paperState;
  if (!start) return "Выделите фрагмент текста";
  let label = paperLineRangeLabel(start, end);
  if (start === end && cs != null && ce != null) {
    const lineLen = (paperState.texLines[start - 1] || "").length;
    if (cs > 0 || ce < lineLen) label += ` · col ${cs + 1}–${ce}`;
  }
  const excerpt = (selectedText || "").replace(/\s+/g, " ").trim();
  if (excerpt) {
    label += excerpt.length <= 42 ? ` · “${excerpt}”` : ` · “${excerpt.slice(0, 40)}…”`;
  }
  return label;
}

async function paperContentHash(lineStart, lineEnd, charStart = null, charEnd = null) {
  const lines = paperState.texLines || [];
  const start = Math.max(1, lineStart);
  const end = Math.min(lines.length, lineEnd);
  if (start > end || !lines.length || !crypto?.subtle) return "";
  let chunk;
  if (start === end) {
    const line = lines[start - 1] || "";
    chunk =
      charStart != null && charEnd != null ? line.slice(charStart, charEnd) : line;
  } else {
    const parts = [];
    for (let lineNo = start; lineNo <= end; lineNo += 1) {
      const line = lines[lineNo - 1] || "";
      if (lineNo === start && charStart != null) parts.push(line.slice(charStart));
      else if (lineNo === end && charEnd != null) parts.push(line.slice(0, charEnd));
      else parts.push(line);
    }
    chunk = parts.join("\n");
  }
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(chunk));
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
  return `sha256:${hex}`;
}

function commentFirstMessage(comment) {
  const thread = comment?.thread || [];
  return thread[0]?.body || "";
}

function paperCommentUrl(projectId, slug, commentId) {
  const url = new URL(window.location.href);
  url.searchParams.delete("paper_range");
  url.searchParams.delete("paper_rev");
  url.searchParams.set("project", projectId);
  url.searchParams.set("paper", slug);
  url.searchParams.set("paper_comment", commentId);
  return url.toString();
}

function paperCommentClipboardText(projectId, slug, comment) {
  const { start, end, charStart, charEnd, selectedText } = commentAnchorMeta(comment);
  const body = commentFirstMessage(comment);
  const url = paperCommentUrl(projectId, slug, comment.id);
  const loc =
    start === end && charStart != null && charEnd != null
      ? `L${start}:${charStart + 1}–${charEnd}`
      : `L${start}${end !== start ? `–${end}` : ""}`;
  const lines = [
    `Paper review · main.tex ${loc} · ${projectId}/${slug}`,
    "",
  ];
  if (selectedText) lines.push(`Selected: ${selectedText}`, "");
  lines.push(
    `> ${body}`,
    "",
    `Link: ${url}`,
    `Storage: koi-structure/paper/${slug}/comments.json · id=${comment.id}`
  );
  return lines.join("\n");
}

function setPaperPaneFlag(flag, open) {
  const split = paperEls().split;
  if (!split) return;
  split.classList.toggle(flag, open);
  const btn = split.querySelector(`[data-paper-pane="${flag}"]`);
  btn.setAttribute("aria-pressed", String(open));
  if (flag === "is-pdf-open") btn.title = open ? "Скрыть PDF" : "Показать PDF";
}

function togglePaperPane(flag) {
  const split = paperEls().split;
  if (!split) return;
  setPaperPaneFlag(flag, !split.classList.contains(flag));
}

function setPaperCommentsOpen(open) {
  setPaperPaneFlag("is-comments-open", open);
}

function setPaperViewerVisible({ split = false, empty = false } = {}) {
  const els = paperEls();
  els.split?.classList.toggle("hidden", !split && !empty);
  els.split?.classList.toggle("is-empty", empty);
  els.split?.classList.toggle("has-source", split && Boolean(activePaperEntry()?.tex_exists));
  if (empty) {
    els.versionPush.disabled = true;
    els.texCompile.disabled = true;
  }
  els.panel?.classList.toggle("is-workspace", split);
  if (split && isPaperModalOpen()) startPaperTexPolling();
  else stopPaperTexPolling();
}

function resetPaperSelection() {
  paperState.selectedLineStart = null;
  paperState.selectedLineEnd = null;
  paperState.selectedCharStart = null;
  paperState.selectedCharEnd = null;
  paperState.selectedText = "";
  paperState.composeOpen = false;
  updatePaperSelectionUi();
}

function applyPaperTextSelection(parsed) {
  if (!parsed) {
    paperState.selectedLineStart = null;
    paperState.selectedLineEnd = null;
    paperState.selectedCharStart = null;
    paperState.selectedCharEnd = null;
    paperState.selectedText = "";
  } else {
    let { lineStart, lineEnd, charStart, charEnd, selectedText } = parsed;
    if (lineStart > lineEnd) {
      [lineStart, lineEnd] = [lineEnd, lineStart];
      [charStart, charEnd] = [charEnd, charStart];
    }
    paperState.selectedLineStart = lineStart;
    paperState.selectedLineEnd = lineEnd;
    paperState.selectedCharStart = charStart;
    paperState.selectedCharEnd = charEnd;
    paperState.selectedText = selectedText;
  }
  updatePaperSelectionUi();
}

function parseTexareaSelection(ta) {
  if (!ta) return null;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  if (start == null || end == null || start === end) return null;
  const selectedText = ta.value.slice(start, end);
  if (!selectedText.trim()) return null;
  const value = ta.value;
  const lineStart = value.slice(0, start).split("\n").length;
  const lineEnd = value.slice(0, end).split("\n").length;
  const charStart = start - (value.lastIndexOf("\n", start - 1) + 1);
  const charEnd = end - (value.lastIndexOf("\n", end - 1) + 1);
  return { lineStart, lineEnd, charStart, charEnd, selectedText };
}

function syncPaperTextSelection() {
  const ta = paperEls().texInput;
  // Keep the selection while focus moves to the comment button.
  if (!ta || document.activeElement !== ta) return;
  applyPaperTextSelection(parseTexareaSelection(ta));
}

function renderPaperTexMirror() {
  const mirror = paperEls().texMirror;
  if (!mirror) return;
  const lines = paperState.texLines || [];
  if (!lines.length) {
    mirror.innerHTML = `<div class="paper-tex-mirror-line" data-line="1">\u200b</div>`;
    return;
  }
  mirror.innerHTML = lines
    .map((line, index) => {
      const lineNo = index + 1;
      const text = escapeHtml(line);
      return `<div class="paper-tex-mirror-line" data-line="${lineNo}">${text || "\u200b"}</div>`;
    })
    .join("");
}

function syncPaperGutterFromMirror() {
  const els = paperEls();
  const mirror = els.texMirror;
  const gutter = els.texGutter;
  if (!mirror || !gutter) return;
  mirror.querySelectorAll(".paper-tex-mirror-line").forEach((mirrorLine) => {
    const lineNo = mirrorLine.getAttribute("data-line");
    const gutterLine = gutter.querySelector(`.paper-tex-gutter-line[data-line="${lineNo}"]`);
    if (gutterLine) gutterLine.style.minHeight = `${mirrorLine.offsetHeight}px`;
  });
}

function measurePaperAnchorTop(lineNo, charOffset = 0) {
  const mirror = paperEls().texMirror;
  if (!mirror) return 0;
  const lineEl = mirror.querySelector(`.paper-tex-mirror-line[data-line="${lineNo}"]`);
  if (!lineEl) return 0;
  const offset = Math.max(0, Number(charOffset) || 0);
  if (!offset) return lineEl.offsetTop;

  const text = paperState.texLines[lineNo - 1] || "";
  const safeBefore = escapeHtml(text.slice(0, offset));
  const safeAfter = escapeHtml(text.slice(offset));
  const originalHtml = lineEl.innerHTML;
  lineEl.innerHTML = `${safeBefore}<span class="paper-tex-mirror-marker">\u200b</span>${safeAfter || "\u200b"}`;
  const marker = lineEl.querySelector(".paper-tex-mirror-marker");
  let top = lineEl.offsetTop;
  if (marker) {
    const lineRect = lineEl.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    top = lineEl.offsetTop + (markerRect.top - lineRect.top);
  }
  lineEl.innerHTML = originalHtml;
  return top;
}

function measurePaperLineTop(lineNo, charOffset = 0) {
  return measurePaperAnchorTop(lineNo, charOffset);
}

function commentAnchorTop(comment) {
  const { start, end, charStart } = commentAnchorMeta(comment);
  const charOffset = start === end && charStart != null ? charStart : 0;
  return measurePaperAnchorTop(start, charOffset);
}

function selectionAnchorTop() {
  const start = paperState.selectedLineStart;
  if (!start) return 0;
  const charOffset =
    paperState.selectedLineStart === paperState.selectedLineEnd
      ? paperState.selectedCharStart ?? 0
      : 0;
  return measurePaperAnchorTop(start, charOffset);
}

function syncPaperLayoutMetrics() {
  renderPaperTexMirror();
  syncPaperGutterFromMirror();
  syncPaperTexEditorHeight();
}

async function refreshPaperCommentLayout({ rebuildGutter = false } = {}) {
  const lineCount = Math.max(1, paperState.texLines.length || 1);
  if (rebuildGutter || lineCount !== paperState.gutterLineCount) {
    await renderPaperTexGutter();
    paperState.gutterLineCount = lineCount;
  }
  syncPaperLayoutMetrics();
  const margin = paperEls().commentMargin;
  if (!margin) return;
  margin.querySelectorAll(".paper-comment-anchor").forEach((anchor) => {
    let top = 0;
    if (anchor.hasAttribute("data-compose")) {
      top = selectionAnchorTop();
      if (paperState.selectedLineStart) {
        anchor.dataset.lineNo = String(paperState.selectedLineStart);
      }
    } else {
      const comment = paperState.comments.find(
        (item) => item.id === anchor.getAttribute("data-comment-id")
      );
      if (comment) {
        top = commentAnchorTop(comment);
        anchor.dataset.lineNo = String(commentLinesFor(comment).start);
      }
    }
    anchor.dataset.lineTop = String(top);
    anchor.style.top = `${top}px`;
  });
  margin.querySelectorAll(".paper-proposal-anchor").forEach((anchor) => {
    const lineNo = Number(anchor.dataset.lineNo || 1);
    const top = measurePaperLineTop(lineNo);
    anchor.dataset.lineTop = String(top);
    anchor.style.top = `${top}px`;
  });
  layoutPaperCommentAnchors();
}

function paperVersionDate(stamp) {
  if (!stamp) return "";
  try {
    return new Date(Number(stamp) * 1000).toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "short",
    });
  } catch {
    return "";
  }
}

function setPaperVersionPushLabel(text) {
  const btn = paperEls().versionPush;
  if (!btn) return;
  const label = btn.querySelector(".paper-version-action__label");
  if (label) label.textContent = text;
}

function paperCurrentVersionMeta() {
  if (paperState.viewedSha) return "откройте «Сейчас», чтобы править";
  if (paperState.texDirty) return "есть правки, ещё не на диске";
  if (paperState.paperVersionsDirty) return "черновик, не закоммичен";
  return "черновик на экране";
}

function paperVersionRefreshIcon() {
  return `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M13.1 8A5.1 5.1 0 1 1 8 2.9V1.6a6.4 6.4 0 1 0 6.2 7.7L13 8.8A5 5 0 0 1 13.1 8zm.3-6.2.1 3.4-3.4-.1 1.3-1.2A5.1 5.1 0 0 0 8 2.9V1.6a6.4 6.4 0 0 1 4.6 2z"/></svg>`;
}

function applyPaperVersionsPayload(data) {
  paperState.paperVersions = Array.isArray(data?.commits) ? data.commits : [];
  paperState.paperVersionsDirty = Boolean(data?.dirty);
  paperState.paperVersionsBehind = Number(data?.behind) || 0;
}

function renderPaperVersions() {
  const els = paperEls();
  const current = els.versionCurrent;
  if (current) {
    const live = !paperState.viewedSha;
    current.classList.toggle("is-active", live);
    current.classList.toggle("is-dirty", Boolean(paperState.paperVersionsDirty || paperState.texDirty));
    current.setAttribute("aria-pressed", live ? "true" : "false");
    const meta = current.querySelector(".paper-version__meta");
    if (meta) meta.textContent = paperCurrentVersionMeta();
  }
  if (els.versionPush) {
    const canPush = Boolean(paperState.paperVersionsDirty || paperState.texDirty);
    els.versionPush.disabled = paperState.paperSyncing || Boolean(paperState.viewedSha) || !canPush;
    els.versionPush.setAttribute("aria-busy", paperState.paperSyncing ? "true" : "false");
    setPaperVersionPushLabel(paperState.paperSyncing ? "Отправляю…" : "Отправить");
  }
  if (!els.versionsList) return;
  const commits = paperState.paperVersions || [];
  if (!commits.length) {
    els.versionsList.innerHTML = `<p class="paper-versions__empty">Пока нет снимков в git</p>`;
    return;
  }
  els.versionsList.innerHTML = commits
    .map((item) => {
      const sha = String(item.sha || "");
      const incoming = Boolean(item.incoming);
      const active = Boolean(paperState.viewedSha && sha.startsWith(paperState.viewedSha));
      const when = paperVersionDate(item.committed_at);
      const subject = escapeHtml(item.subject || item.short || sha.slice(0, 8));
      const short = escapeHtml(item.short || sha.slice(0, 8));
      const badge = incoming
        ? `<span class="paper-version__badge">новый</span>`
        : "";
      const pull = incoming
        ? `<button type="button" class="paper-version-action paper-version-action--warn" data-paper-version-pull="1" ${
            paperState.paperSyncing ? "disabled" : ""
          } title="Забрать этот снимок из git">${paperVersionRefreshIcon()}<span class="paper-version-action__label">Обновить</span></button>`
        : "";
      return `<div class="paper-version-row${incoming ? " is-incoming" : ""}">
        <button type="button" class="paper-version${active ? " is-active" : ""}${incoming ? " is-incoming" : ""}" data-paper-version="${escapeHtml(sha)}" title="${escapeHtml(sha)}" aria-pressed="${active ? "true" : "false"}"${active ? ' aria-current="true"' : ""}>
          <span class="paper-version__rail" aria-hidden="true"><span class="paper-version__dot"></span></span>
          <span class="paper-version__body">
            <span class="paper-version__top">${badge}<span class="paper-version__hash">${short}</span>${when ? `<span class="paper-version__when">${escapeHtml(when)}</span>` : ""}</span>
            <span class="paper-version__meta">${subject}</span>
          </span>
        </button>
        ${pull}
      </div>`;
    })
    .join("");
}

async function loadPaperVersions(projectId, slug) {
  try {
    const versions = await KoiApi.getPaperVersions(projectId, slug);
    if (!isActivePaper(projectId, slug)) return;
    applyPaperVersionsPayload(versions);
  } catch {
    if (!isActivePaper(projectId, slug)) return;
    paperState.paperVersions = [];
    paperState.paperVersionsDirty = false;
    paperState.paperVersionsBehind = 0;
  }
  renderPaperVersions();
}

async function pullPaperVersions() {
  const entry = activePaperEntry();
  if (!entry || paperState.paperSyncing) return;
  paperState.paperSyncing = true;
  renderPaperVersions();
  try {
    applyPaperVersionsPayload(await KoiApi.pullPaperVersions(entry.project_id, entry.slug));
    paperState.viewedSha = null;
    paperState.collabKey = null;
    await paperCollab.disconnect();
    await loadPaperTex(entry.project_id, entry.slug, { force: true });
    await ensurePaperCollab(entry.project_id, entry.slug);
    showPaperToast("Статья обновлена из git");
  } catch (err) {
    showPaperToast(err.message || "Не удалось забрать обновления", { variant: "error" });
  } finally {
    paperState.paperSyncing = false;
    renderPaperVersions();
  }
}

async function pushPaperVersions() {
  const entry = activePaperEntry();
  if (!entry || paperState.paperSyncing || paperState.viewedSha) return;
  if (paperState.texDirty) {
    const saved = await savePaperTex({ quiet: true });
    if (!saved) return;
  }
  paperState.paperSyncing = true;
  renderPaperVersions();
  try {
    applyPaperVersionsPayload(await KoiApi.pushPaperVersions(entry.project_id, entry.slug));
    showPaperToast("Снимок статьи отправлен в git");
  } catch (err) {
    showPaperToast(err.message || "Не удалось отправить снимок", { variant: "error" });
  } finally {
    paperState.paperSyncing = false;
    renderPaperVersions();
  }
}

async function restoreLivePaperTex(entry) {
  const live = paperCollab.currentText() || paperState.liveTexBeforeView;
  paperState.viewedSha = null;
  if (live) {
    const unchanged = live === paperState.liveTexBeforeView;
    setTexEditorContent(live, {
      markClean: unchanged && !paperState.texDirtyBeforeView,
    });
  } else {
    await loadPaperTex(entry.project_id, entry.slug, { force: true });
  }
  paperState.liveTexBeforeView = "";
  paperState.texDirtyBeforeView = false;
  updatePaperEditorLock();
  renderPaperVersions();
}

async function showPaperVersion(sha) {
  const entry = activePaperEntry();
  if (!entry) return;
  if (!sha || sha === "current") {
    if (entry.tex_exists) void paperFiles.select("main.tex");
    if (!paperState.viewedSha) return;
    await restoreLivePaperTex(entry);
    return;
  }
  try {
    const text = await KoiApi.getPaperTex(entry.project_id, entry.slug, sha);
    if (!isActivePaper(entry.project_id, entry.slug)) return;
    void paperFiles.select("main.tex");
    if (!paperState.viewedSha) {
      paperState.liveTexBeforeView =
        paperCollab.currentText() || paperEls().texInput?.value || paperState.texText || "";
      paperState.texDirtyBeforeView = Boolean(paperState.texDirty);
    }
    paperState.viewedSha = sha;
    paperState.lastTexKey = null;
    setTexEditorContent(text, { markClean: true });
    updatePaperEditorLock();
    renderPaperVersions();
  } catch (err) {
    showPaperToast(`Не удалось открыть версию: ${err.message}`, { variant: "error" });
  }
}

function agentEditingPaper() {
  const entry = activePaperEntry();
  return agentEdits.some(edit => edit.area === "paper" && edit.project_id === entry?.project_id && edit.paper_slug === entry.slug);
}

function updatePaperEditorLock() {
  const acceptAll = document.getElementById("paper-proposal-accept-all");
  if (acceptAll) acceptAll.disabled = Boolean(agentEditingPaper() || paperState.collabProposal?.conflict || paperState.collabProposalResolving);
  const rejectAll = document.getElementById("paper-proposal-reject-all");
  if (rejectAll) rejectAll.disabled = Boolean(agentEditingPaper() || paperState.collabProposalResolving);
  const els = paperEls();
  const locked = Boolean(paperState.viewedSha || paperState.collabProposal || agentEditingPaper());
  if (els.texInput) els.texInput.readOnly = locked;
  if (els.texSave) els.texSave.disabled = locked || !paperState.texDirty || paperState.texSaving;
  if (els.texCompile) els.texCompile.disabled = !activePaperEntry()?.tex_exists || locked || paperState.texSaving || paperState.texCompiling;
  if (els.texSelection && paperState.viewedSha) {
    els.texSelection.textContent = "Снимок из git — только просмотр";
  }
}

function syncTexFromInput(event) {
  const ta = paperEls().texInput;
  if (!ta || paperState.viewedSha) return;
  paperState.texText = ta.value;
  paperState.texLines = ta.value.split("\n");
  paperState.texDirty = true;
  updatePaperSaveUi();
  if (!paperState.collabApplying && paperCollab.isActive()) {
    paperEls().texCollab?.classList.remove("is-conflict");
    paperCollab.queueInput(ta, event);
    if (!paperState._collabLayoutTimer) {
      paperState._collabLayoutTimer = setTimeout(() => {
        paperState._collabLayoutTimer = null;
        void refreshPaperCommentLayout({ rebuildGutter: true });
      }, 400);
    }
    return;
  }
  void refreshPaperCommentLayout({ rebuildGutter: true });
}

function updatePaperSaveUi() {
  const els = paperEls();
  els.texDirty?.classList.toggle("hidden", !paperState.texDirty || Boolean(paperState.viewedSha));
  if (els.texSave) {
    els.texSave.textContent = paperState.texSaving ? "Сохранение…" : "Сохранить";
  }
  if (els.texCompile) {
    els.texCompile.textContent = paperState.texCompiling ? "Сборка…" : "Собрать PDF";
  }
  updatePaperEditorLock();
  if (els.versionPush) {
    const canPush = Boolean(paperState.paperVersionsDirty || paperState.texDirty);
    els.versionPush.disabled = paperState.paperSyncing || Boolean(paperState.viewedSha) || !canPush;
    setPaperVersionPushLabel(paperState.paperSyncing ? "Отправляю…" : "Отправить");
  }
  const current = els.versionCurrent;
  if (current) {
    current.classList.toggle("is-active", !paperState.viewedSha);
    current.classList.toggle("is-dirty", Boolean(paperState.paperVersionsDirty || paperState.texDirty));
    current.setAttribute("aria-pressed", paperState.viewedSha ? "false" : "true");
    const meta = current.querySelector(".paper-version__meta");
    if (meta) meta.textContent = paperCurrentVersionMeta();
  }
}

function setTexEditorContent(text, { markClean = true } = {}) {
  const els = paperEls();
  paperState.texText = text;
  paperState.texLines = text.split("\n");
  if (els.texInput && els.texInput.value !== text) els.texInput.value = text;
  if (markClean) paperState.texDirty = false;
  updatePaperSaveUi();
  syncPaperTexEditorHeight();
  void renderPaperTexEditor();
}

function offsetForLine(text, lineNo, charOffset = 0) {
  const lines = text.split("\n");
  let pos = 0;
  for (let i = 0; i < lineNo - 1 && i < lines.length; i += 1) {
    pos += lines[i].length + 1;
  }
  return pos + Math.max(0, charOffset);
}

function selectPaperLines(lineStart, lineEnd, anchor = {}) {
  const maxLine = Math.max(1, paperState.texLines.length || 1);
  let start = Math.max(1, Math.min(lineStart, maxLine));
  let end = Math.max(1, Math.min(lineEnd, maxLine));
  if (start > end) [start, end] = [end, start];
  paperState.selectedLineStart = start;
  paperState.selectedLineEnd = end;
  paperState.selectedCharStart = anchor.charStart ?? null;
  paperState.selectedCharEnd = anchor.charEnd ?? null;
  paperState.selectedText = anchor.selectedText || "";
  updatePaperSelectionUi();
  void renderPaperTexGutter();

  const ta = paperEls().texInput;
  if (!ta) return;
  const value = ta.value;
  let selStart = offsetForLine(value, start, anchor.charStart ?? 0);
  let selEnd = offsetForLine(
    value,
    end,
    anchor.charEnd ?? (paperState.texLines[end - 1] || "").length
  );
  if (selStart > selEnd) [selStart, selEnd] = [selEnd, selStart];
  ta.focus();
  ta.setSelectionRange(selStart, selEnd);
}

function updatePaperSelectionUi() {
  const els = paperEls();
  const { selectedLineStart: start, selectedLineEnd: end } = paperState;
  const hasSelection = Boolean(start && paperState.selectedText);
  if (els.texSelection) {
    els.texSelection.textContent = paperSelectionLabel();
    els.texSelection.classList.toggle("has-selection", hasSelection);
  }
  if (els.commentAdd) els.commentAdd.disabled = !hasSelection || paperState.composeOpen;
}

function linesWithComments() {
  const map = new Map();
  for (const comment of paperState.comments) {
    const { start, end } = commentLinesFor(comment);
    for (let line = start; line <= end; line += 1) {
      if (!map.has(line)) map.set(line, comment.id);
    }
  }
  return map;
}

async function renderPaperTexGutter() {
  const els = paperEls();
  if (!els.texGutter) return;
  const commentByLine = linesWithComments();
  const staleChecks = await Promise.all(
    paperState.comments.map(async (comment) => {
      const { start, end, charStart, charEnd } = commentAnchorMeta(comment);
      const current = await paperContentHash(start, end, charStart, charEnd);
      return [comment.id, comment.anchor?.content_hash && current !== comment.anchor.content_hash];
    })
  );
  const staleById = new Map(staleChecks);
  const { selectedLineStart: selStart, selectedLineEnd: selEnd } = paperState;
  const lineCount = Math.max(1, paperState.texLines.length);

  els.texGutter.innerHTML = `<div class="paper-tex-gutter-inner">${Array.from({ length: lineCount }, (_, index) => {
    const lineNo = index + 1;
    const commentId = commentByLine.get(lineNo) || "";
    const hasComment = Boolean(commentId);
    const stale = hasComment && staleById.get(commentId);
    const inRange = Boolean(selStart) && lineNo >= selStart && lineNo <= selEnd;
    const activeComment =
      Boolean(paperState.activeCommentId) && commentId === paperState.activeCommentId;
    return `<div class="paper-tex-gutter-line${hasComment ? " is-commented" : ""}${stale ? " is-stale" : ""}${inRange ? " is-in-range" : ""}${activeComment ? " is-active-comment" : ""}" data-line="${lineNo}">
      <span class="paper-tex-gutter-ln">${lineNo}</span>
      <button type="button" class="paper-tex-gutter-mark" aria-label="Комментарий на строке ${lineNo}"${commentId ? ` data-focus-comment="${escapeHtml(commentId)}"` : ""}></button>
    </div>`;
  }).join("")}</div>`;

  els.texGutter.querySelectorAll("[data-focus-comment]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      focusPaperComment(btn.getAttribute("data-focus-comment"));
    });
  });
}

function syncPaperTexEditorHeight() {
  const els = paperEls();
  const ta = els.texInput;
  const mirror = els.texMirror;
  if (!ta) return;
  const scrollMin = Math.max((els.texScroll?.clientHeight || 0) - 8, 120);
  // Mirror is position:absolute; inset:0, so offsetHeight tracks the wrap — not
  // content. Measure via the last mirror line (or fall back to textarea scrollHeight).
  let mirrorHeight = 0;
  if (mirror) {
    const lines = mirror.querySelectorAll(".paper-tex-mirror-line");
    if (lines.length) {
      const last = lines[lines.length - 1];
      mirrorHeight = last.offsetTop + last.offsetHeight + 8;
    } else {
      mirrorHeight = mirror.scrollHeight;
    }
  }
  const prevHeight = ta.style.height;
  ta.style.height = "auto";
  const textHeight = ta.scrollHeight;
  ta.style.height = prevHeight;
  const proposalEl = els.proposalPreview;
  const proposalHeight =
    proposalEl && !proposalEl.classList.contains("hidden") ? proposalEl.scrollHeight || 0 : 0;
  const contentHeight = Math.max(mirrorHeight, textHeight, proposalHeight, scrollMin);
  ta.style.height = `${contentHeight}px`;
  if (els.commentMargin) els.commentMargin.style.minHeight = `${contentHeight}px`;
}

function layoutPaperCommentAnchors() {
  const margin = paperEls().commentMargin;
  if (!margin) return;
  const anchors = [
    ...margin.querySelectorAll(".paper-comment-anchor, .paper-proposal-anchor"),
  ];
  anchors.sort(
    (a, b) => Number(a.dataset.lineTop || 0) - Number(b.dataset.lineTop || 0)
  );
  let lastBottom = 0;
  for (const anchor of anchors) {
    let top = Number(anchor.dataset.lineTop || 0);
    if (top < lastBottom + 4) top = lastBottom + 4;
    anchor.style.top = `${top}px`;
    lastBottom = top + anchor.offsetHeight;
  }
  const ta = paperEls().texInput;
  if (ta) {
    const needed = Math.max(ta.scrollHeight, lastBottom + 24, margin.clientHeight);
    ta.style.height = `${needed}px`;
    margin.style.minHeight = `${needed}px`;
  }
}

function addPaperSelectionToChat(selection, action) {
  const entry = activePaperEntry();
  const scope = mainConversations?.contextScope;
  if (!entry || scope?.project_id !== entry.project_id || scope.paper_slug !== entry.slug) return;
  const reference = paperSourceReference(entry, selection, paperState.viewedSha);
  const text = action === "quote"
    ? reference + "\n" + selection.selectedText.split("\n").map(line => "> " + line).join("\n")
    : reference;
  const input = document.getElementById("agent-chat-input");
  input.value += (input.value ? "\n\n" : "") + text + "\n";
  mainConversations.rememberDraft();
  toggleAgentChatPanel(true);
  input.setSelectionRange(input.value.length, input.value.length);
  input.dispatchEvent(new Event("input", {bubbles: true}));
}

async function revealPaperRange(range, revision) {
  const entry = activePaperEntry();
  if (!entry || !range) return;
  await showPaperVersion(revision || "current");
  if (!isActivePaper(entry.project_id, entry.slug) || (paperState.viewedSha || null) !== revision) return;
  const {lineStart, charStart, lineEnd, charEnd} = range;
  const lines = paperEls().texInput.value.split("\n");
  if (charStart > (lines[lineStart - 1]?.length ?? -1) || charEnd > (lines[lineEnd - 1]?.length ?? -1)) {
    showPaperToast("Текст изменился. Диапазон ссылки больше недоступен.");
    return;
  }
  selectPaperLines(lineStart, lineEnd, {charStart, charEnd});
  scrollPaperToLine(lineStart);
}

function bindPaperTexEditor() {
  const ta = paperEls().texInput;
  const wrap = ta?.closest(".paper-tex-input-wrap");
  if (!ta || ta.dataset.editorBound === "1") return;
  ta.dataset.editorBound = "1";

  ta.addEventListener("beforeinput", () => {
    if (paperCollab.isActive()) paperCollab.rememberCaret(ta);
  });
  ta.addEventListener("mousedown", () => {
    if (paperCollab.isActive()) paperCollab.rememberCaret(ta);
  });
  ta.addEventListener("input", (event) => {
    syncTexFromInput(event);
  });
  ta.addEventListener("mouseup", () => {
    requestAnimationFrame(syncPaperTextSelection);
  });
  ta.addEventListener("keyup", () => {
    requestAnimationFrame(syncPaperTextSelection);
  });
  ta.addEventListener("select", () => {
    requestAnimationFrame(syncPaperTextSelection);
    if (paperCollab.isActive()) {
      paperCollab.sendPresence({
        cursor: ta.selectionStart,
        selection: [ta.selectionStart, ta.selectionEnd],
        active_file: "main.tex",
      });
    }
  });
  ta.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "s") {
      event.preventDefault();
      void savePaperTex();
    }
  });

  if (wrap && window.ResizeObserver && !wrap.dataset.resizeBound) {
    wrap.dataset.resizeBound = "1";
    let resizeTimer = null;
    const observer = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        void refreshPaperCommentLayout();
      }, 80);
    });
    observer.observe(wrap);
  }
}

async function renderPaperTexEditor() {
  await renderPaperTexGutter();
  paperState.gutterLineCount = Math.max(1, paperState.texLines.length || 1);
  syncPaperLayoutMetrics();
  await renderPaperCommentMargin();
  updatePaperSelectionUi();
  if (paperState.activeCommentId) scrollPaperToComment(paperState.activeCommentId);
}

async function savePaperTex({ quiet = false } = {}) {
  const entry = activePaperEntry();
  const els = paperEls();
  if (!entry) {
    if (els.status) els.status.textContent = "Не удалось сохранить: статья не выбрана";
    return false;
  }
  if (paperState.viewedSha) {
    showPaperToast("Откройте «Сейчас» в списке версий — сейчас открыт снимок из git", {
      variant: "error",
    });
    return false;
  }
  if (paperState.collabProposal) {
    showPaperToast("Сначала примите или отклоните предложение агента", { variant: "error" });
    return false;
  }
  if (paperState.texSaving) return false;
  syncTexFromInput();
  const content = paperState.texText ?? els.texInput?.value ?? "";
  paperState.texSaving = true;
  updatePaperSaveUi();
  try {
    const collabActive = paperCollab.isActive();
    const res = collabActive
      ? await paperCollab.flush()
      : await KoiApi.savePaperTex(entry.project_id, entry.slug, content);
    const latestContent = els.texInput?.value ?? paperState.texText ?? "";
    const savedCurrent = collabActive
      ? (res?.text == null || res.text === latestContent) &&
        paperCollab.currentText() === latestContent &&
        !paperCollab.hasPendingEdit()
      : latestContent === content;
    paperState.texDirty = !savedCurrent;
    paperState.paperVersionsDirty = true;
    paperState.texText = latestContent;
    paperState.texLines = latestContent.split("\n");
    if (res?.tex_mtime != null) {
      paperState.lastRemoteTexMtime = res.tex_mtime;
    } else {
      await syncPaperTexRemoteMtime(entry.project_id, entry.slug);
    }
    dismissPaperTexExternalChange();
    updatePaperSaveUi();
    paperState.texSavedAt = Date.now();
    const label = `${entry.project_id}/${entry.slug}`;
    if (!quiet && els.status) {
      els.status.textContent = savedCurrent
        ? `main.tex сохранён · ${label}`
        : `Версия сохранена · новые правки ещё не сохранены`;
      setTimeout(() => {
        if (
          els.status?.textContent?.startsWith("main.tex сохранён") ||
          els.status?.textContent?.startsWith("Версия сохранена")
        ) {
          els.status.textContent = "";
        }
      }, 5000);
    }
    if (!quiet) {
      showPaperToast(
        savedCurrent
          ? `main.tex сохранён · ${label}`
          : "Версия сохранена, но в редакторе уже есть новые правки"
      );
    }
    void loadPaperVersions(entry.project_id, entry.slug);
    return savedCurrent;
  } catch (err) {
    if (els.status) els.status.textContent = `Не удалось сохранить main.tex: ${err.message}`;
    showPaperToast(`Ошибка сохранения: ${err.message}`, { variant: "error" });
    return false;
  } finally {
    paperState.texSaving = false;
    updatePaperSaveUi();
  }
}

function paperCompileMessage(error) {
  const detail = String(error.message || error).trim();
  if (document.documentElement.lang === "en" && detail.includes("Установите LaTeX")) {
    return "Install LaTeX (TeX Live with pdfLaTeX), restart ResearcherOS and click Build PDF. Your source is saved.";
  }
  return detail;
}

async function compilePaperPdf() {
  const entry = activePaperEntry();
  const els = paperEls();
  if (!entry || paperState.texCompiling) return;
  if (paperState.texDirty) {
    const saved = await savePaperTex({ quiet: true });
    if (!saved) return;
  }
  paperState.texCompiling = true;
  updatePaperSaveUi();
  showPaperLoader("Сборка PDF…");
  try {
    const res = await KoiApi.compilePaper(entry.project_id, entry.slug);
    hidePaperLoader();
    if (els.status) {
      els.status.textContent = res?.engine ? `PDF собран (${res.engine})` : "PDF собран";
      setTimeout(() => {
        if (els.status?.textContent?.startsWith("PDF собран")) els.status.textContent = "";
      }, 4000);
    }
    const pdfMtime = res?.pdf_mtime || Date.now();
    paperState.lastRemotePdfMtime = pdfMtime;
    showPaperPdf(entry.project_id, entry.slug, pdfMtime);
    const idx = paperState.papers.findIndex((paper) => paperTabKey(paper) === paperTabKey(entry));
    if (idx >= 0) {
      paperState.papers[idx] = {
        ...paperState.papers[idx],
        pdf_exists: true,
        pdf_mtime: pdfMtime,
        page_counts: res?.page_counts ?? paperState.papers[idx].page_counts,
      };
    }
    renderPaperTabs();
    showPaperToast(`PDF собран (${res?.engine || "ok"})`);
  } catch (err) {
    hidePaperLoader();
    if (!isActivePaper(entry.project_id, entry.slug)) return;
    const detail = paperCompileMessage(err);
    if (els.status) els.status.textContent = detail;
    if (!entry.pdf_exists && els.pdfMissing) els.pdfMissing.textContent = detail.slice(0, 240);
    showPaperToast(detail.slice(0, 240) || "Ошибка сборки PDF", { variant: "error" });
  } finally {
    paperState.texCompiling = false;
    updatePaperSaveUi();
  }
}

function paperCommentAnchorHtml(comment, { expanded = false, stale = false } = {}) {
  const { start, end, selectedText } = commentAnchorMeta(comment);
  const snippet = selectedText
    ? escapeHtml(selectedText.replace(/\s+/g, " ").trim().slice(0, 72))
    : "";
  const firstBody = escapeHtml(commentFirstMessage(comment));
  const messages = comment.thread || [];
  const lineTop = commentAnchorTop(comment);

  if (!expanded) {
    return `<div class="paper-comment-anchor is-collapsed${comment.resolved ? " is-resolved" : ""}" data-comment-id="${escapeHtml(comment.id)}" data-line-no="${start}" data-line-top="${lineTop}" style="top:${lineTop}px">
      <article class="paper-comment-card">
        <div class="paper-comment-card__rail" aria-hidden="true"></div>
        <div class="paper-comment-card__content">
          <header class="paper-comment-card__head">
            <span class="paper-comment-card__badge">L${start}${end !== start ? `–${end}` : ""}</span>
            ${paperCommentStatusHtml(comment, stale)}
          </header>
          ${paperCommentQuoteHtml(snippet)}
          <p class="paper-comment-card__body">${firstBody || "…"}</p>
        </div>
      </article>
    </div>`;
  }

  return `<div class="paper-comment-anchor is-active${comment.resolved ? " is-resolved" : ""}" data-comment-id="${escapeHtml(comment.id)}" data-line-no="${start}" data-line-top="${lineTop}" style="top:${lineTop}px">
    <article class="paper-comment-card">
      <div class="paper-comment-card__rail" aria-hidden="true"></div>
      <div class="paper-comment-card__content">
        <header class="paper-comment-card__head">
          <span class="paper-comment-card__badge">L${start}${end !== start ? `–${end}` : ""}</span>
          ${paperCommentStatusHtml(comment, stale)}
        </header>
        ${paperCommentQuoteHtml(snippet)}
        <div class="paper-comment-thread__messages">
          ${messages
            .map(
              (msg) => `<div class="paper-comment-message">
                <div class="paper-comment-message__meta">${escapeHtml(msg.author || "reviewer")} · ${escapeHtml(new Date(msg.created_at || "").toLocaleString() || "")}</div>
                <div class="paper-comment-message__body">${escapeHtml(msg.body || "")}</div>
              </div>`
            )
            .join("")}
        </div>
        <textarea class="paper-comment-thread-reply" rows="2" placeholder="Ответ…" data-paper-thread-reply="${escapeHtml(comment.id)}"></textarea>
        ${paperState.commentAgents[comment.id] === "running" ? `<p class="paper-comment-card__agent">Агент правит…</p>` : ""}
        <footer class="paper-comment-card__actions paper-comment-card__actions--compact">
          ${paperCommentBtn("Ответить", PAPER_COMMENT_ICONS.send, `data-paper-thread-send="${escapeHtml(comment.id)}"`, "paper-comment-btn--primary", { iconOnly: true })}
          ${paperCommentBtn("Попросить агента", PAPER_COMMENT_ICONS.agent, `data-paper-thread-agent="${escapeHtml(comment.id)}"${paperState.commentAgents[comment.id] === "running" ? " disabled" : ""}`, "", { iconOnly: true })}
          ${paperCommentBtn("Копировать", PAPER_COMMENT_ICONS.copy, `data-paper-thread-copy="${escapeHtml(comment.id)}"`, "", { iconOnly: true })}
          ${paperCommentBtn(comment.resolved ? "Открыть снова" : "Resolve", comment.resolved ? PAPER_COMMENT_ICONS.reopen : PAPER_COMMENT_ICONS.resolve, `data-paper-thread-resolve="${escapeHtml(comment.id)}"`, "", { iconOnly: true })}
          ${paperCommentBtn("Удалить", PAPER_COMMENT_ICONS.delete, `data-paper-thread-delete="${escapeHtml(comment.id)}"`, "paper-comment-btn--danger", { iconOnly: true })}
        </footer>
      </div>
    </article>
  </div>`;
}

function paperCommentComposeHtml() {
  const start = paperState.selectedLineStart;
  if (!start) return "";
  const lineTop = selectionAnchorTop();
  return `<div class="paper-comment-anchor is-compose is-active" data-compose="1" data-line-no="${start}" data-line-top="${lineTop}" style="top:${lineTop}px">
    <article class="paper-comment-card paper-comment-card--compose">
      <div class="paper-comment-card__rail" aria-hidden="true"></div>
      <div class="paper-comment-card__content">
        <header class="paper-comment-card__head">
          <span class="paper-comment-card__badge">Новый комментарий</span>
          <span class="paper-comment-card__status is-compose">Draft</span>
        </header>
        <p class="paper-comment-card__range">${escapeHtml(paperSelectionLabel())}</p>
        <textarea class="paper-comment-compose-body" rows="3" placeholder="Комментарий для агента…" data-paper-compose-body="1"></textarea>
        <footer class="paper-comment-card__actions paper-comment-card__actions--compact">
          ${paperCommentBtn("Сохранить", PAPER_COMMENT_ICONS.save, `data-paper-compose-save="1"`, "paper-comment-btn--primary", { iconOnly: true })}
          ${paperCommentBtn("Отмена", PAPER_COMMENT_ICONS.cancel, `data-paper-compose-cancel="1"`, "", { iconOnly: true })}
        </footer>
      </div>
    </article>
  </div>`;
}

function paperCommentAgentBusy() {
  return Object.values(paperState.commentAgents || {}).some(
    (status) => status === "running" || status === "finishing"
  );
}

function paperProposalDiffHtml(hunk) {
  const before = String(hunk.old_text || "").replace(/\n$/, "");
  const after = String(hunk.new_text || "").replace(/\n$/, "");
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - suffix - 1] === after[after.length - suffix - 1]
  ) suffix += 1;
  const highlight = (value, kind) => {
    const changed = value.slice(prefix, value.length - suffix);
    return `${escapeHtml(value.slice(0, prefix))}<mark class="paper-proposal-change paper-proposal-change--${kind}">${escapeHtml(changed)}</mark>${escapeHtml(value.slice(value.length - suffix))}`;
  };
  return `<div class="paper-proposal-diff" aria-label="Предлагаемая правка">
    <div class="paper-proposal-diff__row"><span class="paper-proposal-diff__label">Было</span><div class="paper-proposal-diff__text">${highlight(before, "before")}</div></div>
    <div class="paper-proposal-diff__row"><span class="paper-proposal-diff__label">Стало</span><div class="paper-proposal-diff__text">${highlight(after, "after")}</div></div>
  </div>`;
}

function paperProposalAnchorHtml(proposal, hunk) {
  const start = Math.max(1, Number(hunk.line_start) || 1);
  const end = Math.max(start, Number(hunk.line_end) || start);
  const lineTop = measurePaperLineTop(start);
  const source =
    proposal.source === "agent" || proposal.source === "paper-comment-agent" || proposal.source === "paper-edit-agent"
        ? "Агент"
        : "main.tex";
  const resolving =
    paperState.collabProposalResolving === `${proposal.id}:${hunk.id}`;
  const agentBusy = paperCommentAgentBusy();
  const actions = agentBusy
    ? `<p class="paper-comment-card__agent">Агент правит…</p>`
    : `<div class="paper-comment-card__actions paper-comment-card__actions--compact">
          <button type="button" class="paper-comment-btn" data-proposal-hunk-reject="${escapeHtml(hunk.id)}" ${resolving ? "disabled" : ""}>Отклонить</button>
          <button type="button" class="paper-comment-btn paper-comment-btn--primary" data-proposal-hunk-accept="${escapeHtml(hunk.id)}" ${resolving || proposal.conflict ? "disabled" : ""}>Принять</button>
        </div>`;
  return `<div class="paper-proposal-anchor" data-proposal-id="${escapeHtml(proposal.id)}" data-hunk-id="${escapeHtml(hunk.id)}" data-line-no="${start}" data-line-top="${lineTop}" style="top:${lineTop}px">
    <article class="paper-comment-card">
      <div class="paper-comment-card__rail" aria-hidden="true"></div>
      <div class="paper-comment-card__content">
        <header class="paper-comment-card__head">
          <span class="paper-comment-card__badge">L${start}${end !== start ? `–${end}` : ""}</span>
          <span class="paper-comment-card__status is-stale">${escapeHtml(source)}</span>
        </header>
        ${paperProposalDiffHtml(hunk)}
        ${actions}
      </div>
    </article>
  </div>`;
}

function bindPaperCommentMarginEvents() {
  const margin = paperEls().commentMargin;
  if (!margin) return;

  margin.querySelectorAll("[data-proposal-hunk-accept]").forEach((btn) => {
    btn.addEventListener("click", () => {
      void resolvePaperCollabProposalHunk(
        btn.getAttribute("data-proposal-hunk-accept"),
        "accepted"
      );
    });
  });
  margin.querySelectorAll("[data-proposal-hunk-reject]").forEach((btn) => {
    btn.addEventListener("click", () => {
      void resolvePaperCollabProposalHunk(
        btn.getAttribute("data-proposal-hunk-reject"),
        "rejected"
      );
    });
  });

  margin.querySelectorAll(".paper-comment-anchor.is-collapsed[data-comment-id]").forEach((anchor) => {
    anchor.addEventListener("click", () => {
      focusPaperComment(anchor.getAttribute("data-comment-id"), { scroll: false });
    });
  });

  margin.querySelector("[data-paper-compose-save]")?.addEventListener("click", () => {
    void savePaperComment();
  });
  margin.querySelector("[data-paper-compose-cancel]")?.addEventListener("click", () => {
    closePaperCommentCompose();
  });
  margin.querySelector("[data-paper-compose-body]")?.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void savePaperComment();
    }
  });

  margin.querySelectorAll("[data-paper-thread-copy]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      void copyPaperCommentLink(btn.getAttribute("data-paper-thread-copy"), btn);
    });
  });
  margin.querySelectorAll("[data-paper-thread-agent]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      void askPaperCommentAgent(btn.getAttribute("data-paper-thread-agent"));
    });
  });
  margin.querySelectorAll("[data-paper-thread-send]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      void replyPaperComment(btn.getAttribute("data-paper-thread-send"));
    });
  });
  margin.querySelectorAll("[data-paper-thread-resolve]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      const comment = paperState.comments.find((item) => item.id === btn.getAttribute("data-paper-thread-resolve"));
      void togglePaperCommentResolved(btn.getAttribute("data-paper-thread-resolve"), !comment?.resolved);
    });
  });
  margin.querySelectorAll("[data-paper-thread-delete]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      void deletePaperComment(btn.getAttribute("data-paper-thread-delete"));
    });
  });
}

async function renderPaperCommentMargin() {
  const els = paperEls();
  if (!els.commentMargin) return;
  syncPaperLayoutMetrics();

  const staleChecks = await Promise.all(
    paperState.comments.map(async (comment) => {
      const { start, end, charStart, charEnd } = commentAnchorMeta(comment);
      const current = await paperContentHash(start, end, charStart, charEnd);
      return [comment.id, comment.anchor?.content_hash && current !== comment.anchor.content_hash];
    })
  );
  const staleById = new Map(staleChecks);

  const comments = [...(paperState.comments || [])].sort(
    (a, b) => commentLinesFor(a).start - commentLinesFor(b).start
  );
  if (els.commentsCount) {
    els.commentsCount.textContent = String(comments.length);
    els.commentsCount.classList.toggle("is-zero", comments.length === 0);
  }

  const composeDraft = paperState.composeOpen
    ? els.commentMargin?.querySelector("[data-paper-compose-body]")?.value || ""
    : "";
  const replyDrafts = new Map();
  els.commentMargin?.querySelectorAll("[data-paper-thread-reply]").forEach((field) => {
    if (field.value) replyDrafts.set(field.getAttribute("data-paper-thread-reply"), field.value);
  });

  const parts = [];
  const proposal = paperState.collabProposal;
  for (const hunk of proposal?.hunks || []) {
    parts.push(paperProposalAnchorHtml(proposal, hunk));
  }
  if (paperState.composeOpen) parts.push(paperCommentComposeHtml());
  for (const comment of comments) {
    const expanded = comment.id === paperState.activeCommentId && !paperState.composeOpen;
    parts.push(
      paperCommentAnchorHtml(comment, {
        expanded,
        stale: Boolean(staleById.get(comment.id)),
      })
    );
  }
  els.commentMargin.innerHTML = parts.join("");
  if (composeDraft) {
    const field = els.commentMargin.querySelector("[data-paper-compose-body]");
    if (field) field.value = composeDraft;
  }
  replyDrafts.forEach((value, commentId) => {
    const field = els.commentMargin.querySelector(
      `[data-paper-thread-reply="${commentId}"]`
    );
    if (field) field.value = value;
  });
  layoutPaperCommentAnchors();
  bindPaperCommentMarginEvents();
}

function scrollPaperToComment(commentId) {
  const els = paperEls();
  const comment = paperState.comments.find((item) => item.id === commentId);
  if (!comment || !els.texScroll) return;
  const top = commentAnchorTop(comment);
  els.texScroll.scrollTop = Math.max(0, top - 48);
}

function focusPaperComment(commentId, { scroll = true } = {}) {
  if (!commentId) return;
  setPaperCommentsOpen(true);
  paperState.composeOpen = false;
  paperState.activeCommentId = commentId;
  const comment = paperState.comments.find((item) => item.id === commentId);
  if (comment) {
    const anchor = commentAnchorMeta(comment);
    selectPaperLines(anchor.start, anchor.end, anchor);
  }
  void renderPaperTexEditor().then(() => {
    if (scroll) scrollPaperToComment(commentId);
  });
}

function publishPaperComments(deletedIds = []) {
  paperCollab.publishComments({
    comments: paperState.comments,
    deleted_ids: deletedIds,
  });
}

async function applyRemotePaperComments(payload) {
  const incoming = Array.isArray(payload?.comments) ? payload.comments : [];
  let deletedIds = Array.isArray(payload?.deleted_ids) ? payload.deleted_ids : [];
  if (payload?.replace) {
    const incomingIds = new Set(incoming.map((item) => item.id));
    deletedIds = paperState.comments
      .map((item) => item.id)
      .filter((id) => id && !incomingIds.has(id));
  }
  if (!incoming.length && !deletedIds.length) return;
  const fingerprint = (list) =>
    JSON.stringify(
      [...(list || [])]
        .map((item) => [item.id, item.resolved, (item.thread || []).map((msg) => msg.id)])
        .sort()
    );
  if (!deletedIds.length && fingerprint(incoming) === fingerprint(paperState.comments)) return;
  const entry = activePaperEntry();
  const incomingIds = new Set(incoming.map((item) => item.id));
  const extras = paperState.comments.filter(
    (item) => item.id && !incomingIds.has(item.id) && !deletedIds.includes(item.id)
  );
  try {
    if (entry) {
      const data = await KoiApi.mergePaperComments(entry.project_id, entry.slug, {
        comments: incoming,
        deleted_ids: deletedIds,
      });
      if (!isActivePaper(projectId, slug)) return;
    paperState.comments = Array.isArray(data?.comments) ? data.comments : incoming;
    } else {
      paperState.comments = incoming;
    }
  } catch {
    paperState.comments = incoming;
  }
  await renderPaperCommentMargin();
  void renderPaperTexEditor();
  if (extras.length) publishPaperComments();
}

async function loadPaperComments(projectId, slug) {
  try {
    const data = await KoiApi.getPaperComments(projectId, slug);
    paperState.comments = Array.isArray(data?.comments) ? data.comments : [];
  } catch {
    if (!isActivePaper(projectId, slug)) return;
    paperState.comments = [];
  }
  await renderPaperCommentMargin();
}

async function loadPaperTex(projectId, slug, { force = false } = {}) {
  const key = paperViewerKey(projectId, slug);
  const shown = paperEls().texInput?.value ?? paperState.texText ?? "";
  if (
    !force &&
    paperState.lastTexKey === key &&
    paperEls().texInput &&
    !paperState.texDirty &&
    shown
  ) {
    await renderPaperTexEditor();
    return;
  }
  const text = await KoiApi.getPaperTex(projectId, slug);
  if (!isActivePaper(projectId, slug)) return;
  paperState.lastTexKey = key;
  setTexEditorContent(text, { markClean: true });
  await syncPaperTexRemoteMtime(projectId, slug);
  dismissPaperTexExternalChange();
}

async function loadPaperWorkspace(projectId, slug, { pdfExists = false, pdfStamp = "" } = {}) {
  const request = ++paperState.workspaceRequest;
  const els = paperEls();
  let texLoaded = false;
  try {
    await loadPaperTex(projectId, slug);
    texLoaded = true;
  } catch {
    if (request !== paperState.workspaceRequest || !isActivePaper(projectId, slug)) return;
    paperState.texText = "";
    paperState.texLines = [];
  }
  if (request !== paperState.workspaceRequest || !isActivePaper(projectId, slug)) return;
  await loadPaperComments(projectId, slug);
  if (request !== paperState.workspaceRequest || !isActivePaper(projectId, slug)) return;
  paperState.viewedSha = null;
  void loadPaperVersions(projectId, slug);
  if (texLoaded) {
    void ensurePaperCollab(projectId, slug);
  }

  if (pdfExists) {
    paperState.lastRemotePdfMtime = pdfStamp || null;
    showPaperPdf(projectId, slug, pdfStamp);
    els.frame?.classList.remove("hidden");
    els.pdfMissing?.classList.add("hidden");
  } else {
    paperState.lastRemotePdfMtime = null;
    paperPreview.clear();
    els.frame?.classList.add("hidden");
    if (els.pdfMissing) {
      els.pdfMissing.textContent = activePaperEntry()?.compileMessage || "PDF не собран — доступен только LaTeX.";
      els.pdfMissing.classList.remove("hidden");
    }
  }

  if (texLoaded || pdfExists) {
    setPaperViewerVisible({ split: true, empty: false });
  } else {
    setPaperViewerVisible({ split: false, empty: true });
  }

  if (paperState.pendingDeepLink?.range && paperState.pendingDeepLink.slug === slug) {
    const {range, revision} = paperState.pendingDeepLink;
    void revealPaperRange(range, revision);
  } else if (paperState.pendingDeepLink?.commentId) {
    focusPaperComment(paperState.pendingDeepLink.commentId);
  } else if (paperState.activeCommentId) {
    focusPaperComment(paperState.activeCommentId);
  }
  paperState.pendingDeepLink = null;
}

async function copyPaperCommentLink(commentId, triggerBtn = null) {
  const entry = activePaperEntry();
  const comment = paperState.comments.find((item) => item.id === commentId);
  if (!entry || !comment) return false;
  const text = paperCommentClipboardText(entry.project_id, entry.slug, comment);
  try {
    await navigator.clipboard.writeText(text);
    showPaperToast("Скопировано — вставьте агенту в Cursor");
    markPaperCopyButton(triggerBtn, true);
    return true;
  } catch {
    showPaperToast("Не удалось скопировать", { variant: "error" });
    return false;
  }
}

function openPaperCommentCompose() {
  if (!paperState.selectedLineStart) return;
  setPaperCommentsOpen(true);
  paperState.composeOpen = true;
  paperState.activeCommentId = null;
  updatePaperSelectionUi();
  void renderPaperTexEditor().then(() => {
    const start = paperState.selectedLineStart;
    if (start) scrollPaperToLine(start);
    paperEls().commentMargin?.querySelector("[data-paper-compose-body]")?.focus();
  });
}

function scrollPaperToLine(lineNo) {
  const els = paperEls();
  if (!els.texScroll) return;
  const top = measurePaperLineTop(lineNo);
  els.texScroll.scrollTop = Math.max(0, top - 48);
}

function closePaperCommentCompose() {
  paperState.composeOpen = false;
  updatePaperSelectionUi();
  void renderPaperCommentMargin();
}

async function savePaperComment() {
  const entry = activePaperEntry();
  const els = paperEls();
  const body = els.commentMargin
    ?.querySelector("[data-paper-compose-body]")
    ?.value?.trim();
  if (!entry || !body || !paperState.selectedLineStart) return;
  try {
    const payload = {
      line_start: paperState.selectedLineStart,
      line_end: paperState.selectedLineEnd || paperState.selectedLineStart,
      body,
      author: localUserName() || "reviewer",
    };
    if (paperState.selectedCharStart != null) payload.char_start = paperState.selectedCharStart;
    if (paperState.selectedCharEnd != null) payload.char_end = paperState.selectedCharEnd;
    if (paperState.selectedText) payload.selected_text = paperState.selectedText;
    const res = await KoiApi.createPaperComment(entry.project_id, entry.slug, payload);
    if (res?.comment) {
      paperState.comments.push(res.comment);
      paperState.activeCommentId = res.comment.id;
    }
    paperState.composeOpen = false;
    publishPaperComments();
    await renderPaperTexEditor();
    void copyPaperCommentLink(paperState.activeCommentId);
  } catch (err) {
    if (els.status) els.status.textContent = `Не удалось сохранить комментарий: ${err.message}`;
  }
}

function stopPaperCommentAgentPoll(commentId) {
  const timer = paperState.commentAgentTimers[commentId];
  if (timer) clearInterval(timer);
  delete paperState.commentAgentTimers[commentId];
}

async function finishPaperCommentAgent(commentId, res) {
  if (paperState.commentAgents[commentId] !== "running") return;
  paperState.commentAgents[commentId] = "finishing";
  stopPaperCommentAgentPoll(commentId);
  const entry = activePaperEntry();
  try {
    if (entry) {
      await loadPaperComments(entry.project_id, entry.slug);
      if (res?.status === "done") {
        const proposalEvent = await KoiApi.getPaperCollabProposal(entry.project_id, entry.slug);
        paperState.collabProposal = proposalEvent?.proposal || null;
        if (paperState.collabProposal) setPaperCommentsOpen(true);
        renderPaperCollabProposal();
        updatePaperSaveUi();
      }
    }
    if (entry) focusPaperComment(commentId, { scroll: false });
  } catch (err) {
    showPaperToast(err.message || "Не удалось обновить статью", { variant: "error" });
  } finally {
    delete paperState.commentAgents[commentId];
    void renderPaperCommentMargin();
  }
  if (res?.status === "done") showPaperToast("Агент ответил и предложил правку");
  else showPaperToast(res?.error || "Агент не смог поправить", { variant: "error" });
}

function pollPaperCommentAgent(commentId) {
  stopPaperCommentAgentPoll(commentId);
  paperState.commentAgentTimers[commentId] = setInterval(() => {
    const entry = activePaperEntry();
    if (!entry) {
      stopPaperCommentAgentPoll(commentId);
      return;
    }
    void KoiApi.paperCommentAgentStatus(entry.project_id, entry.slug, commentId)
      .then((res) => {
        if (!res || res.status === "running") return;
        void finishPaperCommentAgent(commentId, res);
      })
      .catch(() => {});
  }, 3000);
}

async function askPaperCommentAgent(commentId) {
  const entry = activePaperEntry();
  const comment = paperState.comments.find((item) => item.id === commentId);
  if (!entry || !comment || paperState.commentAgents[commentId] === "running") return;
  if (!(await savePaperTex({ quiet: true }))) return;
  paperState.commentAgents[commentId] = "running";
  void renderPaperCommentMargin();
  try {
    await KoiApi.askPaperCommentAgent(entry.project_id, entry.slug, commentId, {});
    showPaperToast("Агент правит по комментарию");
    pollPaperCommentAgent(commentId);
  } catch (err) {
    delete paperState.commentAgents[commentId];
    await renderPaperCommentMargin();
    showPaperToast(err.message || "Не удалось запустить агента", { variant: "error" });
  }
}

async function replyPaperComment(commentId) {
  const entry = activePaperEntry();
  const els = paperEls();
  const textarea = els.commentMargin?.querySelector(
    `[data-paper-thread-reply="${commentId}"]`
  );
  const body = textarea?.value?.trim();
  if (!entry || !body) return;
  try {
    const res = await KoiApi.replyPaperComment(entry.project_id, entry.slug, commentId, {
      body,
      author: localUserName() || "reviewer",
    });
    const comment = paperState.comments.find((item) => item.id === commentId);
    if (comment && res?.message) {
      comment.thread = [...(comment.thread || []), res.message];
    }
    if (textarea) textarea.value = "";
    publishPaperComments();
    await renderPaperCommentMargin();
  } catch (err) {
    if (els.status) els.status.textContent = `Не удалось отправить ответ: ${err.message}`;
  }
}

async function togglePaperCommentResolved(commentId, resolved) {
  const entry = activePaperEntry();
  try {
    const res = await KoiApi.resolvePaperComment(entry.project_id, entry.slug, commentId, resolved);
    const comment = paperState.comments.find((item) => item.id === commentId);
    if (comment && res?.comment) Object.assign(comment, res.comment);
    publishPaperComments();
    await renderPaperCommentMargin();
  } catch (err) {
    if (paperEls().status) paperEls().status.textContent = `Не удалось обновить комментарий: ${err.message}`;
  }
}

async function deletePaperComment(commentId) {
  const entry = activePaperEntry();
  if (!window.confirm("Удалить комментарий?")) return;
  try {
    await KoiApi.deletePaperComment(entry.project_id, entry.slug, commentId);
    paperState.comments = paperState.comments.filter((item) => item.id !== commentId);
    if (paperState.activeCommentId === commentId) paperState.activeCommentId = null;
    publishPaperComments([commentId]);
    await renderPaperTexEditor();
  } catch (err) {
    if (paperEls().status) paperEls().status.textContent = `Не удалось удалить: ${err.message}`;
  }
}

function capturePaperDeepLinkFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const slug = params.get("paper");
  const commentId = params.get("paper_comment");
  if (!slug) return;
  const revision = params.get("paper_rev");
  paperState.pendingDeepLink = {slug, projectId: params.get("project"), commentId,
    range: parsePaperRange(params.get("paper_range")), revision: /^[a-f0-9]{7,64}$/.test(revision || "") ? revision : null};
}

function maybeOpenPaperFromDeepLink() {
  if (!paperState.pendingDeepLink || !state.project) return;
  const ids = paperScopeProjectIds();
  const projectId = paperState.pendingDeepLink.projectId || ids[0];
  if (!ids.includes(projectId)) return;
  const slug = paperState.pendingDeepLink.slug;
  paperState.activeKey = `${projectId}:${slug}`;
  openPaperModal();
}

function showPaperPdf(projectId, slug, stamp) {
  const els = paperEls();
  const url = `${KoiApi.paperPdfUrl(projectId, slug)}#view=FitH`;
  void paperPreview.open(`${KoiApi.paperPdfUrl(projectId, slug)}?t=${encodeURIComponent(stamp || "")}`);
  els.frame.classList.remove("hidden");
  els.pdfMissing.classList.add("hidden");
  els.pdfLink.href = url;
  els.pdfLink.classList.remove("hidden");
}

function renderPaperState(st) {
  const els = paperEls();
  const entry = activePaperEntry();
  if (!entry || !els.modal) return;

  const projectId = entry.project_id;
  const slug = st.slug || entry.slug || "default";
  paperState.activeKey = paperTabKey({ ...entry, slug });
  if (els.title) els.title.textContent = entry.title || state.project.title;

  const running = st.state === "running";
  void paperFiles.show({ ...entry, ...st }, state.project?.title);
  els.generate.disabled = running;
  els.generate.classList.toggle("hidden", st.pdf_exists || running);

  if (running) {
    const step = isInboxAgentMode()
      ? "Paper Inbox пишет статью…"
      : "Генерация статьи…";
    showPaperLoader(step);
    setPaperViewerVisible({ split: false, empty: false });
    els.status.textContent = "";
  } else {
    hidePaperLoader();
    if (st.pdf_exists || st.tex_exists) {
      void loadPaperWorkspace(projectId, slug, {
        pdfExists: Boolean(st.pdf_exists),
        pdfStamp: st.pdf_mtime,
      });
    } else {
      setPaperViewerVisible({ split: false, empty: true });
      els.pdfLink.classList.add("hidden");
    }
  }

  if (!running && st.state === "error") {
    const hint = st.log_tail ? ` · ${String(st.log_tail).split("\n")[0]}` : "";
    els.status.textContent = `Ошибка: ${st.error || "не удалось сгенерировать статью"}${hint}`;
    els.empty.textContent = "Статья не сгенерирована — попробуйте ещё раз.";
    setPaperViewerVisible({ split: false, empty: true });
  } else if (!running && st.state === "done" && st.pdf_exists) {
    els.status.textContent = "";
  } else if (!running) {
    els.status.textContent = "";
    if (st.tex_exists && !st.pdf_exists) {
      els.empty.textContent =
        entry.description ||
        "PDF не найден — откройте main.tex или положите paper.pdf в папку статьи.";
    } else if (!st.pdf_exists && !st.tex_exists) {
      els.empty.textContent = entry.description || "Статья ещё не генерировалась.";
      setPaperViewerVisible({ split: false, empty: true });
    }
  }
}

async function refreshPaperStatus({ quiet = false } = {}) {
  const entry = activePaperEntry();
  if (!entry) return;
  if (!quiet) {
    const cached = paperState.papers.find((paper) => paperTabKey(paper) === paperTabKey(entry));
    if (cached) renderPaperFromEntry(cached);
  }
  try {
    const st = await KoiApi.getPaperStatus(entry.project_id, entry.slug);
    if (!isActivePaper(entry.project_id, entry.slug)) return;
    const idx = paperState.papers.findIndex((paper) => paperTabKey(paper) === paperTabKey(entry));
    if (idx >= 0) {
      paperState.papers[idx] = { ...paperState.papers[idx], ...st, project_id: entry.project_id };
    }
    renderPaperTabs();
    renderPaperState(st);
    const modalOpen = !paperEls().modal?.classList.contains("hidden");
    if (st.state === "running" && modalOpen) {
      if (!paperState.pollTimer) {
        paperState.pollTimer = setInterval(() => {
          void refreshPaperStatus({ quiet: true });
        }, 4000);
      }
    } else {
      stopPaperPolling();
    }
  } catch (err) {
    if (!isActivePaper(entry.project_id, entry.slug)) return;
    stopPaperPolling();
    hidePaperLoader();
    const els = paperEls();
    if (els.status) els.status.textContent = `Ошибка статуса: ${err.message}`;
  }
}

async function createNeuripsDraft(projectId, title, requestId) {
  const entry = await KoiApi.createPaperDraft(projectId, title, requestId);
  try {
    const pdf = await KoiApi.compilePaper(projectId, entry.slug);
    return { ...entry, ...pdf, pdf_exists: true, project_id: projectId };
  } catch (err) {
    const compileMessage = paperCompileMessage(err).slice(0, 240);
    showPaperToast(compileMessage, { variant: "error" });
    return { ...entry, project_id: projectId, compileMessage };
  }
}

async function createPaperTemplate() {
  const scope = paperState.listRequest;
  const projectId = activePaperEntry()?.project_id || paperScopeProjectIds()[0];
  const els = paperEls();
  if (!projectId || els.generate.disabled) return;
  els.generate.disabled = true;
  els.status.textContent = "";
  showPaperLoader("Создание шаблона NeurIPS…");
  try {
    const title = state.lab?.projectsById?.[projectId]?.title || state.project.title;
    const paper = await createNeuripsDraft(projectId, title, crypto.randomUUID());
    if (scope !== paperState.listRequest || !isPaperModalOpen()) return;
    paperState.papers.push(paper);
    activatePaperTab(paperTabKey(paper));
  } catch (err) {
    if (scope !== paperState.listRequest || !isPaperModalOpen()) return;
    hidePaperLoader();
    els.status.textContent = `Не удалось создать шаблон: ${err.message}`;
    els.generate.disabled = false;
  }
}

function openPaperModal() {
  if (!state.project) return;
  const els = paperEls();
  setPaperPaneFlag("is-git-open", window.innerWidth > 720);
  paperState.lastRemotePdfMtime = null;
  paperPreview.clear();
  paperState.papers = [];
  paperState.lastTexKey = null;
  renderPaperTabs();
  showEmptyPaper();
  setPaperViewerVisible({});
  els.generate.disabled = true;
  document.getElementById("paper-new-tab").disabled = true;
  showPaperLoader("Загрузка статей…");
  void refreshAppSettings().then(() => {
    if (isInboxAgentMode() && !isPaperInboxConfigured() && appSettings.paper_inbox_bootstrap_prompt) {
      lastPaperInboxMessage = appSettings.paper_inbox_bootstrap_prompt;
    }
    updatePaperInboxNotice();
  });
  showModal("paper-modal");
  const loading = loadProjectPapers();
  const request = paperState.listRequest;
  return loading
    .then(() => {
      if (request !== paperState.listRequest || !isPaperModalOpen()) return;
      hidePaperLoader();
      document.getElementById("paper-new-tab").disabled = !paperScopeProjectIds().length;
      renderPaperTabs();
      renderPaperFromEntry(activePaperEntry());
      return refreshPaperStatus({ quiet: true });
    })
    .catch((err) => {
      if (request !== paperState.listRequest || !isPaperModalOpen()) return;
      hidePaperLoader();
      const statusEl = paperEls().status;
      if (statusEl) statusEl.textContent = `Не удалось загрузить статьи: ${err.message}`;
    });
}

async function openActiveProjectCanvas() {
  const projectId = isCompositeView() ? primaryMemberProjectId() : state.project?.id;
  if (!projectId) {
    setStatus("Выберите дерево, чтобы открыть холст");
    return;
  }
  const title = state.lab?.projectsById?.[projectId]?.title || state.project?.title || projectId;
  try {
    const { openProjectCanvas } = await import("./project-canvas.js");
    openProjectCanvas(projectId, title);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function initPaper() {
  bindPaperTabs();
  bindNewPaperTab();
  bindPaperResizers(document.getElementById("paper-split"));
  capturePaperDeepLinkFromUrl();
  bindPaperTexEditor();
  document.getElementById("btn-paper")?.addEventListener("click", openPaperModal);
  document.getElementById("btn-paper-generate")?.addEventListener("click", () => {
    void createPaperTemplate();
  });
  bindPaperSelectionActions({
    input: paperEls().texInput, mirror: paperEls().texMirror,
    menu: document.getElementById("paper-selection-actions"),
    getSelection: () => {
      const entry = activePaperEntry();
      if (!isPaperModalOpen() || !entry || paperState.collabProposal ||
          (!paperState.viewedSha && paperState.lastTexKey !== paperTabKey(entry))) return null;
      return parseTexareaSelection(paperEls().texInput);
    },
    chatAvailable: () => mainConversations?.contextScope?.kind === "paper",
    onChat: addPaperSelectionToChat,
    onComment: selection => { applyPaperTextSelection(selection); openPaperCommentCompose(); },
  });
  document.getElementById("agent-chat-log")?.addEventListener("click", event => {
    const link = event.target.closest("a[data-paper-source-link]");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const params = new URL(link.href).searchParams;
    if (!isActivePaper(params.get("project"), params.get("paper"))) return;
    event.preventDefault();
    void revealPaperRange(parsePaperRange(params.get("paper_range")), params.get("paper_rev"));
  });
  for (const button of paperEls().split.querySelectorAll("[data-paper-pane]")) {
    button.addEventListener("click", () => togglePaperPane(button.dataset.paperPane));
  }
  document.getElementById("btn-paper-tex-save")?.addEventListener("click", () => {
    void savePaperTex();
  });
  document.getElementById("btn-paper-tex-compile")?.addEventListener("click", () => {
    void compilePaperPdf();
  });
  document.getElementById("btn-paper-tex-reload")?.addEventListener("click", () => {
    void (async () => {
      if (paperState.pendingRemoteTexMtime != null) {
        paperState.lastRemoteTexMtime = paperState.pendingRemoteTexMtime;
      }
      await reloadPaperTexFromDisk();
    })();
  });
  document.getElementById("btn-paper-tex-keep-local")?.addEventListener("click", () => {
    if (paperState.pendingRemoteTexMtime != null) {
      paperState.lastRemoteTexMtime = paperState.pendingRemoteTexMtime;
    }
    dismissPaperTexExternalChange();
  });
  paperEls().versions?.addEventListener("click", (event) => {
    if (event.target.closest("[data-paper-version-pull]")) {
      event.preventDefault();
      event.stopPropagation();
      void pullPaperVersions();
      return;
    }
    const btn = event.target.closest("[data-paper-version]");
    if (!btn) return;
    void showPaperVersion(btn.dataset.paperVersion);
  });
  paperEls().versionPush?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void pushPaperVersions();
  });
  document.getElementById("paper-inbox-message-copy")?.addEventListener("click", () => {
    void copyPaperInboxBootstrap(document.getElementById("paper-inbox-message-status"));
  });
  document.getElementById("paper-inbox-mark-configured")?.addEventListener("click", () => {
    void markPaperInboxConfigured().then((ok) => {
      const status = document.getElementById("paper-inbox-message-status");
      if (ok && status) status.textContent = "Paper Inbox отмечен как настроенный.";
    });
  });

}

function initKnowledge() {
  document.getElementById("btn-knowledge")?.addEventListener("click", openKnowledgeModal);
  document.getElementById("knowledge-back")?.addEventListener("click", () => {
    knowledgeState.docPath = null;
    void loadKnowledgeTab();
  });
}

async function init() {
  initKanbanHeaderPopovers();
  const hubMode = isHubMode();
  if (!hubMode) await initAppVariant(KoiApi, async () => {
    if (activeVoiceRecording) throw new Error("Завершите запись голоса и повторите попытку.");
    if (state.reportDirty && !(await saveCardReport())) throw new Error("Сохраните отчёт и повторите попытку.");
    if (paperState.texDirty && !(await savePaperTex())) throw new Error("Сохраните статью и повторите попытку.");
    if (document.querySelector('.modal:not(.hidden)')) throw new Error("Закройте открытое окно и повторите попытку.");
    preserveVariantDrafts({ main: mainConversations, card: cardConversations });
  }, {
    refresh: async () => {
      await restoreArchivedTrees();
      settingsGrouped = await KoiApi.listProjectsGrouped();
    },
    groups: () => sidebarGroups(settingsGrouped).map(group => ({
      title: group.title || "Без программы",
      trees: programLayoutItems(group, hiddenCompositeMemberIds({groups: [group]})).map(tree => ({
        ...tree, archived: isTreeArchived(tree.id),
      })),
    })),
    archive: setTreeArchived,
  });
  initImageLightbox();
  if (!hubMode) {
    initKnowledge();
    document.getElementById("btn-project-canvas")?.addEventListener("click", openActiveProjectCanvas);
    initPaper();
  }
  initTaglineRotation();
  if (!hubMode) {
    initSync();
    initProjectDiscoveryPoll();
    void pollAgentEdits();
    initSettings();
    initAgentChat();
    initVoiceInput();
  } else {
    applyHubReadonlyChrome();
  }
  if (!hubMode) bindCardLiveModal(cardLiveUi);
  document.querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", () => {
      if (el.dataset.close === "card-report-modal") {
        void closeReportModal();
        return;
      }
      if (el.dataset.close === "paper-modal") {
        if (paperState.texDirty && !window.confirm("Есть несохранённые изменения в main.tex. Закрыть без сохранения?")) {
          return;
        }
        stopPaperPollingAll();
      }
      hideModal(el.dataset.close);
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (e.defaultPrevented || document.getElementById("paper-add-dialog")?.open) return;
      if (isPaperModalOpen() && e.target.closest?.("#agent-chat-panel")) return;
      if (document.getElementById("app-variant-dialog")?.open) return;
      if (document.querySelector("#kanban-board .kb-menu:popover-open")) return;
      if (document.getElementById("tag-settings-dialog")?.open) return;
      if (document.getElementById("glossary-dialog")?.open) return;
      if (document.activeElement?.classList.contains("inline-edit-field")) return;
      const deleteConfirmModal = document.getElementById("delete-node-confirm-modal");
      if (deleteConfirmModal && !deleteConfirmModal.classList.contains("hidden")) {
        closeDeleteNodeConfirm(false);
        return;
      }
      const reportModal = document.getElementById("card-report-modal");
      if (!reportModal.classList.contains("hidden")) {
        void closeReportModal();
        return;
      }
      const paperModal = document.getElementById("paper-modal");
      if (paperModal && !paperModal.classList.contains("hidden")) {
        if (paperState.texDirty && !window.confirm("Есть несохранённые изменения в main.tex. Закрыть без сохранения?")) {
          return;
        }
        hideModal("paper-modal");
        stopPaperPollingAll();
        return;
      }
      if (activeKnowledgeEditor && !document.getElementById("knowledge-modal").classList.contains("hidden")) {
        document.getElementById("document-close").click();
        return;
      }
      if (!document.getElementById("method-questions-modal").classList.contains("hidden")) {
        hideModal("method-questions-modal");
        return;
      }
      hideModal("create-project-modal");
      hideModal("node-modal");
      hideModal("kanban-modal");
      hideModal("card-live-modal");
      hideModal("knowledge-modal");
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      const paperModal = document.getElementById("paper-modal");
      const paperOpen = paperModal && !paperModal.classList.contains("hidden");
      if (paperOpen && paperState.texDirty) {
        e.preventDefault();
        void savePaperTex();
        return;
      }
      if (document.activeElement?.closest(".report-document")) {
        e.preventDefault();
        void saveCardReport();
      }
    }
  });
  document.getElementById("card-report-save").addEventListener("click", () => {
    void saveCardReport(true);
  });
  document.getElementById("report-agent-open").onclick = () => openReportInterview("");
  document.getElementById("report-agent-fab").onclick = () => openReportInterview("");
  attachReportChatResize(document.getElementById("report-interview"));
  document.getElementById("report-agent-close").onclick = () => {
    document.getElementById("report-interview").hidden = true;
    document.getElementById("report-agent-fab").setAttribute("aria-expanded", "false");
    document.getElementById("report-agent-fab").focus();
  };
  document.getElementById("report-interview-form").onsubmit = sendReportInterview;
  document.getElementById("report-interview-tab-activity")?.addEventListener("click", () => showReportInterviewTab(document.getElementById("report-interview-activity").classList.contains("hidden") ? "activity" : "chat"));
  document.getElementById("report-interview-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  });
  document.getElementById("card-report-editor").addEventListener("input", () => {
    state.reportDirty = true;
    scheduleReportPreview();
  });

  if (!hubMode) setupInlineEdits();
  document.getElementById("add-child-form").addEventListener("submit", onAddChildSubmit);
  document.getElementById("btn-delete-node").addEventListener("click", onDeleteNode);
  document.getElementById("delete-node-confirm-input")?.addEventListener("input", syncDeleteNodeConfirmInput);
  document.getElementById("delete-node-confirm-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!_deleteNodeConfirm) return;
    const typed = document.getElementById("delete-node-confirm-input")?.value.trim() || "";
    if (typed !== _deleteNodeConfirm.phrase) {
      syncDeleteNodeConfirmInput();
      return;
    }
    closeDeleteNodeConfirm(true);
  });
  document.getElementById("btn-add-method")?.addEventListener("click", (e) => {
    e.preventDefault();
    const node = state.project?.nodes?.find((n) => n.id === state.activeNodeId);
    if (node) openAddChildModal(node);
  });
  document.getElementById("btn-toggle-rq-edit")?.addEventListener("click", () => {
    toggleMethodQuestionsEdit();
  });
  document.getElementById("btn-save-rq")?.addEventListener("click", () => {
    void saveMethodQuestions();
  });
  initProjectsSidebar();
  initCreateProjectModal();
  initMindmapResizeObserver();
  initViewControls();

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(scheduleMindmapRender, 120);
  });

  try {
    state.meta = await KoiApi.meta();
    let requestedProjectId = new URLSearchParams(window.location.search).get("project");
    if (hubMode) {
      requestedProjectId = await resolveHubProjectId();
    }
    await loadLab();
    const preferred = resolvePreferredProjectId(
      requestedProjectId,
      state.lab.grouped,
      state.lab.projectsById
    );
    if (!preferred) {
      setStatus(
        hubMode
          ? "Не удалось загрузить снимок проекта"
          : "Нет обнаруженных проектов (ищем tree/*/koi-structure/)",
        true
      );
      return;
    }
    state.project = state.lab.projectsById[preferred];
    if (!state.project) {
      state.project = isCompositeVirtualId(preferred)
        ? await KoiApi.getComposite(preferred.slice("composite:".length))
        : await KoiApi.getProject(preferred);
      state.lab.projectsById[preferred] = state.project;
    }
    syncLabProject(state.project);
    const list = await loadProjectList(preferred);
    if (!list.length) {
      setStatus("Нет обнаруженных проектов (ищем tree/*/koi-structure/)", true);
      return;
    }
    setActiveProjectInList(preferred);
    const requestedBranch = resolveRequestedBranchId(
      requestedProjectId,
      state.lab.grouped
    );
    if (requestedBranch) {
      setLiteratureBranchId(requestedBranch);
    } else if (!isCompositeVirtualId(preferred)) {
      setLiteratureBranchId(preferred);
    } else {
      setLiteratureBranchId(null);
    }
    const mode = getViewMode();
    renderLabMindmap({
      fitLab: mode === "chief",
      fitProgram: mode === "teamlead",
      flyToProjectId: mode === "researcher" ? preferred : null,
    });
    updatePaperReviewLink();
    updateAgentChatScope();
    void refreshAgentChat();
    maybeOpenPaperFromDeepLink();
    const cardParams = new URLSearchParams(location.search);
    if (cardParams.get("knowledge") === "1") {
      await openKnowledgeModal();
      if (cardParams.has("path")) await openKnowledgeDocumentPage(requestedProjectId, cardParams.get("path"), false);
      if (cardParams.has("discuss")) void openKnowledgeChat({projectId: requestedProjectId, path: cardParams.get("discuss")});
    }
    if (cardParams.has("canvas")) await openActiveProjectCanvas();
    if (cardParams.has("card")) await openChatCard(cardParams);
    else if (cardParams.has("board")) {
      const board = getBoard(state.project, cardParams.get("board"));
      const node = state.project?.nodes.find(n => n.id === board?.owner_node_id);
      if (node) openKanbanModal(node);
    }
  } catch (err) {
    console.error("ResearcherOS init failed:", err);
    setStatus(
      hubMode
        ? `Hub: ${err.message}`
        : `Не удалось загрузить: ${err.message}. Проверьте API на ${KoiApi.baseUrl?.() ?? "порту 8010"} (scripts/koi-serve.sh start).`,
      true
    );
  }
}

Promise.resolve(window.researchOSOnboardingReady).then((ready) => {
  if (ready === false) return;
  return init();
}).catch((err) => {
  console.error(err);
  setStatus(`Ошибка UI: ${err.message}`, true);
});


// ResearcherOS, Figma 1586:30055. Composite fills flattened to sRGB.
const TAG_COLOR_PALETTE = [
  "#e24849", "#e75100", "#ab6f00", "#7e8600", "#5d9700", "#00c600",
  "#00b460", "#0ba99a", "#0fa2ba", "#6762ff", "#b63aff", "#ca0062",
];

function defaultTagColor(tag) {
  return TAG_COLOR_PALETTE[cardTagHue(tag) % TAG_COLOR_PALETTE.length];
}

function tagSortMode(root, redraw) {
  const button = root.querySelector(".kb-direction");
  button.onclick = () => {
    button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
    redraw();
  };
  const reverse = button.getAttribute("aria-pressed") === "true";
  return root.querySelector("select").value === "az" ? (reverse ? "za" : "az") : (reverse ? "new" : "old");
}

function tagOrder(mode, a, b, order) {
  if (mode === "old" || mode === "new") return (order.indexOf(a) - order.indexOf(b)) * (mode === "old" ? 1 : -1);
  return a.localeCompare(b, "ru") * (mode === "za" ? -1 : 1);
}

function confirmTagDeletion(name) {
  const dialog = document.getElementById("tag-delete-confirm");
  document.getElementById("tag-delete-title").textContent = `Удалить тег «${name}»?`;
  return new Promise(resolve => {
    const finish = accepted => { dialog.close(); resolve(accepted); };
    document.getElementById("tag-delete-cancel").onclick = () => finish(false);
    document.getElementById("tag-delete-accept").onclick = () => finish(true);
    dialog.oncancel = event => { event.preventDefault(); finish(false); };
    dialog.showModal();
    document.getElementById("tag-delete-cancel").focus();
  });
}

async function openTagSettings(board) {
  const dialog = document.getElementById("tag-settings-dialog");
  const list = document.getElementById("tag-settings-list");
  const palette = document.getElementById("tag-settings-palette");
  const nameInput = document.getElementById("tag-settings-name");
  const status = document.getElementById("tag-settings-error");
  const form = document.getElementById("tag-settings-form");
  const deleteButton = document.getElementById("tag-settings-delete");
  deleteButton.disabled = true;
  deleteButton.onclick = null;
  const projectId = boardWriteProjectId(board);
  if (!projectId || isHubMode() || dialog.open) return;
  list.innerHTML = palette.innerHTML = "";
  nameInput.value = "";
  nameInput.disabled = true;
  status.textContent = "";
  form.onsubmit = event => event.preventDefault();
  nameInput.oninput = nameInput.onblur = null;
  dialog.oncancel = null;
  document.getElementById("tag-settings-cancel").onclick = () => dialog.close();
  const catalog = document.getElementById("kb-catalog");
  const find = catalog.querySelector("input");
  const create = catalog.querySelector("button");
  find.value = "";
  find.disabled = create.disabled = true;
  form.hidden = true;
  dialog.showModal();
  try {
    const project = await KoiApi.getProject(projectId);
    if (!dialog.open) return;
    const tags = [...new Map([...(project.card_tags || []),
      ...Object.values(project.boards || {}).flatMap(b => (b.cards || []).flatMap(c => c.tags || []))]
      .map(t => [t.toLowerCase(), t])).values()];
    const entries = tags.map(tag => ({name: tag, savedName: tag,
      count: Object.values(project.boards || {}).reduce((n, b) => n + (b.cards || []).filter(c => (c.tags || []).some(t => t.toLowerCase() === tag.toLowerCase())).length, 0),
      color: project.card_tag_colors?.[tag.toLowerCase()] || defaultTagColor(tag), dirty: false}));
    const heading = document.getElementById("kb-tag-heading");
    const submit = document.getElementById("kb-submit");
    const cancel = document.getElementById("kb-dismiss");
    const preview = document.getElementById("kb-preview");
    find.disabled = create.disabled = false;
    const picker = document.getElementById("kb-color");
    const hex = document.getElementById("kb-hex");
    find.value = "";
    let selected = entries[0];
    let timer;
    let saving = null;
    let deleting = false;
    // Keep controls mounted during autosave: replacing them between pointerdown
    // and click drops the user's next selection and keyboard focus.
    const paintList = () => {
      preview.textContent = selected?.name || "Название тега";
      preview.style.cssText = selected?.color ? `--tag-color:${selected.color}` : `--tag-h:${cardTagHue(selected?.name || "")}`;
      if (!list.childElementCount) {
        list.innerHTML = entries.map((entry, index) => `<div class="kb-tag-row"><button type="button" class="tag-settings-item card-tag--hue" data-index="${index}">
          <span class="tag-settings-label"></span><span class="tag-settings-count"></span></button>
          <button type="button" class="kb-pencil" aria-label="Редактировать"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 12-12 4 4-12 12H4Z M13 7l4 4"/></svg></button>
          <button type="button" class="kb-trash" aria-label="Удалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg></button></div>`).join("");
        list.querySelectorAll("[data-index]").forEach(btn => btn.onclick = () => {
          if (deleting) return;
          selected = entries[Number(btn.dataset.index)];
          form.hidden = false;
          populate();
          void flush();
        });
      }
      const mode = tagSortMode(catalog, paintList);
      const ordered = [...entries].sort((a,b) => tagOrder(mode, a.name, b.name, tags));
      list.querySelectorAll("[data-index]").forEach((btn, index) => {
        const entry = entries[index];
        const row = btn.parentElement;
        row.hidden = !entry.name.toLowerCase().includes(find.value.trim().toLowerCase());
        row.style.order = ordered.indexOf(entry);
        const edit = row.querySelector(".kb-pencil");
        const remove = row.querySelector(".kb-trash");
        edit.setAttribute("aria-label", "Редактировать " + entry.name);
        remove.setAttribute("aria-label", "Удалить " + entry.name);
        edit.onclick = () => { btn.click(); nameInput.focus(); };
        remove.onclick = () => {
          if (deleting) return;
          selected = entry;
          form.hidden = true;
          populate();
          void deleteButton.onclick();
        };
        btn.style.cssText = `--tag-h:${cardTagHue(entry.savedName)}${entry.color ? `;--tag-color:${entry.color}` : ""}`;
        btn.setAttribute("aria-pressed", String(entry === selected));
        btn.querySelector(".tag-settings-label").textContent = entry.name;
        const count = btn.querySelector(".tag-settings-count");
        count.textContent = entry.count;
        count.setAttribute("title", `Карточек с тегом: ${entry.count}`);
        count.setAttribute("aria-label", `Карточек с тегом: ${entry.count}`);
      });
    };
    catalog.oninput = paintList;
    create.onclick = () => {
      if (deleting) return;
      selected = {name:find.value.trim(), savedName:null, color:defaultTagColor(find.value.trim())};
      form.hidden = false;
      populate();
      nameInput.focus();
    };
    cancel.onclick = () => { form.hidden = true; find.focus(); };
    const createTag = async () => {
      const {tag,error} = validateCardTagName(nameInput.value);
      if (error) { status.textContent = error; return; }
      const color = selected.color;
      submit.disabled = true;
      try {
        await flush();
        await KoiApi.createCardTag(projectId, {name:tag, color});
        tags.push(tag);
        selected = {name:tag, savedName:tag, count:0, color};
        entries.push(selected);
        find.value = "";
        list.innerHTML = "";
        form.hidden = true;
        populate();
        state.project = await reloadProjectView();
        syncLabProject(state.project);
        rerenderKanbanAfterFilters(state.project.boards?.[board.id] || board);
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = false; }
    };
    picker.onchange = hex.onchange = event => {
      if (!selected || deleting) return;
      const color = event.target.value.trim();
      if (!/^#[a-f0-9]{6}$/i.test(color)) { status.textContent = "Введите цвет в формате #RRGGBB"; return; }
      selected.color = color.toLowerCase();
      selected.dirty = true;
      selected.error = null;
      paintPalette();
      paintList();
      void flush();
    };
    const paintPalette = () => {
      picker.disabled = hex.disabled = deleting || !selected;
      hex.value = picker.value = selected?.color || defaultTagColor(selected?.name || "");
      if (!palette.childElementCount) {
        palette.innerHTML = TAG_COLOR_PALETTE.map(color =>
          `<button type="button" class="tag-color-swatch" style="--swatch:${color}" data-color="${color}" aria-label="${color}" title="${color}"></button>`).join("");
        palette.querySelectorAll("button").forEach(btn => btn.onclick = () => {
          if (deleting || !selected) return;
          selected.color = btn.dataset.color;
          selected.dirty = true;
          selected.error = null;
          paintPalette();
          paintList();
          void flush();
        });
      }
      palette.querySelectorAll("button").forEach(btn => {
        btn.disabled = deleting || !selected;
        const active = btn.dataset.color === selected?.color;
        btn.setAttribute("aria-pressed", String(active));
        btn.textContent = active ? "✓" : "";
      });
    };
    const populate = () => {
      const creating = selected?.savedName === null;
      heading.textContent = creating ? "Новый тег" : "Редактировать тег";
      submit.textContent = creating ? "Сохранить" : "Готово";
      cancel.hidden = !creating;
      nameInput.disabled = deleting || !selected;
      deleteButton.disabled = deleting || !selected;
      nameInput.value = selected?.name || "";
      status.textContent = selected?.error || (selected ? "" : "Тегов пока нет");
      paintList();
      paintPalette();
    };
    const flush = async () => {
      clearTimeout(timer);
      if (saving) { await saving; return flush(); }
      const entry = entries.find(e => e.dirty && !e.error && !e.removing);
      if (!entry) return true;
      const name = entry.name.trim();
      if (!CARD_TAG_NAME_RE.test(name)) {
        entry.error = "Используйте латинские буквы, цифры, дефис или подчёркивание.";
        if (entry === selected) status.textContent = entry.error;
        return flush();
      }
      const oldName = entry.savedName, oldKey = oldName.toLowerCase();
      const color = entry.color || defaultTagColor(oldName);
      const draftName = entry.name, draftColor = entry.color;
      if (entry === selected) status.textContent = "Сохранение…";
      saving = (async () => {
        try {
          await KoiApi.updateCardTag(projectId, oldName, {name, color});
          tags[tags.indexOf(oldName)] = name;
          entry.savedName = name;
          entry.dirty = entry.name !== draftName || entry.color !== draftColor;
          if (!entry.dirty) { entry.name = name; entry.color = color; }
          state.kanbanSelectedTags = (state.kanbanSelectedTags || []).map(t => t === oldKey ? name.toLowerCase() : t);
          saveKanbanSelectedTags(state.project.id, board.id, state.kanbanSelectedTags);
          state.project = await reloadProjectView();
          syncLabProject(state.project);
          rerenderKanbanAfterFilters(state.project.boards?.[board.id] || board);
          if (entry === selected) status.textContent = entry.dirty ? "Сохранение…" : "Сохранено";
          paintList();
          paintPalette();
          return true;
        } catch (err) {
          // A failed draft must not block edits to other tags. A new edit retries it.
          if (entry.name === draftName && entry.color === draftColor) entry.error = err.message;
          if (entry === selected) status.textContent = err.message;
          return false;
        }
      })();
      await saving;
      saving = null;
      return flush();
    };
    deleteButton.onclick = async () => {
      if (deleting || !selected) return;
      const entry = selected;
      if (!await confirmTagDeletion(entry.name)) return;
      deleting = true;
      entry.removing = true;
      populate();
      clearTimeout(timer);
      // Finish an in-flight rename before deleting its persisted name.
      entry.dirty = false;
      try {
        if (saving) await saving;
        entry.dirty = false;
        await KoiApi.deleteCardTag(projectId, entry.savedName);
        const index = entries.indexOf(entry);
        entries.splice(index, 1);
        tags.splice(tags.indexOf(entry.savedName),1);
        selected = entries[Math.min(index, entries.length - 1)];
        list.innerHTML = "";
        state.kanbanSelectedTags = (state.kanbanSelectedTags || []).filter(t => t !== entry.savedName.toLowerCase());
        saveKanbanSelectedTags(state.project.id, board.id, state.kanbanSelectedTags);
        state.project = await reloadProjectView();
        syncLabProject(state.project);
        rerenderKanbanAfterFilters(state.project.boards?.[board.id] || board);
      } catch (err) {
        if (selected) selected.error = err.message;
      } finally {
        deleting = false;
        entry.removing = false;
        populate();
        form.hidden = true;
        if (selected) find.focus();
        else document.getElementById("tag-settings-cancel").focus();
      }
    };
    populate();
    nameInput.oninput = () => {
      if (deleting || !selected) return;
      selected.name = nameInput.value;
      if (selected.savedName === null && !selected.dirty) {
        selected.color = defaultTagColor(selected.name.trim());
        paintPalette();
        paintList();
        return;
      }
      selected.dirty = true;
      selected.error = null;
      paintList();
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 450);
    };
    nameInput.onblur = () => void flush();
    form.onsubmit = async event => {
      event.preventDefault();
      if (selected?.savedName === null) return createTag();
      if (await flush() && !selected?.error) form.hidden = true;
    };
    const close = async () => { if (deleting) return; if (await flush()) dialog.close(); };
    document.getElementById("tag-settings-cancel").onclick = close;
    dialog.oncancel = event => { event.preventDefault(); void close(); };
  } catch (err) { status.textContent = err.message; }
}

// Global vocabulary remains reachable without opening a tree.
const globalGlossaryButton = document.getElementById("global-glossary-settings");
if (globalGlossaryButton) {
  globalGlossaryButton.hidden = isHubMode();
  globalGlossaryButton.onclick = () => void openGlossary();
}
