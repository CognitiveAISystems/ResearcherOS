// Each separator sizes its preceding pane within the pair. The other pane takes the remaining space.
export function bindPaperResizers(split) {
  const stacked = window.matchMedia("(max-width: 720px)");
  for (const handle of split.querySelectorAll("[data-pane-size]")) {
    const name = handle.dataset.paneSize;
    const parent = handle.parentElement;
    const pane = document.getElementById(handle.getAttribute("aria-controls"));
    const property = `--paper-size-${name}`;
    const min = name === "sidebar" ? 14 : 15;
    const max = name === "sidebar" ? 45 : 85;
    let vertical, storageKey, drag;

    function box(element) {
      const bounds = element.getBoundingClientRect();
      return vertical ? bounds.width : bounds.height;
    }

    function updateValue() {
      const total = box(parent);
      if (total && handle.getClientRects().length) {
        handle.setAttribute("aria-valuenow", String(Math.round(100 * box(pane) / total)));
      }
    }

    function setPercent(percent) {
      const value = Math.max(min, Math.min(max, percent));
      parent.style.setProperty(property, `${value}%`);
      updateValue();
    }

    function configure() {
      vertical = name === "history" ? stacked.matches : !stacked.matches;
      storageKey = `paper.layout.${stacked.matches ? "stacked" : "wide"}.${name}`;
      handle.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
      handle.setAttribute("aria-valuemin", String(min));
      handle.setAttribute("aria-valuemax", String(max));
      parent.style.removeProperty(property);
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved !== null && Number.isFinite(Number(saved))) setPercent(Number(saved));
      } catch { /* The layout also works without local storage. */ }
      updateValue();
    }

    function save() {
      try {
        const value = parent.style.getPropertyValue(property);
        if (value) localStorage.setItem(storageKey, String(parseFloat(value)));
        else localStorage.removeItem(storageKey);
      } catch { /* Keep the current layout for this session. */ }
    }

    function direction() {
      return vertical && getComputedStyle(parent).direction === "rtl" ? -1 : 1;
    }

    function coordinate(event) { return vertical ? event.clientX : event.clientY; }

    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      handle.focus({ preventScroll: true });
      handle.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, start: coordinate(event), size: box(pane) };
    });
    handle.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId || !box(parent)) return;
      const delta = (coordinate(event) - drag.start) * direction();
      setPercent(100 * (drag.size + delta) / box(parent));
    });
    handle.addEventListener("lostpointercapture", () => {
      if (drag) save();
      drag = null;
    });
    handle.addEventListener("dblclick", () => {
      parent.style.removeProperty(property);
      save();
      updateValue();
    });
    handle.addEventListener("keydown", event => {
      const decrease = vertical ? "ArrowLeft" : "ArrowUp";
      const increase = vertical ? "ArrowRight" : "ArrowDown";
      if (![decrease, increase, "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const current = 100 * box(pane) / box(parent);
      const step = (event.key === increase ? 2 : -2) * direction();
      setPercent(event.key === "Home" ? min : event.key === "End" ? max : current + step);
      save();
    });
    configure();
    stacked.addEventListener("change", configure);
    const observer = new ResizeObserver(updateValue);
    observer.observe(pane);
    observer.observe(parent);
  }
}
