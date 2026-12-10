// A completed selection belongs to the source editor until focus moves into its actions.
export function bindPaperSelectionActions({ input, menu, mirror, getSelection, onChat, onComment, chatAvailable }) {
  let pointer = null;
  let shift = false;
  let timer;
  const hide = () => {
    clearTimeout(timer);
    if (menu.matches(":popover-open")) menu.hidePopover();
  };
  function show() {
    if (document.activeElement !== input || pointer !== null || shift) return;
    const sel = getSelection();
    if (!sel || !input.getClientRects().length) return hide();
    const backwards = input.selectionDirection === "backward";
    const line = backwards ? sel.lineStart : sel.lineEnd;
    const column = backwards ? sel.charStart : sel.charEnd;
    const node = mirror.querySelector(`[data-line="${line}"]`)?.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) return hide();
    const caret = document.createRange();
    caret.setStart(node, Math.min(column, node.length));
    caret.collapse(true);
    const anchor = caret.getBoundingClientRect();
    const viewport = input.closest(".paper-tex-scroll").getBoundingClientRect();
    if (!anchor.height || anchor.bottom < viewport.top || anchor.top > viewport.bottom) return hide();
    for (const action of menu.querySelectorAll("[data-paper-chat]")) action.hidden = !chatAvailable();
    menu.showPopover();
    const box = menu.getBoundingClientRect();
    const above = anchor.top - box.height - 6;
    const below = anchor.bottom + 6;
    const preferAbove = backwards || below + box.height > Math.min(innerHeight, viewport.bottom);
    const y = preferAbove && above >= 4 ? above : below;
    menu.style.top = Math.max(4, Math.min(y, innerHeight - box.height - 4)) + "px";
    const left = Math.max(viewport.left + 2, Math.min(anchor.left - box.width / 2, viewport.right - box.width - 2));
    menu.style.left = Math.max(4, Math.min(left, innerWidth - box.width - 4)) + "px";
  }
  function settle() {
    clearTimeout(timer);
    if (!shift && pointer === null && document.activeElement === input) timer = setTimeout(show, 140);
  }
  input.addEventListener("pointerdown", event => { pointer = event.pointerId; hide(); });
  window.addEventListener("pointerup", event => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    settle();
  }, true);
  window.addEventListener("pointercancel", event => {
    if (event.pointerId === pointer) { pointer = null; hide(); }
  }, true);
  input.addEventListener("keydown", event => {
    if (event.key === "Tab" && !event.shiftKey && menu.matches(":popover-open")) {
      event.preventDefault();
      menu.querySelector("button:not([hidden]):not(:disabled)")?.focus();
      return;
    }
    if (event.key === "Escape" && menu.matches(":popover-open")) {
      event.preventDefault(); event.stopPropagation();
    }
    shift = event.shiftKey;
    hide();
  });
  input.addEventListener("keyup", event => {
    shift = event.shiftKey;
    if (event.key !== "Escape") settle();
  });
  input.addEventListener("select", settle);
  input.addEventListener("selectionchange", settle);
  input.addEventListener("input", hide);
  window.addEventListener("resize", hide);
  input.closest(".paper-tex-scroll").addEventListener("scroll", hide);
  window.addEventListener("blur", () => { pointer = null; shift = false; hide(); });
  document.addEventListener("focusin", event => {
    if (event.target !== input && !menu.contains(event.target)) { shift = false; hide(); }
  });
  document.addEventListener("pointerdown", event => {
    if (!menu.contains(event.target) && event.target !== input) hide();
  }, true);
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault(); event.stopPropagation();
      input.focus({preventScroll: true}); hide();
    }
  });
  menu.addEventListener("click", event => {
    const button = event.target.closest("button");
    const sel = getSelection();
    hide();
    if (!button || !sel) return;
    if (button.dataset.paperChat) onChat(sel, button.dataset.paperChat);
    else onComment(sel);
  });
}

// Columns in URLs are zero-based UTF-16 offsets, matching textarea selection positions.
export function paperSourceReference(entry, selection, revision) {
  const { lineStart, lineEnd, charStart, charEnd } = selection;
  const label = lineStart === lineEnd ? `main.tex · L${lineStart}` : `main.tex · L${lineStart}–${lineEnd}`;
  const params = new URLSearchParams({ project: entry.project_id, paper: entry.slug,
    paper_range: [lineStart, charStart, lineEnd, charEnd].join("-") });
  if (revision) params.set("paper_rev", revision);
  return `[${label}](?${params})`;
}

export function parsePaperRange(value) {
  if (!/^\d{1,9}-\d{1,9}-\d{1,9}-\d{1,9}$/.test(value || "")) return null;
  const [lineStart, charStart, lineEnd, charEnd] = value.split("-").map(Number);
  return lineStart > 0 && lineEnd >= lineStart && (lineEnd > lineStart || charEnd > charStart)
    ? {lineStart, charStart, lineEnd, charEnd} : null;
}

export function formatPaperReferences(text, escapeHtml) {
  const pattern = /\[(main\.tex · L\d+(?:–\d+)?)\]\(\?(project=[^\s()&]+&paper=[^\s()&]+&paper_range=[\d-]+(?:&paper_rev=[\da-f]{7,64})?)\)/g;
  let html = "", from = 0;
  for (const match of text.matchAll(pattern)) {
    const params = new URLSearchParams(match[2]);
    if (!parsePaperRange(params.get("paper_range"))) continue;
    if (new URLSearchParams(location.search).has("desktop")) params.set("desktop", "1");
    html += escapeHtml(text.slice(from, match.index));
    html += `<a data-paper-source-link href="?${escapeHtml(params.toString())}">${escapeHtml(match[1])}</a>`;
    from = match.index + match[0].length;
  }
  return html + escapeHtml(text.slice(from));
}
