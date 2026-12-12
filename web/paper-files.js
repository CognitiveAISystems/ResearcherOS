import { bindPaperAddDialog } from "./paper-add-item.js";

// Auxiliary files have their own preview. The live main.tex editor keeps its draft and selection.
export function createPaperFiles(api, onMainCreated) {
  const list = document.getElementById("paper-files-list");
  const tabs = document.getElementById("paper-file-tabs");
  const pane = tabs.closest(".paper-pane");
  const preview = document.getElementById("paper-source-preview");
  let entry, scope, current, opened;
  let directories = [], targetFolder = "", rootLabel = "", treeRequest = 0;
  const addButton = document.getElementById("paper-add-item");

  function button(path, label) {
    const el = document.createElement("button");
    el.type = "button";
    el.dataset.file = path;
    el.disabled = !entry.tex_exists;
    el.title = path;
    el.textContent = label;
    el.setAttribute("aria-pressed", String(path === current));
    return el;
  }

  function setFolder(path) {
    targetFolder = path;
    addButton.title = path ? `Добавить в ${path}` : "Добавить в корень статьи";
    for (const directory of list.querySelectorAll("details")) {
      directory.classList.toggle("is-destination", directory.dataset.folder === path);
    }
  }

  function renderTabs() {
    tabs.replaceChildren(...opened.map(path => {
      const tab = document.createElement("span");
      tab.className = "paper-file-tab";
      const file = button(path, path.split("/").pop());
      tab.append(file);
      if (opened.length > 1 || path !== "main.tex") {
        const close = document.createElement("button");
        close.type = "button";
        close.dataset.closeFile = path;
        close.setAttribute("aria-label", `Закрыть вкладку ${path}`);
        close.title = close.getAttribute("aria-label");
        close.textContent = "×";
        tab.append(close);
      }
      return tab;
    }));
    if (!opened.length) tabs.textContent = "LaTeX";
    for (const el of list.querySelectorAll("[data-file]")) {
      el.setAttribute("aria-pressed", String(el.dataset.file === current));
    }
  }

  async function select(path) {
    if (!entry?.tex_exists) return;
    const active = entry;
    current = path;
    if (!opened.includes(path)) opened.push(path);
    renderTabs();
    const tabBounds = tabs.querySelector("[aria-pressed=true]").parentElement.getBoundingClientRect();
    const stripBounds = tabs.getBoundingClientRect();
    if (tabBounds.right > stripBounds.right) tabs.scrollLeft += tabBounds.right - stripBounds.right;
    else if (tabBounds.left < stripBounds.left) tabs.scrollLeft += tabBounds.left - stripBounds.left;
    const auxiliary = path !== "main.tex";
    pane.classList.toggle("is-file-preview", auxiliary);
    preview.replaceChildren();
    preview.scrollTop = 0;
    if (!auxiliary) {
      document.getElementById("paper-tex-input").focus({ preventScroll: true });
      return;
    }
    const url = api.paperFileUrl(entry.project_id, entry.slug, path);
    if (/\.(png|jpe?g|webp)$/i.test(path)) {
      const img = new Image();
      img.alt = path;
      img.onerror = () => { if (preview.contains(img)) preview.textContent = "Не удалось загрузить изображение."; };
      img.src = url;
      preview.append(img);
      return;
    }
    preview.textContent = "Загрузка…";
    try {
      const response = await fetch(url);
      if (!response.ok) throw Error();
      const content = await response.text();
      if (active !== entry || current !== path) return;
      const lines = document.createElement("ol");
      lines.className = "paper-source-lines";
      for (const line of content.split(/\r?\n/)) {
        const row = document.createElement("li");
        row.textContent = line;
        lines.append(row);
      }
      preview.replaceChildren(lines);
    } catch {
      if (active === entry && current === path) preview.textContent = "Не удалось открыть файл.";
    }
  }

  for (const container of [list, tabs]) {
    container.addEventListener("click", event => {
      const close = event.target.closest("[data-close-file]");
      if (close) {
        const index = opened.indexOf(close.dataset.closeFile);
        opened.splice(index, 1);
        if (current === close.dataset.closeFile) {
          const next = opened[index] || opened.at(-1) || (entry.tex_exists && "main.tex");
          if (next) void select(next);
          else {
            current = "";
            pane.classList.remove("is-file-preview");
            preview.replaceChildren();
            renderTabs();
            addButton.focus({ preventScroll: true });
          }
        } else {
          renderTabs();
        }
        tabs.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
        return;
      }
      const directory = event.target.closest("summary")?.parentElement;
      if (container === list && directory) setFolder(directory.dataset.folder || "");
      const file = event.target.closest("[data-file]");
      if (file) {
        setFolder(file.dataset.file.split("/").slice(0, -1).join("/"));
        void select(file.dataset.file);
        if (container === tabs) tabs.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
      }
    });
  }

  function renderList(files, expand = []) {
    const root = document.createElement("details");
    root.open = true;
    const title = document.createElement("summary");
    title.textContent = rootLabel;
    root.append(title);
    const folders = new Map([["", root]]);
    for (const path of directories) {
      const parts = path.split("/");
      const folder = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = parts.pop();
      folder.dataset.folder = path;
      folder.open = expand.includes(path);
      folder.append(summary);
      folders.get(parts.join("/")).append(folder);
      folders.set(path, folder);
    }
    for (const path of files) {
      const parts = path.split("/");
      const name = parts.pop();
      const parent = folders.get(parts.join("/"));
      if (parent) parent.append(button(path, name));
    }
    list.replaceChildren(root);
    setFolder(targetFolder);
  }

  async function refresh(expand = []) {
    const paper = entry;
    const request = ++treeRequest;
    const data = await api.getPaperFiles(paper.project_id, paper.slug);
    if (entry !== paper || request !== treeRequest) return false;
    const folders = new Set(data.folders);
    for (const path of data.files) {
      let folder = path;
      while (folder.includes("/")) {
        folder = folder.slice(0, folder.lastIndexOf("/"));
        folders.add(folder);
      }
    }
    directories = [...folders].sort();
    renderList(data.files, expand);
    return true;
  }

  bindPaperAddDialog({
    getDestination: () => ({ paper: entry, folders: directories, folder: targetFolder }),
    add: api.addPaperItem,
    async refresh(destination, items) {
      if (destination.paper !== entry) return;
      try {
        if (!entry.tex_exists && items.some(item => !item.folder && item.path === "main.tex")) {
          await onMainCreated();
          return;
        }
        const last = items.at(-1);
        const parts = last.path.split("/");
        if (!last.folder) parts.pop();
        targetFolder = parts.join("/");
        const expand = [...list.querySelectorAll("details[open][data-folder]")].map(el => el.dataset.folder);
        parts.forEach((_, i) => expand.push(parts.slice(0, i + 1).join("/")));
        if (!await refresh(expand)) return;
        list.closest("details").open = true;
        if (!last.folder) void select(last.path);
      } catch (error) {
        if (destination.paper === entry) list.append("Не удалось обновить список: " + error.message);
      }
    },
  });

  async function show(paper, treeLabel) {
    const key = paper ? [paper.project_id, paper.slug, paper.tex_exists].join(":") : "";
    if (paper && scope === key) return;
    entry = paper;
    scope = key;
    current = paper?.tex_exists ? "main.tex" : "";
    opened = current ? [current] : [];
    pane.classList.remove("is-file-preview");
    preview.replaceChildren();
    rootLabel = paper?.title || treeLabel || "Статья";
    targetFolder = "";
    directories = [];
    addButton.disabled = !paper;
    renderList(opened);
    renderTabs();
    if (!paper) return;
    try {
      await refresh();
    } catch {
      if (entry === paper) list.append("Не удалось загрузить список файлов.");
    }
  }
  return { show, select };
}
