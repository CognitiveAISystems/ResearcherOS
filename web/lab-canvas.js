/** Pan/zoom camera for the laboratory mindmap canvas. */

/** Padding when fitting a single project at max zoom (px). */
const PROJECT_ZOOM_PADDING = 8;
/** Padding when fitting a method node + kanban at max zoom (px). */
const NODE_ZOOM_PADDING = 12;

export function projectPanThresholds(rowTop, rowBottom, viewportHeight, hasAbove, hasBelow) {
  const half = viewportHeight / 2;
  const allow = viewportHeight * 0.20;
  let min = hasAbove ? rowTop + half - allow : rowTop;
  let max = hasBelow ? rowBottom - half + allow : rowBottom;
  if (min > max) min = max = (rowTop + rowBottom) / 2;
  return { min, max, limit: Math.max(1, viewportHeight * .05), pull: Math.max(1, viewportHeight * .20) };
}

export function elasticProjectY(raw, bounds) {
  const ease = d => bounds.limit * (1 - Math.exp(-.65 * d / bounds.limit));
  if (raw < bounds.min) return bounds.min - ease(bounds.min - raw);
  if (raw > bounds.max) return bounds.max + ease(raw - bounds.max);
  return raw;
}

/** CSS cubic-bezier(.3, .7, .2, 1), including its non-linear time axis. */
export function navigationEase(progress) {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  let low = 0, high = 1;
  for (let i = 0; i < 18; i++) {
    const u = (low + high) / 2, inv = 1 - u;
    const x = 3 * inv * inv * u * .3 + 3 * inv * u * u * .2 + u ** 3;
    if (x < progress) low = u; else high = u;
  }
  const u = (low + high) / 2, inv = 1 - u;
  return 3 * inv * inv * u * .7 + 3 * inv * u * u + u ** 3;
}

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
    this.getPanContext = options.getPanContext || (() => null);
    this.onPanTransition = options.onPanTransition || (() => {});
    this.onUserZoom = options.onUserZoom || (() => {});
    this.x = 0;
    this.y = 0;
    this.scale = 1;
    this.minScale = 0.1;
    this.maxScale = 3;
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
        // Embedded panels and editors own their scrolling, even at their edges.
        if (e.target.closest?.(".kanban-below, .node-kanban-below, .map-kanban-board, .node-action-menu, textarea, input, [contenteditable]:not([contenteditable='false'])")) return;
        e.preventDefault();
        if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          this.x -= e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          this._apply();
          return;
        }
        const rect = this.viewport.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
        this.zoomAt(mx, my, this.scale * factor);
        this.onUserZoom();
      },
      { passive: false }
    );

    this.viewport.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const t = e.target;
      if (
        t.closest?.(
          ".node-actions, .project-list__btn, .method-questions-trigger, .kanban-below, .node-kanban-below, .map-kanban-board, .kanban-card, .kanban-col, .method-activity-overlay, .method-activity-overlay-pin, .method-activity-inspect, .method-activity.is-overlay-beacon, .method-activity-stage, input, textarea, select, [contenteditable]:not([contenteditable='false'])"
        )
      ) {
        return;
      }
      if (this._anim) { cancelAnimationFrame(this._anim); this._anim = null; }
      const context = this.getPanContext();
      const viewport = this.viewportSize();
      const centerY = (viewport.height / 2 - this.y) / this.scale;
      const bounds = context ? projectPanThresholds(context.rowTop, context.rowBottom,
        viewport.height / this.scale, context.hasAbove, context.hasBelow) : null;
      this._drag = { x: e.clientX, y: e.clientY, camX: this.x, camY: this.y,
        pointerId: e.pointerId, pointerType: e.pointerType, elastic: !!bounds, bounds,
        startY: centerY, rawY: centerY, lastY: e.clientY, lastMotion: performance.now(), velocityY: 0, movedY: false, started: false };
    });

    this.viewport.addEventListener("pointermove", (e) => {
      if (!this._drag || e.pointerId !== this._drag.pointerId) return;
      const drag = this._drag;
      if (!drag.started) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
        drag.started = true;
        this.viewport.setPointerCapture(e.pointerId);
        this.viewport.classList.add("is-panning");
      }
      this.x = drag.camX + (e.clientX - drag.x);
      if (drag.elastic) {
        const now = performance.now();
        const delta = drag.lastY - e.clientY;
        if (delta) {
          drag.velocityY = delta / Math.max(1, now - drag.lastMotion);
          drag.lastMotion = now;
          drag.movedY = true;
        }
        drag.lastY = e.clientY;
        drag.rawY = drag.startY + (drag.y - e.clientY) / this.scale;
        const visual = elasticProjectY(drag.rawY, drag.bounds);
        this.y = this.viewportSize().height / 2 - visual * this.scale;
      } else {
        this.y = drag.camY + (e.clientY - drag.y);
      }
      // The centre may reach each content edge, leaving half a viewport of
      // free space beyond it, but a drag must not lose the canvas entirely.
      const size = this.viewportSize();
      const worldLeft = this.world.x || 0, worldTop = this.world.y || 0;
      const centerX = (size.width / 2 - this.x) / this.scale;
      this.x = size.width / 2 - Math.max(worldLeft, Math.min(worldLeft + this.world.width, centerX)) * this.scale;
      if (!drag.elastic) {
        const centerY = (size.height / 2 - this.y) / this.scale;
        this.y = size.height / 2 - Math.max(worldTop, Math.min(worldTop + this.world.height, centerY)) * this.scale;
      }
      this._apply();
    });

    const endDrag = (e) => {
      if (!this._drag || e.pointerId !== this._drag.pointerId) return;
      const drag = this._drag;
      this._drag = null;
      this.viewport.classList.remove("is-panning");
      if (drag.started) {
        this._suppressClick = true;
        setTimeout(() => { this._suppressClick = false; }, 0);
      }
      try {
        this.viewport.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (!drag.elastic || !drag.movedY) return;
      const { min, max, pull } = drag.bounds;
      const direction = drag.rawY < min ? "up" : drag.rawY > max ? "down" : null;
      const excess = direction === "up" ? min - drag.rawY : direction === "down" ? drag.rawY - max : 0;
      const intentional = Math.min(excess, Math.abs(drag.rawY - drag.startY));
      const velocity = direction === "up" ? -drag.velocityY : drag.velocityY;
      const fastTouch = drag.pointerType === "touch" && performance.now() - drag.lastMotion < 120 &&
        velocity > .65 && intentional >= pull * .35;
      if (e.type !== "pointercancel" && direction && (intentional >= pull * 2.4 || fastTouch) &&
          this.onPanTransition(direction)) return;
      const target = Math.max(min, Math.min(max, drag.rawY));
      const targetY = this.viewportSize().height / 2 - target * this.scale;
      this._animateTo(this.x, targetY, this.scale, 600);
    };
    this.viewport.addEventListener("pointerup", endDrag);
    this.viewport.addEventListener("pointercancel", endDrag);
    this.viewport.addEventListener("click", e => {
      if (!this._suppressClick) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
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
    this.minScale = 0.1;

    let projectMaxFit = this.minScale;
    let methodMaxFit = this.minScale;
    for (const region of Object.values(this.projectRegions || {})) {
      const fit = this._regionFitScale(region, PROJECT_ZOOM_PADDING);
      projectMaxFit = Math.max(projectMaxFit, fit);
    }
    for (const region of Object.values(this.nodeRegions || {})) {
      const fit = this._regionFitScale(region, NODE_ZOOM_PADDING);
      methodMaxFit = Math.max(methodMaxFit, fit);
    }
    this.projectMaxScale = projectMaxFit;
    this.methodMaxScale = methodMaxFit;
    this.maxScale = 3;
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
  }

  zoomBy(factor) {
    const { width, height } = this.viewportSize();
    this.zoomAt(width / 2, height / 2, this.scale * factor);
    this.onUserZoom();
  }

  fitWorld(padding = 48) {
    const { width: vw, height: vh } = this.viewportSize();
    const w = Math.max(this.world.width, 1);
    const h = Math.max(this.world.height, 1);
    this.scale = this.clampScale(
      Math.min((vw - padding) / w, (vh - padding) / h)
    );
    this.x = (vw - w * this.scale) / 2 - (this.world.x || 0) * this.scale;
    this.y = (vh - h * this.scale) / 2 - (this.world.y || 0) * this.scale;
    this._apply();
  }

  fitRegion(region, padding = PROJECT_ZOOM_PADDING, scaleLimit = this.maxScale) {
    if (!region) {
      this.fitWorld();
      return;
    }
    const { width: vw, height: vh } = this.viewportSize();
    const rw = Math.max(region.width, 1);
    const rh = Math.max(region.height, 1);
    this.scale = this.clampScale(
      Math.min((vw - padding) / rw, (vh - padding) / rh, scaleLimit)
    );
    const cx = region.x + rw / 2;
    const cy = region.y + rh / 2;
    this.x = vw / 2 - cx * this.scale;
    this.y = vh / 2 - cy * this.scale;
    this._apply();
  }

  flyToRegion(region, duration = 380, padding = PROJECT_ZOOM_PADDING, scaleLimit = this.maxScale) {
    if (!region) return;
    const { width: vw, height: vh } = this.viewportSize();
    const rw = Math.max(region.width, 1);
    const rh = Math.max(region.height, 1);
    const targetScale = this.clampScale(
      Math.min((vw - padding) / rw, (vh - padding) / rh, scaleLimit)
    );
    const cx = region.x + rw / 2;
    const cy = region.y + rh / 2;
    const targetX = vw / 2 - cx * targetScale;
    const targetY = vh / 2 - cy * targetScale;
    this._animateTo(targetX, targetY, targetScale, duration);
  }

  _animateTo(tx, ty, ts, duration) {
    if (this._anim) cancelAnimationFrame(this._anim);
    this._anim = null;
    if (duration <= 0 || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.x = tx; this.y = ty; this.scale = ts;
      this._apply();
      return;
    }
    const sx = this.x;
    const sy = this.y;
    const ss = this.scale;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      const ease = navigationEase(t);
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
