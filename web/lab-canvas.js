/** Pan/zoom camera for the laboratory mindmap canvas. */

/** Padding when fitting a single project at max zoom (px). */
const PROJECT_ZOOM_PADDING = 8;
/** Padding when fitting a method node + kanban at max zoom (px). */
const NODE_ZOOM_PADDING = 12;

export class MindmapCamera {
  /**
   * @param {HTMLElement} viewport
   * @param {HTMLElement} canvas
   * @param {{ onChange?: () => void }} options
   */
  constructor(viewport, canvas, options = {}) {
    this.viewport = viewport;
    this.canvas = canvas;
    this.onChange = options.onChange || (() => {});
    this.onZoom = options.onZoom;
    this.panContext = options.panContext;
    this.onPanEnd = options.onPanEnd;
    this.x = 0;
    this.y = 0;
    this.scale = 1;
    this.minScale = 0.1;
    this.maxScale = 2;
    this.world = { x: 0, y: 0, width: 800, height: 600 };
    this.projectRegions = {};
    this.nodeRegions = {};
    this.projectMaxScale = 1;
    this.methodMaxScale = 1;
    this._drag = null;
    this._anim = null;
    this._bind();
  }

  _bind() {
    this.viewport.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = this.viewport.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1;
        const factor = Math.exp(-e.deltaY * unit * (e.ctrlKey ? .01 : .0015));
        this.zoomAt(mx, my, this.scale * factor);
      },
      { passive: false }
    );

    this.viewport.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const t = e.target;
      if (
        t.closest?.(
          ".map-node, .canvas-tree-actions, .canvas-subgraph, .canvas-node-plus, .canvas-inline-child, .node-actions, .project-list__btn, .method-questions-trigger, .kanban-below, .node-kanban-below, .map-kanban-board, .kanban-card, .kanban-col, .method-activity-overlay, .method-activity-overlay-pin, .method-activity-inspect, .method-activity.is-overlay-beacon, .method-activity-stage"
        )
      ) {
        return;
      }
      const rect = this.viewportWorldRect();
      const startY = rect.y + rect.height / 2;
      this._drag = {
        id: e.pointerId, x: e.clientX, y: e.clientY, camX: this.x, camY: this.y,
        startY, rawY: startY, context: this.panContext?.(), pointerType: e.pointerType,
        lastY: e.clientY, lastMotion: performance.now(), velocityY: 0,
      };
      this.viewport.focus({ preventScroll: true });
    });

    this.viewport.addEventListener("pointermove", (e) => {
      if (this._drag?.id !== e.pointerId) return;
      if (!this.viewport.hasPointerCapture(e.pointerId)) {
        if (Math.abs(e.clientX - this._drag.x) + Math.abs(e.clientY - this._drag.y) <= 4) return;
        if (this._anim) cancelAnimationFrame(this._anim);
        this._anim = null;
        this.viewport.setPointerCapture(e.pointerId);
        this.viewport.classList.add("is-panning");
      }
      this.x = this._drag.camX + (e.clientX - this._drag.x);
      const drag = this._drag;
      const now = performance.now();
      if (e.clientY !== drag.lastY) {
        drag.velocityY = (drag.lastY - e.clientY) / Math.max(1, now - drag.lastMotion);
        drag.lastMotion = now;
        drag.lastY = e.clientY;
      }
      drag.rawY = drag.startY + (drag.y - e.clientY) / this.scale;
      if (drag.context) {
        const { min, max, limit } = drag.context;
        const elastic = (delta) => limit * (1 - Math.exp(-.65 * delta / limit));
        const y = drag.rawY < min ? min - elastic(min - drag.rawY)
          : drag.rawY > max ? max + elastic(drag.rawY - max) : drag.rawY;
        this.y = this.viewportSize().height / 2 - y * this.scale;
      } else {
        this.y = drag.camY + (e.clientY - drag.y);
      }
      this._apply();
    });

    const endDrag = (e) => {
      if (this._drag?.id !== e.pointerId) return;
      const drag = this._drag;
      const moved = this.viewport.classList.contains("is-panning");
      this._drag = null;
      this.viewport.classList.remove("is-panning");
      try {
        this.viewport.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (moved && e.type === "pointerup") this.onPanEnd?.(drag);
    };
    this.viewport.addEventListener("pointerup", endDrag);
    this.viewport.addEventListener("pointercancel", endDrag);
    this.viewport.addEventListener("pointerleave", (event) => {
      if (!this.viewport.hasPointerCapture(event.pointerId)) endDrag(event);
    });
  }

  setWorldBounds(bbox) {
    this.world = { ...bbox };
    this._recomputeScaleLimits();
  }

  setProjectRegions(regions) {
    this.projectRegions = regions || {};
    this._recomputeScaleLimits();
  }

  setNodeRegions(regions) {
    this.nodeRegions = regions || {};
    this._recomputeScaleLimits();
  }

  _regionFitScale(region, padding) {
    const { width: vw, height: vh } = this.viewportSize();
    const rw = Math.max(region.width, 1);
    const rh = Math.max(region.height, 1);
    return Math.min((vw - padding) / rw, (vh - padding) / rh);
  }

  _recomputeScaleLimits() {
    const { width: vw, height: vh } = this.viewportSize();
    const w = Math.max(this.world.width, 1);
    const h = Math.max(this.world.height, 1);
    this.minScale = Math.max(
      0.01,
      Math.min(vw / w, vh / h) * .8
    );

    let maxFit = this.minScale;
    let projectMaxFit = this.minScale;
    let methodMaxFit = this.minScale;
    for (const region of Object.values(this.projectRegions || {})) {
      const fit = this._regionFitScale(region, PROJECT_ZOOM_PADDING);
      projectMaxFit = Math.max(projectMaxFit, fit);
      maxFit = Math.max(maxFit, fit);
    }
    for (const region of Object.values(this.nodeRegions || {})) {
      const fit = this._regionFitScale(region, NODE_ZOOM_PADDING);
      methodMaxFit = Math.max(methodMaxFit, fit);
      maxFit = Math.max(maxFit, fit);
    }
    this.projectMaxScale = projectMaxFit;
    this.methodMaxScale = methodMaxFit;
    this.maxScale = Math.max(maxFit, this.minScale);
    this.scale = Math.min(Math.max(this.scale, this.minScale), this.maxScale);
  }

  viewportSize() {
    const r = this.viewport.getBoundingClientRect();
    return { width: Math.max(r.width, 1), height: Math.max(r.height, 1) };
  }

  clampScale(scale) {
    return Math.min(this.maxScale, Math.max(this.minScale, scale));
  }

  zoomAt(mx, my, nextScale) {
    const newScale = this.clampScale(nextScale);
    const wx = (mx - this.x) / this.scale;
    const wy = (my - this.y) / this.scale;
    this.scale = newScale;
    this.x = mx - wx * this.scale;
    this.y = my - wy * this.scale;
    this._apply();
    this.onZoom?.();
  }

  zoomBy(factor) {
    const { width, height } = this.viewportSize();
    this.zoomAt(width / 2, height / 2, this.scale * factor);
  }

  restoreView({ x, y, scale }) {
    if (this._anim) cancelAnimationFrame(this._anim);
    this._anim = null;
    this.x = x;
    this.y = y;
    this.scale = scale;
    this._apply();
  }

  centerAtWorld(x, y, duration = 0) {
    this.focusAt(x, y, this.scale, duration);
  }

  focusAt(x, y, scale, duration = 0) {
    const { width, height } = this.viewportSize();
    scale = this.clampScale(scale);
    const view = { x: width / 2 - x * scale, y: height / 2 - y * scale, scale };
    if (duration && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this._animateTo(view.x, view.y, view.scale, duration);
    } else {
      this.restoreView(view);
    }
  }

  fitWorld(padding = 48) {
    const { width: vw, height: vh } = this.viewportSize();
    const w = Math.max(this.world.width, 1);
    const h = Math.max(this.world.height, 1);
    this.scale = this.clampScale(
      Math.min((vw - padding) / w, (vh - padding) / h)
    );
    this.x = (vw - w * this.scale) / 2;
    this.y = (vh - h * this.scale) / 2;
    this._apply();
  }

  fitRegion(region, padding = PROJECT_ZOOM_PADDING) {
    if (!region) {
      this.fitWorld();
      return;
    }
    const { width: vw, height: vh } = this.viewportSize();
    const rw = Math.max(region.width, 1);
    const rh = Math.max(region.height, 1);
    this.scale = this.clampScale(
      Math.min((vw - padding) / rw, (vh - padding) / rh)
    );
    const cx = region.x + rw / 2;
    const cy = region.y + rh / 2;
    this.x = vw / 2 - cx * this.scale;
    this.y = vh / 2 - cy * this.scale;
    this._apply();
  }

  flyToRegion(region, duration = 380, padding = PROJECT_ZOOM_PADDING) {
    if (!region) return;
    const { width: vw, height: vh } = this.viewportSize();
    const rw = Math.max(region.width, 1);
    const rh = Math.max(region.height, 1);
    const targetScale = this.clampScale(
      Math.min((vw - padding) / rw, (vh - padding) / rh)
    );
    const cx = region.x + rw / 2;
    const cy = region.y + rh / 2;
    const targetX = vw / 2 - cx * targetScale;
    const targetY = vh / 2 - cy * targetScale;
    this._animateTo(targetX, targetY, targetScale, duration);
  }

  _animateTo(tx, ty, ts, duration) {
    if (this._anim) cancelAnimationFrame(this._anim);
    const sx = this.x;
    const sy = this.y;
    const ss = this.scale;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      const ease = 1 - (1 - t) ** 3;
      this.x = sx + (tx - sx) * ease;
      this.y = sy + (ty - sy) * ease;
      this.scale = ss + (ts - ss) * ease;
      this._apply();
      if (t < 1) this._anim = requestAnimationFrame(step);
      else this._anim = null;
    };
    this._anim = requestAnimationFrame(step);
  }

  _apply() {
    this.scale = this.clampScale(this.scale);
    this.canvas.style.setProperty("--mindmap-scale", this.scale);
    this.canvas.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.scale})`;
    this.onChange();
  }

  /** Viewport rectangle in world coordinates. */
  viewportWorldRect() {
    const { width, height } = this.viewportSize();
    return {
      x: -this.x / this.scale,
      y: -this.y / this.scale,
      width: width / this.scale,
      height: height / this.scale,
    };
  }
}

const CARD_TITLE_WIDTH = 246;
const CARD_WIDTH = 300;
const EXP_SIZE = 48;
let _measureCtx;

function measureCtx() {
  if (!_measureCtx) {
    const canvas = document.createElement("canvas");
    _measureCtx = canvas.getContext("2d");
  }
  return _measureCtx;
}

function wrapTitleLines(title, maxInnerW) {
  const ctx = measureCtx();
  ctx.font = "400 14px Inter, system-ui, sans-serif";
  const words = (title || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [""];

  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxInnerW) {
      lines.push(line);
      line = "";
    }
    if (ctx.measureText(word).width > maxInnerW) {
      for (const character of word) {
        if (line && ctx.measureText(line + character).width > maxInnerW) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function treeNodeSize(type, title) {
  if (type === "experiment") {
    return { w: EXP_SIZE, h: EXP_SIZE, round: "50%" };
  }

  const lines = wrapTitleLines(title, CARD_TITLE_WIDTH);
  return { w: CARD_WIDTH, h: Math.max(84, 32 + lines.length * 22), round: "10px" };
}

export function openNodeMenu(event, menu, showMenu) {
  event.preventDefault();
  event.stopPropagation();
  // Some browsers fire contextmenu before pointerup, which dismisses auto popovers.
  if (event.buttons & 2) {
    const pending = new AbortController();
    const options = { capture: true, signal: pending.signal };
    const cancel = () => pending.abort();
    window.addEventListener("pointercancel", cancel, options);
    window.addEventListener("blur", cancel, { signal: pending.signal });
    window.addEventListener("pointerup", up => {
      cancel();
      if (up.button === 2 && menu.isConnected) showMenu(event);
    }, options);
    return;
  }
  showMenu(event);
}

export function bindCanvasTitle(el, title, node, open, activate, selectOnClick, saveTitle, label, allowEmpty = false, locked = () => false) {
  let original, clickTimer;
  let editing = false;
  const finish = async (cancel = false, restoreFocus = false) => {
    if (!editing) return;
    editing = false;
    const next = title.textContent.trim();
    title.removeAttribute("contenteditable");
    title.removeAttribute("role");
    title.removeAttribute("aria-label");
    title.textContent = original;
    if (!cancel && (next || allowEmpty) && next !== node.title) {
      activate();
      await saveTitle(next);
      if (!allowEmpty && el.isConnected && node.title === next) title.textContent = next;
    }
    if (restoreFocus && el.isConnected) el.focus();
  };
  el.addEventListener("click", event => {
    event.stopPropagation();
    clearTimeout(clickTimer);
    if (!editing && event.detail < 2) {
      if (selectOnClick || event.detail === 0) open();
      else clickTimer = setTimeout(open, 350);
    }
  });
  el.addEventListener("dblclick", event => {
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(clickTimer);
    if (editing || locked()) return;
    original = title.textContent;
    editing = true;
    title.textContent = node.title;
    title.contentEditable = "plaintext-only";
    title.setAttribute("role", "textbox");
    title.setAttribute("aria-label", label);
    title.focus();
    const selection = window.getSelection();
    selection.selectAllChildren(title);
  });
  title.addEventListener("keydown", event => {
    if (!editing) return;
    event.stopPropagation();
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      void finish(event.key === "Escape", true);
    }
  });
  title.addEventListener("blur", () => void finish());
}

export function showChildTypes(host, anchorButton, types, labels, choose, drop = null, previewChild = () => {}, removeGhost = () => {}) {
  const previous = document.getElementById("canvas-child-type-menu");
  if (previous) { previous.hidePopover(); previous.remove(); }
  const menu = document.createElement("div");
  menu.id = "canvas-child-type-menu";
  menu.className = "ctx canvas-child-type-menu";
  menu.popover = "auto";
  const heading = document.createElement("h5");
  heading.textContent = drop ? "Создать связанный узел" : "Тип нового узла";
  menu.append(heading);
  menu.addEventListener("pointerleave", removeGhost);
  for (const type of types) {
    const option = document.createElement("button");
    option.type = "button";
    const swatch = document.createElement("span");
    swatch.className = `sw graph-color-${type}`;
    swatch.setAttribute("aria-hidden", "true");
    option.append(swatch, labels[type] || type);
    option.addEventListener("pointerenter", () => previewChild(type));
    option.onclick = () => {
      removeGhost();
      menu.hidePopover();
      choose(type);
    };
    menu.append(option);
  }
  host.append(menu);
  const anchor = anchorButton.getBoundingClientRect();
  menu.addEventListener("toggle", ({ newState }) => {
    if (newState !== "closed") return;
    removeGhost();
    menu.remove();
  });
  menu.showPopover();
  const left = Math.max(8, Math.min(drop?.x ?? anchor.right + 8, innerWidth - menu.offsetWidth - 8));
  const top = Math.max(8, Math.min(drop?.y ?? anchor.top - 10, innerHeight - menu.offsetHeight - 8));
  menu.style.inset = `${top}px auto auto ${left}px`;
  menu.querySelector("button")?.focus({ preventScroll: true });
  return menu;
}

export function canvasChildForm(type, label) {
  const form = document.createElement("form");
  form.className = `canvas-inline-child node editing graph-color-${type}`;
  form.innerHTML = '<b></b><div class="card"><span contenteditable="plaintext-only" role="textbox" aria-label="Содержимое узла">Новый узел</span></div><div class="edit-actions"><button type="button" class="edit-cancel" title="Отменить (Esc)"><span class="liquid-icon liquid-icon--Cross" aria-hidden="true"></span>Отменить</button><button type="submit" class="edit-save" title="Сохранить (Ctrl+Enter)"><span class="liquid-icon liquid-icon--Confirm" aria-hidden="true"></span>Сохранить</button></div>';
  form.querySelector("b").textContent = label || type;
  return form;
}

export function canvasTools() {
  const tool = (action, label, icon, hidden = false) =>
    `<button type="button" data-${action} title="${label}" aria-label="${label}"${hidden ? " hidden" : ""}><span class="liquid-icon liquid-icon--${icon}" aria-hidden="true"></span></button>`;
  return `
      ${tool("edit", "Редактировать", "Pencil")}
      ${tool("move", "Переместить узлы на холсте", "Move")}
      ${tool("group", "Создать сабграф", "CreateSubgraph")}
      ${tool("type", "Сменить тип корневого узла", "ChangeKnotType")}
      ${tool("ungroup", "Разгруппировать", "UngroupSubgraph", true)}
      ${tool("leave", "Назад", "Quit", true)}
  `;
}

export function mountChildOutlet(wrap, viewport, edges, marker, open) {
  const outlet = document.createElement("button");
  outlet.type = "button";
  outlet.className = "canvas-child-outlet";
  outlet.setAttribute("aria-label", "Создать связанный узел");
  outlet.onclick = event => {
    event.stopPropagation();
    if (event.detail === 0) {
      open();
    }
  };
  outlet.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    const line = document.createElementNS(edges.namespaceURI, "line");
    const rect = outlet.getBoundingClientRect();
    const origin = new DOMPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const inverse = edges.getScreenCTM().inverse();
    const start = origin.matrixTransform(inverse);
    line.setAttribute("class", "canvas-pending-link");
    line.setAttribute("marker-end", `url(#${marker})`);
    line.setAttribute("x1", start.x);
    line.setAttribute("y1", start.y);
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const cleanup = () => {
      controller.abort();
      line.remove();
      if (outlet.hasPointerCapture(event.pointerId)) outlet.releasePointerCapture(event.pointerId);
    };
    const move = pointer => {
      if (pointer.pointerId !== event.pointerId) return;
      const end = new DOMPoint(pointer.clientX, pointer.clientY).matrixTransform(inverse);
      line.setAttribute("x2", end.x);
      line.setAttribute("y2", end.y);
    };
    move(event);
    edges.append(line);
    outlet.setPointerCapture(event.pointerId);
    outlet.addEventListener("pointermove", move, options);
    outlet.addEventListener("lostpointercapture", cleanup, options);
    window.addEventListener("blur", cleanup, options);
    document.addEventListener("keydown", key => {
      if (key.key === "Escape") cleanup();
    }, options);
    outlet.addEventListener("pointerup", end => {
      if (end.pointerId !== event.pointerId) return;
      const target = document.elementFromPoint(end.clientX, end.clientY);
      const moved = Math.hypot(end.clientX - event.clientX, end.clientY - event.clientY) > 5;
      if (!moved || !viewport.contains(target) || target?.closest(".node-wrap, .map-node, .lab-navigation, button:not(.lab-project-frame)")) {
        cleanup();
        return;
      }
      move(end);
      controller.abort();
      outlet.releasePointerCapture(end.pointerId);
      const menu = open({
        x: end.clientX, y: end.clientY, side: end.clientX < origin.x ? "left" : "right",
      });
      if (menu) menu.addEventListener("beforetoggle", e => {
        if (e.newState === "closed") line.remove();
      });
      else line.remove();
    }, options);
  };
  wrap.append(outlet);
}
