import { KoiApi } from "./api.js";
import { renderMarkdown } from "./markdown.js";
import { ReportEditor } from "./report-editor.js";

export function mountKnowledgeEditor(host, project, initialPath, { close, renamed, documentUrl, openDocument }) {
  let path = initialPath;
  const editable = /^knowledge\/[^/]+\.md$/.test(path) && path.toLowerCase() !== "knowledge/hypotheses.md";
  const title = host.querySelector("#document-title");
  const status = host.querySelector("#document-status");
  const closeButton = host.querySelector("#document-close");
  const discard = host.querySelector("#document-discard");
  const previousBlocks = host.querySelector("#document-blocks");
  const blocks = previousBlocks.cloneNode(false);
  previousBlocks.replaceWith(blocks);
  const listeners = new AbortController();
  closeButton.focus();
  discard.hidden = true;
  title.readOnly = true;
  blocks.replaceChildren();
  let savedText;
  let editor;
  let timer;
  let pending;

  function filename() { return path.split("/").at(-1); }
  function nextName() { return title.value.trim() + ".md"; }
  function dirty() {
    return editable && editor && (filename() !== nextName() || editor.getValue() !== savedText);
  }
  function relativePath(href) {
    const parts = path.split("/").slice(0, -1);
    for (const part of href.split(/[?#]/)[0].split("/")) {
      if (part === "..") parts.pop();
      else if (part && part !== ".") parts.push(part);
    }
    return parts.join("/");
  }
  function hookLinks(host) {
    for (const link of host.querySelectorAll("a[href]")) {
      const href = link.getAttribute("href");
      if (/^(?:[a-z]+:|\/\/|#)/i.test(href)) continue;
      const resolved = relativePath(href);
      if (!resolved.endsWith(".md")) continue;
      link.href = documentUrl(resolved).href;
      link.dataset.documentPath = resolved;
    }
  }
  async function flush() {
    clearTimeout(timer);
    if (pending) return pending;
    pending = (async () => {
      while (dirty()) {
        if (!title.value.trim()) throw new Error("Введите название документа.");
        const name = nextName();
        const content = editor.getValue();
        status.textContent = "Сохраняем…";
        const result = await KoiApi.saveKnowledgeDocument(project, filename(), {
          name, content, previous_content: savedText,
        });
        savedText = content;
        if (path !== result.path) {
          path = result.path;
          renamed(path);
        }
      }
      discard.hidden = true;
      if (editable && editor) status.textContent = "Сохранено";
      return true;
    })().catch(error => {
      status.textContent = error.message;
      discard.hidden = false;
      return false;
    }).finally(() => { pending = null; });
    return pending;
  }
  function scheduleSave() {
    status.textContent = "Есть изменения";
    clearTimeout(timer);
    timer = setTimeout(flush, 700);
  }
  async function leave(target) {
    if (await flush()) location.assign(target);
  }
  function requestClose() {
    void flush().then(ok => { if (ok && !listeners.signal.aborted) close(); });
  }
  closeButton.onclick = requestClose;
  host.querySelector(".modal-backdrop").onclick = requestClose;
  blocks.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === "_blank") return;
    if (link.dataset.documentPath) {
      event.preventDefault();
      void openDocument(link.dataset.documentPath);
    } else if (dirty() && /^(https?:)/.test(link.protocol)) {
      event.preventDefault();
      void leave(link.href);
    }
  }, {signal: listeners.signal});
  discard.onclick = () => {
    if (pending || !window.confirm("Выйти из документа и потерять несохранённые правки?")) return;
    clearTimeout(timer);
    window.removeEventListener("beforeunload", warnBeforeUnload);
    close();
  };
  function warnBeforeUnload(event) {
    if (dirty()) { event.preventDefault(); event.returnValue = ""; }
  }
  window.addEventListener("beforeunload", warnBeforeUnload, {signal: listeners.signal});
  host.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      void flush();
    }
  }, {signal: listeners.signal});

  async function open() {
    title.value = filename().replace(/\.md$/i, "");

    status.textContent = "Загрузка…";
    if (path.startsWith("pages/") || path.endsWith(".html")) {
      const frame = document.createElement("iframe");
      frame.className = "knowledge-html";
      frame.setAttribute("sandbox", "allow-scripts");
      if (path.startsWith("pages/")) {
        const summary = await KoiApi.getKnowledgeSummary(project);
        if (listeners.signal.aborted) return;
        const page = summary.pages.find(item => item.path === path);
        if (!page) throw new Error("Документ не найден");
        title.value = page.title;
        frame.src = KoiApi.pageFileUrl(project, page.id, path.split("/").slice(2).join("/"));
      } else {
        const html = await KoiApi.getKnowledgeFile(project, path);
        if (listeners.signal.aborted) return;
        title.value = filename().replace(/\.html$/, "");
        const heading = html.match(/^\s*<h1>([^<]+)<\/h1>/i);
        const content = heading?.[1].trim() === title.value ? html.slice(heading[0].length) : html;
        const defaults = "<style>:where(body){margin:0;font:16px/1.6 system-ui,sans-serif}</style>";
        frame.srcdoc = content.replace(/^(\s*<!doctype[^>]*>)?/i, "$&" + defaults);
      }
      frame.title = title.value;
      host.querySelector(".report-toc").hidden = true;
      blocks.append(frame);
      status.textContent = "Только чтение";
      return;
    }
    savedText = await KoiApi.getKnowledgeFile(project, path);
    if (listeners.signal.aborted) return;
    editor = new ReportEditor(blocks, {
      readOnly: !editable,
      toc: host.querySelector(".report-toc"),
      render: source => renderMarkdown(source, {
        collapsibleSections: false,
        assetUrlFn: href => KoiApi.knowledgeAssetUrl(project, relativePath(href)),
      }),
      hookLinks,
      onChange: scheduleSave,
    });
    editor.setValue(savedText);
    title.readOnly = !editable;
    title.oninput = scheduleSave;
    title.onkeydown = event => {
      if (event.key === "Enter") {
        event.preventDefault();
        title.blur();
        blocks.querySelector(".report-block,button")?.focus();
      }
    };
    status.textContent = "";
    if (editable && !savedText) editor.startParagraph();
  }
  open().catch(error => { if (!listeners.signal.aborted) status.textContent = error.message; });
  return {
    flush,
    async syncAgent(locked) {
      if (!editor || dirty() || blocks.querySelector(".report-block-input")) return;
      const readOnly = !editable || locked;
      const repaint = editor.readOnly !== readOnly;
      title.readOnly = editor.readOnly = readOnly;
      if (repaint) editor.paint();
      status.textContent = locked ? "Агент работает · только просмотр" : "";
      const text = await KoiApi.getKnowledgeFile(project, path);
      if (listeners.signal.aborted || dirty() || text === savedText || blocks.querySelector(".report-block-input")) return;
      savedText = text;
      editor.setValue(text);
    },
    dispose() {
      clearTimeout(timer);
      listeners.abort();
      blocks.querySelector(".knowledge-html")?.remove();
      editor?.dispose();
    },
  };
}
