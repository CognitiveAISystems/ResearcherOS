import { KoiApi } from "./api.js";

function readSnapshot(frame, savedVersion) {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => {
      port1.close();
      reject(new Error("Редактор не ответил."));
    }, 5000);
    port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      port1.close();
      resolve(data);
    };
    frame.contentWindow.postMessage({ type: "canvas-save", savedVersion }, "*", [port2]);
  });
}

export function openProjectCanvas(projectId, title) {
  if (document.querySelector(".project-canvas")) return;
  const workspace = document.querySelector("#workspace.unified-navigation");
  const dialog = document.createElement("dialog");
  dialog.className = "project-canvas";
  dialog.dataset.projectId = projectId;
  dialog.setAttribute("aria-labelledby", "project-canvas-title");
  dialog.innerHTML = `
    <header class="project-canvas__toolbar">
      <h2 id="project-canvas-title"></h2>
      <button type="button" class="btn" hidden>В чат</button>
      <img class="project-canvas__loader" src="./icons/onboarding-circle.svg" alt="" />
      <span role="status">Загрузка холста…</span>
    </header>
    <iframe title="Редактор Excalidraw" aria-label="Редактор Excalidraw" sandbox="allow-scripts allow-downloads"></iframe>
    <dialog class="tag-settings-dialog tag-delete-confirm" aria-labelledby="canvas-leave-title" aria-describedby="canvas-leave-error">
      <h2 id="canvas-leave-title">Сохранить изменения холста?</h2>
      <p id="canvas-leave-error"></p>
      <form method="dialog"><div class="tag-delete-actions">
        <button type="submit" class="btn" value="discard">Не сохранять</button>
        <button type="submit" class="btn btn-primary" value="save" autofocus>Сохранить</button>
      </div></form>
    </dialog>
  `;
  dialog.querySelector("h2").textContent = `Холст · ${title}`;
  const status = dialog.querySelector('[role="status"]');
  const loader = dialog.querySelector(".project-canvas__loader");
  const frame = dialog.querySelector("iframe");
  const prompt = dialog.querySelector("dialog");
  const attach = dialog.querySelector("header button");
  attach.onclick = () => {
    attach.disabled = true;
    frame.contentWindow.postMessage({type: "canvas-attach"}, "*");
  };
  // Only messages sent while this editor was open may change its scene.
  dialog.pendingDrawings = new Set();
  dialog.applyDrawing = (id, json) => {
    if (!ready || leaving || !dialog.pendingDrawings.delete(id)) return;
    try {
      frame.contentWindow.postMessage({type: "canvas-draw", patch: JSON.parse(json)}, "*");
    } catch {
      status.textContent = "Агент вернул некорректное описание рисунка.";
    }
  };
  const listeners = new AbortController();
  let loaded = false;
  let ready = false;
  let revision;
  let version = 0;
  let savedVersion = 0;
  let saveTimer;
  let pending;
  let failure = "";
  let leaving = false;
  let agentBusy = false;
  dialog.setAgentBusy = busy => {
    if (agentBusy === busy) return;
    agentBusy = busy;
    if (ready) frame.contentWindow.postMessage({type: "canvas-readonly", busy}, "*");
  };

  function beforeUnload(event) {
    if (version === savedVersion && !pending) return;
    event.preventDefault();
    event.returnValue = true;
  }

  async function save() {
    const snapshot = await readSnapshot(frame, savedVersion);
    if (snapshot.scene !== null) {
      status.textContent = "Сохранение…";
      const result = await KoiApi.saveCanvas(projectId, revision, snapshot.scene, AbortSignal.timeout(15000));
      revision = result.revision;
      savedVersion = snapshot.version;
      status.textContent = version > savedVersion ? "" : "Сохранено";
    }
    failure = "";
  }

  function flush() {
    clearTimeout(saveTimer);
    if (!pending) {
      pending = save().catch(error => {
        failure = `Не удалось сохранить холст. ${error.message}`;
        status.textContent = failure;
      }).finally(() => {
        pending = null;
        if (!leaving && !failure && version > savedVersion) scheduleSave();
      });
    }
    return pending;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 700);
  }

  async function saveBeforeLeaving() {
    do {
      await flush();
    } while (!failure && version > savedVersion);
  }

  async function leaveCanvas() {
    if (leaving) return false;
    leaving = true;
    frame.inert = true;
    clearTimeout(saveTimer);
    try {
      if (pending) await pending;
      // Check the frame even if its last change notification is still in transit.
      if (ready && !failure) await saveBeforeLeaving();
      if (failure) {
        prompt.querySelector("p").textContent = failure;
        prompt.returnValue = "";
        const choice = new Promise(resolve => prompt.addEventListener("close",
          () => resolve(prompt.returnValue), { once: true }));
        prompt.showModal();
        const action = await choice;
        if (action === "save") {
          await saveBeforeLeaving();
          if (failure) return false;
        } else if (action !== "discard") return false;
      }
      const closed = new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
      dialog.close();
      await closed;
      return true;
    } finally {
      frame.inert = false;
      leaving = false;
    }
  }
  dialog.leaveCanvas = leaveCanvas;

  const loadTimer = setTimeout(() => {
    status.textContent = "Редактор загружается дольше обычного";
  }, 12000);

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
          type: "canvas-init", scene, language: document.documentElement.lang,
        }, "*");
      } catch (error) {
        clearTimeout(loadTimer);
        loader.hidden = true;
        status.textContent = `Не удалось открыть холст. ${error.message}`;
      }
    } else if (message?.type === "canvas-ready" && revision !== undefined) {
      clearTimeout(loadTimer);
      ready = true;
      if (agentBusy) frame.contentWindow.postMessage({type: "canvas-readonly", busy: true}, "*");
      loader.hidden = true;
      status.textContent = "";
    } else if (message?.type === "canvas-changed" && ready) {
      version = message.version;
      if (!pending && !failure) status.textContent = "";
      if (!leaving) scheduleSave();
    } else if (message?.type === "canvas-selection") {
      attach.hidden = !message.count;
      attach.textContent = "Прикрепить к чату · " + message.count;
    } else if (message?.type === "canvas-files") {
      attach.disabled = false;
      const name = "Выделение · " + message.count;
      dialog.dispatchEvent(new CustomEvent("canvas-files", {bubbles: true, detail: [
        new File([message.png], name + ".png", {type: "image/png"}),
        new File([message.json], name + ".json", {type: "application/json"}),
      ]}));
    } else if (message?.type === "canvas-problem") {
      attach.disabled = false;
      status.textContent = message.message;
    } else if (message?.type === "canvas-error") {
      clearTimeout(loadTimer);
      loader.hidden = true;
      status.textContent = "Не удалось загрузить редактор Excalidraw";
    }
  };

  window.addEventListener("message", receive, { signal: listeners.signal });
  window.addEventListener("beforeunload", beforeUnload, { signal: listeners.signal });
  dialog.addEventListener("cancel", (event) => {
    if (event.target !== dialog) return;
    event.preventDefault();
    void leaveCanvas();
  });
  dialog.addEventListener("close", () => {
    clearTimeout(loadTimer);
    clearTimeout(saveTimer);
    listeners.abort();
    dialog.remove();
    window.dispatchEvent(new Event("project-canvas-context"));
  });
  if (!workspace) {
    const back = document.createElement("button");
    back.type = "button";
    back.className = "btn";
    back.textContent = "Назад";
    back.onclick = leaveCanvas;
    dialog.querySelector("header").prepend(back);
  }
  frame.src = "./excalidraw-frame.html";
  (workspace || document.body).append(dialog);
  if (workspace) dialog.show();
  else dialog.showModal();
  window.dispatchEvent(new Event("project-canvas-context"));
}
