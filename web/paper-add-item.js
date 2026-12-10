// Keep a partially completed upload in the dialog so retrying only sends the remaining files.
export function bindPaperAddDialog({ getDestination, add, refresh }) {
  const dialog = document.getElementById("paper-add-dialog");
  const form = document.getElementById("paper-add-form");
  const { action: mode, folder, itemName, uploads, content } = form.elements;
  const submit = form.querySelector("[type=submit]");
  const status = document.getElementById("paper-add-status");
  let destination, pending = [], completed = [], busy = false;

  function updateFields() {
    const upload = mode.value === "upload";
    itemName.closest("label").hidden = upload;
    itemName.required = !upload;
    itemName.placeholder = mode.value === "folder" ? "sections" : "introduction.tex";
    uploads.closest("label").hidden = !upload;
    uploads.required = upload;
    content.closest("label").hidden = mode.value !== "file";
    submit.textContent = { file: "Создать файл", folder: "Создать папку", upload: "Загрузить файлы" }[mode.value];
    status.textContent = "";
  }

  document.getElementById("paper-add-item").addEventListener("click", () => {
    destination = getDestination();
    if (!destination.paper) return;
    form.reset();
    pending = [];
    completed = [];
    folder.replaceChildren(new Option("Корень статьи", ""),
      ...destination.folders.map(path => new Option(path, path)));
    folder.value = destination.folder;
    updateFields();
    dialog.showModal();
    itemName.focus();
  });
  for (const radio of mode) radio.addEventListener("change", updateFields);
  uploads.addEventListener("change", () => {
    pending = Array.from(uploads.files);
    status.textContent = "";
  });
  const cancel = document.getElementById("paper-add-cancel");
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    if (completed.length) void refresh(destination, completed.splice(0));
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const uploading = mode.value === "upload";
    const target = folder.value;
    const items = uploading ? pending : [mode.value === "file"
      ? new File([content.value], itemName.value) : { name: itemName.value }];
    if (!items.length) return;
    if (mode.value === "file" && !/\.(tex|bib|cls|sty)$/i.test(itemName.value)) {
      status.textContent = "Для текстового файла выберите расширение .tex, .bib, .cls или .sty.";
      itemName.focus();
      return;
    }
    busy = true;
    const inputs = Array.from(form.elements);
    inputs.forEach(el => { el.disabled = true; });
    try {
      while (items.length) {
        const item = items[0];
        status.textContent = `Добавляем ${item.name}…`;
        const data = new FormData();
        data.append("folder", target);
        data.append("name", item.name);
        if (item instanceof File) data.append("file", item);
        const { path } = await add(destination.paper.project_id, destination.paper.slug, data);
        completed.push({ path, folder: !(item instanceof File) });
        items.shift();
      }
      dialog.close();
    } catch (error) {
      const saved = completed.length ? `Уже добавлено: ${completed.map(item => item.path).join(", ")}. ` : "";
      status.textContent = saved + error.message;
    } finally {
      busy = false;
      inputs.forEach(el => { el.disabled = false; });
    }
  });
}
