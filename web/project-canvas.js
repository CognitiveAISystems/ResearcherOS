import { KoiApi } from "./api.js";

export function openProjectCanvas(projectId, title) {
  if (document.querySelector(".project-canvas")) return;
  const dialog = document.createElement("dialog");
  dialog.className = "project-canvas workspace-section";
  dialog.setAttribute("aria-labelledby", "project-canvas-title");
  dialog.innerHTML = `
    <header class="project-canvas__toolbar">
      <h2 id="project-canvas-title"></h2>
      <span role="status">Загрузка холста…</span>
    </header>
    <iframe title="Редактор Excalidraw" aria-label="Редактор Excalidraw" sandbox="allow-scripts allow-downloads"></iframe>
  `;
  dialog.querySelector("h2").textContent = `Холст · ${title}`;
  const status = dialog.querySelector('[role="status"]');
  const frame = dialog.querySelector("iframe");
  let loaded = false;
  let dirty = false;
  let saving = false;
  let revision;
  let timeout;
  let autosaveTimer;

  function scheduleSave() {
    clearTimeout(autosaveTimer);
    if (!dirty || saving || revision === undefined) return;
    autosaveTimer = setTimeout(startSave, 700);
  }

  function startSave() {
    if (!dirty || saving || revision === undefined) return;
    saving = true;
    status.textContent = "Сохранение…";
    frame.contentWindow.postMessage({ type: "canvas-save" }, "*");
    timeout = setTimeout(() => {
      saving = false;
      status.textContent = "Редактор не ответил. Изменения не сохранены.";
    }, 5000);
  }

  const beforeUnload = (event) => {
    event.preventDefault();
    event.returnValue = true;
  };

  function setDirty(value) {
    dirty = value;
    if (value) window.addEventListener("beforeunload", beforeUnload);
    else window.removeEventListener("beforeunload", beforeUnload);
  }

  function mayClose() {
    if (dirty && !saving) startSave();
    return !saving && !dirty;
  }

  const receive = async (event) => {
    if (event.source !== frame.contentWindow || event.origin !== "null") return;
    const message = event.data;
    if (message?.type === "canvas-load" && !loaded) {
      loaded = true;
      try {
        const stored = await KoiApi.getCanvas(projectId);
        revision = stored.revision;
        const scene = stored.scene === null ? null : JSON.parse(stored.scene);
        frame.contentWindow?.postMessage({
          type: "canvas-init",
          scene,
          theme: document.documentElement.dataset.theme,
        }, "*");
      } catch (error) {
        clearTimeout(timeout);
        status.textContent = `Не удалось открыть холст. ${error.message}`;
      }
    } else if (message?.type === "canvas-ready" && revision !== undefined) {
      clearTimeout(timeout);
      status.textContent = "";
      scheduleSave();
    } else if (message?.type === "canvas-dirty") {
      setDirty(Boolean(message.dirty));
      if (dirty && !saving) status.textContent = "Есть несохранённые изменения";
      if (dirty) scheduleSave();
      else clearTimeout(autosaveTimer);
    } else if (message?.type === "canvas-snapshot" && saving && typeof message.scene === "string") {
      clearTimeout(timeout);
      let saved = false;
      try {
        const result = await KoiApi.saveCanvas(projectId, revision, message.scene);
        revision = result.revision;
        saved = true;
        frame.contentWindow?.postMessage({ type: "canvas-saved", version: message.version }, "*");
        status.textContent = "Сохранено";
      } catch (error) {
        status.textContent = error.message;
      } finally {
        saving = false;
        if (saved && dirty) scheduleSave();
      }
    } else if (message?.type === "canvas-error") {
      clearTimeout(timeout);
      status.textContent = "Не удалось загрузить редактор Excalidraw";
    }
  };

  window.addEventListener("message", receive);
  dialog.addEventListener("cancel", (event) => {
    if (!mayClose()) event.preventDefault();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (mayClose()) dialog.close();
    }
  });
  dialog.addEventListener("close", () => {
    clearTimeout(timeout);
    clearTimeout(autosaveTimer);
    window.removeEventListener("message", receive);
    setDirty(false);
    dialog.remove();
    document.dispatchEvent(new CustomEvent("researchos:section-closed"));
  });
  dialog.requestSectionClose = () => {
    if (!mayClose()) return false;
    dialog.close();
    return true;
  };
  frame.src = "./excalidraw-frame.html";
  timeout = setTimeout(() => {
    status.textContent = "Редактор загружается дольше обычного";
  }, 12000);
  const host = document.querySelector(".canvas-wrap");
  if (!host) throw new Error("Рабочая область холста недоступна");
  host.append(dialog);
  // Non-modal: the agent chat remains interactive beside the canvas.
  dialog.show();
}
