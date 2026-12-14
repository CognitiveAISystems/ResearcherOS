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
