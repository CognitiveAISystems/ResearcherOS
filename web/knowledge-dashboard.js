function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function action(label, run) {
  const button = element("button", "btn", label);
  button.type = "button";
  button.addEventListener("click", run);
  return button;
}

function section(title) {
  const node = element("section");
  const header = element("header", "knowledge-heading");
  header.append(element("h3", "", title));
  node.append(header);
  return { node, header };
}

export function mountKnowledgeDashboard(body, summary, { newQuestions = new Set(), upload, createBlank, deleteDocument, openDocument, discuss, hookLinks }) {
  const view = element("div", "knowledge-overview");
  const docs = section("Документация");
  const input = element("input");
  input.type = "file";
  input.setAttribute("aria-label", "Добавить документ Markdown, HTML или TXT");
  input.accept = ".md,.markdown,.txt,.html,.htm";
  input.hidden = true;
  const dialog = element("dialog", "widgets-dialog knowledge-add-dialog");
  dialog.setAttribute("aria-labelledby", "knowledge-add-heading");
  const add = action("", () => {
    choose();
    (body.closest("#knowledge-modal") || view).append(dialog);
    dialog.showModal();
  });
  add.className = "knowledge-tile knowledge-add";
  add.setAttribute("aria-label", "Добавить файл");
  add.setAttribute("aria-haspopup", "dialog");
  add.title = "Добавить файл";
  add.append(element("span", "", "+"));
  const heading = element("h2", "", "Добавить файл");
  heading.id = "knowledge-add-heading";
  const controls = element("div", "knowledge-add-controls");
  const status = element("p", "knowledge-status");
  status.setAttribute("role", "status");
  const cancel = action("×", () => dialog.close());
  cancel.className = "modal-close";
  cancel.setAttribute("aria-label", "Закрыть");
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", event => {
    if (saving || event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.append(heading, controls, input, status, cancel);
  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape") event.stopPropagation();
  });
  let saving = false;
  dialog.addEventListener("cancel", event => {
    if (saving) event.preventDefault();
  });
  async function save(file) {
    if (saving) return;
    saving = true;
    controls.inert = true;
    cancel.disabled = true;
    status.textContent = "Добавляем файл…";
    try {
      const result = file ? await upload(file) : await createBlank();
      dialog.close();
      if (!view.isConnected) return;
      openDocument(result.path);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      input.value = "";
      saving = false;
      controls.inert = false;
      cancel.disabled = false;
    }
  }
  input.onchange = () => { if (input.files[0]) void save(input.files[0]); };
  function choose() {
    status.textContent = "";
    heading.textContent = "Добавить файл";
    const choices = [
      ["Загрузить файл", "M12 16V3m-5 5 5-5 5 5 M4 15v5h16v-5", () => input.click()],
      ["Создать пустой файл", "M6 3h8l4 4v14H6z M14 3v5h4", () => save(null)]
    ];
    controls.replaceChildren(...choices.map(([label, path, run]) => {
      const button = action(label, run);
      button.className = "report-block-menu-item";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const line = document.createElementNS(svg.namespaceURI, "path");
      line.setAttribute("d", path);
      svg.append(line);
      button.prepend(svg);
      return button;
    }));
  }
  const shelf = element("div", "knowledge-shelf");
  shelf.id = "knowledge-document-shelf";
  const previousShelf = body.querySelector(".knowledge-shelf");
  let rowLimit = previousShelf?.dataset.project === summary.project_id
    ? Number(previousShelf.dataset.rowLimit) : 0;
  shelf.dataset.project = summary.project_id;
  shelf.append(add);
  const deleteStatus = element("p", "knowledge-status");
  deleteStatus.setAttribute("role", "status");
  for (const doc of summary.docs || []) {
    const link = element("a", "knowledge-tile");
    link.href = doc.path;
    link.dataset.knowledgePath = doc.path;
    link.append(element("span", "knowledge-file-mark", doc.generated ? "Сводка" : doc.path.endsWith(".html") ? "HTML" : "Документ"),
      element("strong", "", doc.title), element("span", "knowledge-excerpt", doc.summary));
    if (doc.generated || !deleteDocument) {
      shelf.append(link);
      continue;
    }
    const item = element("div", "knowledge-document-card");
    const remove = action("", async () => {
      if (!window.confirm(`Удалить документ «${doc.name}»?`)) return;
      remove.disabled = true;
      deleteStatus.textContent = "";
      try {
        await deleteDocument(doc.name);
        const next = item.nextElementSibling?.querySelector("a") || add;
        item.remove();
        updateShelf();
        next.focus();
      } catch (error) {
        remove.disabled = false;
        deleteStatus.textContent = error.message;
      }
    });
    remove.className = "knowledge-document-delete";
    remove.title = `Удалить документ «${doc.name}»`;
    remove.setAttribute("aria-label", remove.title);
    remove.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>';
    item.append(link, remove);
    shelf.append(item);
  }
  for (const page of summary.pages || []) {
    const button = action("", () => openDocument(page.path));
    button.className = "knowledge-tile";
    button.append(element("span", "knowledge-file-mark", "HTML"), element("strong", "", page.title));
    shelf.append(button);
  }
  const controlsRow = element("div", "knowledge-shelf-actions");
  const expand = action("Развернуть", () => {
    rowLimit += 2;
    updateShelf();
    if (expand.hidden) collapse.focus();
  });
  const collapse = action("Свернуть", () => {
    rowLimit = 0;
    updateShelf();
    expand.focus();
  });
  for (const button of [collapse, expand]) button.setAttribute("aria-controls", shelf.id);
  controlsRow.append(collapse, expand);
  docs.node.append(shelf, controlsRow, deleteStatus);

  function updateShelf() {
    const expanded = rowLimit > 0;
    shelf.classList.toggle("is-expanded", expanded);
    shelf.dataset.rowLimit = String(rowLimit);
    const columns = expanded ? getComputedStyle(shelf).gridTemplateColumns.trim().split(/\s+/).length : 1;
    const limit = expanded ? rowLimit * columns : Infinity;
    Array.from(shelf.children).forEach((tile, index) => { tile.hidden = index >= limit; });
    expand.textContent = expanded ? "Развернуть ещё" : "Развернуть";
    expand.hidden = expanded && limit >= shelf.childElementCount;
    collapse.hidden = !expanded;
    expand.setAttribute("aria-expanded", String(expanded));
    collapse.setAttribute("aria-expanded", String(expanded));
    controlsRow.hidden = !expanded && shelf.scrollWidth <= shelf.clientWidth;
  }

  const findings = section("Выводы по исследовательским вопросам");
  const rows = summary.findings ?? (summary.hypotheses || []).flatMap(h =>
    (h.insights || []).map(ins => ({ ...ins, cause_title: h.title })));
  const ordered = newQuestions.size
    ? [...rows].sort((a, b) => Number(newQuestions.has(b.id)) - Number(newQuestions.has(a.id)))
    : rows;
  const filter = element("select", "knowledge-filter");
  filter.setAttribute("aria-label", "Фильтр выводов по степени уверенности");
  for (const [value, label] of [["all", "Все выводы"], ["definite", "Определённые"], ["tentative", "Предварительные"]]) {
    filter.add(new Option(label, value));
  }
  if (rows.length) findings.header.append(filter);
  const list = element("div", "knowledge-findings");
  function renderRows() {
    list.replaceChildren();
    for (const ins of ordered) {
      if (filter.value !== "all" && ins.certainty !== filter.value) continue;
      const card = element("article", "knowledge-finding");
      const head = element("div", "knowledge-question");
      if (newQuestions.has(ins.id)) {
        card.classList.add("is-new");
        const badge = element("span", "knowledge-new");
        badge.append(element("span", "ru", "Новое"), element("span", "en", "New"));
        head.append(badge);
      }
      head.append(element("h4", "", ins.question));
      if (ins.importance) {
        const rating = element("span", "knowledge-rating", "★ " + ins.importance + "/5");
        rating.title = "Важность вывода";
        rating.setAttribute("aria-label", "Важность " + ins.importance + " из 5");
        head.append(rating);
      }
      const meta = element("footer");
      meta.append(element("span", "", [ins.cause_title, ins.method_title].filter(Boolean).join(" › ")));
      meta.append(action("Обсудить", () => discuss({ question: ins.question, path: ins.report })));
      card.append(head, element("p", "", ins.narrative || ins.answer), meta);
      list.append(card);
    }
    if (!list.children.length) {
      list.append(element("p", "knowledge-empty", rows.length ? "Выводов с такой степенью уверенности пока нет." : "Выводы появятся здесь после разбора завершённых экспериментов."));
      if (rows.length) list.append(action("Сбросить фильтр", () => { filter.value = "all"; renderRows(); }));
    }
    hookLinks(list);
  }
  filter.onchange = renderRows;
  renderRows();
  findings.node.append(list);
  view.append(docs.node, findings.node);
  body.replaceChildren(view);
  updateShelf();
  new ResizeObserver(updateShelf).observe(shelf);
  hookLinks(shelf);
  body.scrollTop = 0;
}
