/** Navigation chrome for the laboratory's grouped tree canvas. */
// Adapted from ResearchOS.html: keep the column across program rows.
function columnInRow(programs, row, column) {
  const entries = programs[row]?.entries ?? [];
  if (entries[column] && !entries[column].hidden) return column;
  for (let i = entries.length - 1; i >= 0; i--) if (!entries[i].hidden) return i;
  return -1;
}

function navTarget(direction, { programs, programIndex, treeIndex }) {
  if (direction === "L" || direction === "R") {
    const entries = programs[programIndex]?.entries ?? [];
    const step = direction === "L" ? -1 : 1;
    for (let i = treeIndex + step; i >= 0 && i < entries.length; i += step) {
      if (!entries[i].hidden) return entries[i];
    }
    return;
  }
  const step = direction === "U" ? -1 : 1;
  for (let row = programIndex + step; row >= 0 && row < programs.length; row += step) {
    const column = columnInRow(programs, row, treeIndex);
    if (column >= 0) return programs[row].entries[column];
  }
}

export class LabNavigation {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions;
    this.root.insertAdjacentHTML("beforeend", `
      <nav class="lab-navigation" aria-label="Навигация по деревьям">
        <div class="lab-navigation__crumbs" aria-label="Путь к дереву"></div>
        <div class="lab-navigation__neighbors" aria-label="Деревья программы">
          <button type="button" data-direction="U"></button>
          <button type="button" data-direction="L"></button>
          <button type="button" data-direction="R"></button>
          <button type="button" data-direction="D"></button>

        </div>
        <button type="button" class="lab-navigation__structure" popovertarget="lab-tree-directory" aria-label="Структура" title="Структура">
          <span aria-hidden="true" class="liquid-icon liquid-icon--TreeList"></span> Структура
        </button>
        <button type="button" class="lab-navigation__return" data-return hidden>← Вернуться на прежнее место</button>
        <div class="lab-navigation__directory" id="lab-tree-directory" popover aria-label="Структура исследований"></div>
        <div class="lab-navigation__rail lab-navigation__rail--horizontal" role="group" aria-label="Деревья программы"></div>
        <div class="lab-navigation__rail" role="group" aria-label="Соседние деревья"></div>
        <div class="lab-navigation__tools" role="group" aria-label="Масштаб и обзор">
          <div class="lab-navigation__zoom">
            <button type="button" data-zoom="1.2" aria-label="Приблизить" title="Приблизить"><span aria-hidden="true" class="liquid-icon liquid-icon--Plus"></span></button>
            <button type="button" data-zoom="0.8333333333" aria-label="Отдалить" title="Отдалить"><span aria-hidden="true" class="liquid-icon liquid-icon--Group659"></span></button>
          </div>
          <section class="lab-navigation__map" aria-label="Миникарта" hidden>
            <div class="lab-navigation__map-scroll"><div class="lab-navigation__map-plane"></div></div>
            <p class="lab-navigation__map-status"></p>
          </section>
          <button type="button" class="lab-navigation__map-toggle" aria-expanded="false" aria-label="Развернуть миникарту" title="Развернуть миникарту"><span aria-hidden="true" class="liquid-icon liquid-icon--Map"></span></button>
        </div>
      </nav>`);

    this.crumbs = this.root.querySelector(".lab-navigation__crumbs");
    this.neighbors = this.root.querySelector(".lab-navigation__neighbors");
    this.rail = this.root.querySelector(".lab-navigation__rail:not(.lab-navigation__rail--horizontal)");
    this.treeRail = this.root.querySelector(".lab-navigation__rail--horizontal");
    this.directory = this.root.querySelector(".lab-navigation__directory");
    this.directory.addEventListener("beforetoggle", (event) => {
      if (event.newState !== "open" || !this.lastSnapshot) return;
      const anchor = this.root.querySelector("[data-structure]").getBoundingClientRect();
      this.directory.style.top = `${anchor.bottom + 5}px`;
      this.directory.style.right = `${window.innerWidth - anchor.right}px`;
      this.renderDirectory(this.lastSnapshot.directoryPrograms);
    });
    this.returnButton = this.root.querySelector("[data-return]");
    this.root.querySelector("#mindmap-viewport").tabIndex = 0;
    this.map = this.root.querySelector(".lab-navigation__map");
    this.plane = this.root.querySelector(".lab-navigation__map-plane");
    this.mapStatus = this.root.querySelector(".lab-navigation__map-status");
    this.layoutKey = "";
    this.root.querySelector(".lab-navigation__structure").setAttribute("data-structure", "");
    this.root.querySelector(".lab-navigation__map-toggle").setAttribute("data-map-toggle", "");
    this.root.addEventListener("click", (event) => this.onClick(event));
    this.root.addEventListener("keydown", (event) => this.onKeydown(event));
    this.plane.addEventListener("pointerdown", (event) => this.onMapPointerDown(event));
    this.plane.addEventListener("pointermove", (event) => this.onMapPointerMove(event));
    this.plane.addEventListener("pointerup", (event) => this.onMapPointerUp(event));
    this.plane.addEventListener("pointercancel", () => { this.mapDrag = null; });
    this.plane.addEventListener("pointerleave", () => {
      if (!this.mapDrag?.moved) this.mapDrag = null;
    });
    this.map.addEventListener("wheel", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.mapDrag) return;
      const { camera } = this.lastSnapshot;
      const view = camera.viewportWorldRect();
      if (!event.ctrlKey && !event.metaKey && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))) {
        this.actions.panTo(view.x + view.width / 2 + (event.shiftKey ? event.deltaY : event.deltaX) / camera.scale, view.y + view.height / 2);
      } else {
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 130 : 1);
        this.actions.zoom(Math.exp(-delta * (event.ctrlKey ? .01 : .0015)));
      }
    }, { passive: false });
  }

  onClick(event) {
    const target = event.target.closest("button");
    if (!target?.closest(".lab-navigation") || this.suppressMapClick && this.plane.contains(target)) return;
    if (target.hasAttribute("data-return")) {
      const previous = this.previous;
      this.previous = null;
      this.returnButton.hidden = true;
      if (previous) void this.actions.restore(previous);
    } else if (target.dataset.programIndex !== undefined) {
      const row = Number(target.dataset.programIndex);
      const { programs, treeIndex } = this.lastSnapshot;
      this.goCell(programs[row].entries[columnInRow(programs, row, treeIndex)]?.id, false);
    } else if (target.dataset.projectId) {
      if (target.dataset.direction || target.parentElement === this.treeRail) {
        this.goCell(target.dataset.projectId, !["U", "D"].includes(target.dataset.direction));
      } else {
        this.focusTree(target.dataset.projectId);
      }
    } else if (target.dataset.crumb) this.goToLevel(target.dataset.crumb);
    else if (target.dataset.zoom) this.actions.zoom(Number(target.dataset.zoom));
    else if (target.hasAttribute("data-map-toggle")) {
      this.map.hidden = !this.map.hidden;
      target.setAttribute("aria-expanded", String(!this.map.hidden));
      target.setAttribute("aria-label", this.map.hidden ? "Развернуть миникарту" : "Свернуть миникарту");
      target.title = this.map.hidden ? "Развернуть миникарту" : "Свернуть миникарту";
      if (!this.map.hidden) {
        this.render(this.lastSnapshot);
        (this.plane.querySelector('[aria-current="location"]') || this.plane.querySelector("button"))?.focus({ preventScroll: true });
      }
    }
  }

  goToLevel(level) {
    if (level === "home") this.actions.fitWorld();
    else if (level === "program") this.actions.fitProgram();
    else if (level === "tree" && this.lastSnapshot) this.focusTree(this.lastSnapshot.projectId);
  }

  goCell(id, horizontal) {
    if (!id) return;
    const { mode } = this.lastSnapshot;
    if (horizontal && mode === "teamlead") this.focusTree(id);
    else this.actions.goCell(id);
  }

  focusTree(id, { remember = true } = {}) {
    if (!id) return;
    const { projectId, camera, mode } = this.lastSnapshot;
    if (remember) {
      this.previous = { id: projectId, mode, view: { x: camera.x, y: camera.y, scale: camera.scale } };
      this.returnButton.hidden = false;
    }
    if (this.directory.matches(":popover-open")) this.directory.hidePopover();
    this.actions.focusProject(id);
  }

  renderDirectory(programs) {
    const oldScroll = this.directory.querySelector(".tree-directory-scroll");
    const scrollTop = oldScroll?.scrollTop ?? 0;
    const open = new Map([...this.directory.querySelectorAll("details")].map((group) => [group.dataset.id, group.open]));
    const entries = programs.flatMap((program) => program.entries);
    this.directory.innerHTML = `
      <div class="tree-directory-title">Структура исследований</div>
      <div class="directory-fold-controls"><button type="button" data-fold></button><button type="button" data-show-all></button></div>
      <div class="tree-directory-scroll"></div>`;
    const scroll = this.directory.querySelector(".tree-directory-scroll");
    const fold = this.directory.querySelector("[data-fold]");
    const showAll = this.directory.querySelector("[data-show-all]");
    const updateFold = () => {
      fold.textContent = scroll.querySelector("details[open]") ? "Свернуть все" : "Развернуть все";
    };
    fold.disabled = showAll.disabled = !entries.length;
    fold.onclick = () => {
      const expand = !scroll.querySelector("details[open]");
      scroll.querySelectorAll("details").forEach((group) => { group.open = expand; });
      updateFold();
    };
    const show = entries.some((entry) => entry.hidden);
    showAll.textContent = show ? "Показать" : "Скрыть";
    showAll.title = show ? "Показать все скрытые деревья" : "Скрыть все деревья (в архив)";
    showAll.onclick = () => this.actions.setVisibility(entries.filter((entry) => entry.hidden === show).map((entry) => entry.id), !show);
    if (!entries.length) scroll.textContent = "Деревьев пока нет";
    for (const program of programs) {
      if (!program.entries.length) continue;
      const group = document.createElement("details");
      group.dataset.id = program.id;
      group.open = open.get(program.id) ?? true;
      group.addEventListener("toggle", updateFold);
      const label = document.createElement("summary");
      label.textContent = program.title;
      group.append(label);
      program.entries.forEach((entry, index) => {
        const row = document.createElement("div");
        row.className = `hidden-tree-row${entry.hidden ? " is-hidden" : ""}`;
        const text = document.createElement("span");
        const title = document.createElement("strong");
        title.textContent = entry.title;
        const number = document.createElement("small");
        number.textContent = entry.archived ? "В архиве" : entry.name || `Дерево ${index + 1}`;
        text.append(title, number);
        const makeAction = (icon, label) => {
          const button = document.createElement("button");
          button.type = "button";
          button.title = label;
          button.setAttribute("aria-label", `${label}: ${entry.title}`);
          button.innerHTML = `<span class="liquid-icon liquid-icon--${icon}" aria-hidden="true"></span>`;
          return button;
        };
        const center = makeAction("Aim", "Центрировать на дереве");
        center.dataset.projectId = entry.id;
        center.disabled = entry.hidden;
        const visibility = makeAction(entry.hidden ? "Show" : "Hide",
          entry.hidden ? "Показать дерево" : "Скрыть дерево (в архив)");
        visibility.onclick = () => this.actions.setVisibility(entry.id, !entry.hidden);
        row.append(text, visibility, center);
        const tools = document.createElement("div");
        tools.className = "canvas-directory-tools";
        for (const [action, label] of [
          ["history", "История"], ["move", "Переместить"], ["cut", "Вырезать"],
          ["paste", "Вставить перед"],
        ]) {
          if (action !== "history" && (entry.archived || !this.actions.canManageTrees)) continue;
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.onclick = () => this.actions.treeAction(action, entry.id, button, program.id);
          tools.append(button);
        }
        row.append(tools);
        group.append(row);
      });
      scroll.append(group);
    }
    updateFold();
    scroll.scrollTop = scrollTop;
  }

  onKeydown(event) {
    if (event.defaultPrevented || event.target.closest("input, textarea, select, [contenteditable], .lab-navigation__directory")) return;
    if (event.key === "Escape" && !this.map.hidden) {
      event.preventDefault();
      this.map.hidden = true;
      const toggle = this.root.querySelector("[data-map-toggle]");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Развернуть миникарту");
      toggle.focus({ preventScroll: true });
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;
    event.preventDefault();
    const dir = { ArrowUp: "U", ArrowDown: "D", ArrowLeft: "L", ArrowRight: "R" }[event.key];
    const tile = event.target.closest(".lab-navigation__map-tree");
    if (tile) {
      const row = snapshot.programs.findIndex((program) => program.entries.some(({ id }) => id === tile.dataset.projectId));
      if (row < 0) return;
      const col = snapshot.programs[row].entries.findIndex(({ id }) => id === tile.dataset.projectId);
      const next = navTarget(dir, { ...snapshot, programIndex: row, treeIndex: col });
      [...this.plane.querySelectorAll("button")].find((button) => button.dataset.projectId === next?.id)?.focus();
      return;
    }
    const target = navTarget(dir, snapshot);
    if (target) this.goCell(target.id, dir === "L" || dir === "R");
  }

  mapPoint(event) {
    const bounds = this.plane.getBoundingClientRect();
    const { x, y, scale } = this.mapLayout;
    return { x: x + (event.clientX - bounds.left) / scale, y: y + (event.clientY - bounds.top) / scale };
  }

  onMapPointerDown(event) {
    if (event.button !== 0 || !event.isPrimary) return;
    const point = this.mapPoint(event);
    const rect = this.lastSnapshot.camera.viewportWorldRect();
    const inside = point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
    this.mapDrag = { id: event.pointerId, start: point, scale: this.mapLayout.scale, x: event.clientX, y: event.clientY, offsetX: inside ? rect.x + rect.width / 2 - point.x : 0, offsetY: inside ? rect.y + rect.height / 2 - point.y : 0, moved: false };
  }

  onMapPointerMove(event) {
    if (!this.mapDrag || event.pointerId !== this.mapDrag.id) return;
    const drag = this.mapDrag;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
      drag.moved = true;
      this.plane.setPointerCapture(event.pointerId);
    }
    this.actions.panTo(
      drag.start.x + (event.clientX - drag.x) / drag.scale + drag.offsetX,
      drag.start.y + (event.clientY - drag.y) / drag.scale + drag.offsetY
    );
  }

  onMapPointerUp(event) {
    if (!this.mapDrag || event.pointerId !== this.mapDrag.id) return;
    const drag = this.mapDrag;
    this.mapDrag = null;
    if (drag.moved) {
      this.suppressMapClick = true;
      setTimeout(() => { this.suppressMapClick = false; }, 0);
    } else if (!event.target.closest("[data-project-id]")) {
      const point = this.mapPoint(event);
      this.actions.panTo(point.x, point.y);
    }
  }

  render(snapshot) {
    if (!snapshot) return;
    this.lastSnapshot = snapshot;
    const { projectId, placements, world, camera, programs } = snapshot;
    // As in UX's updateSteps, leave focused controls mounted while the camera moves.
    const chromeKey = JSON.stringify([projectId, snapshot.mode, programs]);
    if (chromeKey !== this.chromeKey) {
      this.chromeKey = chromeKey;
      this.renderChrome(snapshot);
    }
    if (this.map.hidden) return;
    if (!placements.length) this.mapStatus.textContent = "Деревьев пока нет";
    const scroll = this.plane.parentElement;
    const rect = camera.viewportWorldRect();
    const padX = Math.max(1, world.width * .04);
    const padY = Math.max(1, world.height * .04);
    // Match the UX minimap: include the viewport even when it extends past the trees.
    const x = Math.min(world.x - padX, rect.x - padX);
    const y = Math.min(world.y - padY, rect.y - padY);
    const width = Math.max(world.x + world.width, rect.x + rect.width) + padX - x;
    const height = Math.max(world.y + world.height, rect.y + rect.height) + padY - y;
    const scale = Math.max(1, scroll.clientWidth - 4) / width;
    this.mapLayout = { x, y, scale: Math.min(scale, Math.max(1, scroll.clientHeight - 4) / height) };
    const bounds = this.mapLayout;
    const ratio = bounds.scale;
    this.plane.style.width = `${width * ratio}px`;
    this.plane.style.height = `${height * ratio}px`;
    const layoutKey = JSON.stringify([bounds, placements]);
    if (layoutKey !== this.layoutKey) {
      const focusedId = this.plane.contains(document.activeElement) ? document.activeElement.dataset.projectId : null;
      this.plane.replaceChildren();
      for (const region of placements) {
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "lab-navigation__map-tree";
        tile.dataset.projectId = region.id;
        tile.title = region.title;
        tile.setAttribute("aria-label", `Открыть дерево ${region.title}`);
        tile.style.cssText = `left:${(region.x - bounds.x) * ratio}px;top:${(region.y - bounds.y) * ratio}px;width:${Math.max(3, region.width * ratio)}px;height:${Math.max(3, region.height * ratio)}px`;
        for (const node of region.nodes || []) {
          const miniNode = document.createElement("span");
          miniNode.className = "lab-navigation__map-node";
          miniNode.setAttribute("aria-hidden", "true");
          miniNode.style.cssText = `left:${(node.x - region.x) * ratio}px;top:${(node.y - region.y) * ratio}px;width:${Math.max(2, node.width * ratio)}px;height:${Math.max(2, node.height * ratio)}px`;
          tile.append(miniNode);
        }
        this.plane.append(tile);
      }
      if (focusedId) [...this.plane.children].find((tile) => tile.dataset.projectId === focusedId)?.focus({ preventScroll: true });
      this.layoutKey = layoutKey;
    }

    this.plane.querySelector(".lab-navigation__map-viewport")?.remove();
    if (placements.length) {
      const frame = document.createElement("span");
      frame.className = "lab-navigation__map-viewport";
      frame.style.cssText = `left:${(rect.x - bounds.x) * ratio}px;top:${(rect.y - bounds.y) * ratio}px;width:${rect.width * ratio}px;height:${rect.height * ratio}px`;
      this.plane.append(frame);
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;
      const location = placements.find((region) => centerX >= region.x && centerX <= region.x + region.width && centerY >= region.y && centerY <= region.y + region.height);
      for (const tile of this.plane.querySelectorAll(".lab-navigation__map-tree")) {
        if (tile.dataset.projectId === location?.id) tile.setAttribute("aria-current", "location");
        else tile.removeAttribute("aria-current");
      }
      const row = programs.find((program) => program.entries.some((entry) => entry.id === location?.id));
      const index = row?.entries.findIndex((entry) => entry.id === location.id);
      this.mapStatus.textContent = row ? `Текущее: ${row.title} · ${row.entries[index].name || `дерево ${index + 1}`}` : "Центр холста вне дерева";
      this.mapStatus.title = this.mapStatus.textContent;
    }
  }

  renderChrome({ projectId, projectTitle, programTitle, entries, programs, treeIndex, programIndex, mode }) {
    this.crumbs.replaceChildren();
    for (const [key, label, current] of [
      ["home", "⌂", mode === "chief"],
      ...(projectId ? [["program", programTitle, mode === "teamlead"], ["tree", entries[treeIndex]?.name || `дерево ${treeIndex + 1}`, mode === "researcher"]] : []),
    ]) {
      if (this.crumbs.childElementCount) this.crumbs.append(this.separator());
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.crumb = key;
      button.textContent = label;
      button.title = key === "tree" ? projectTitle : key === "home" ? "Все проекты" : label;
      if (key === "home") {
        const icon = document.createElement("span");
        icon.className = "liquid-icon liquid-icon--Home";
        icon.setAttribute("aria-hidden", "true");
        button.replaceChildren(icon);
        button.setAttribute("aria-label", button.title);
      }
      if (current) button.setAttribute("aria-current", "page");
      this.crumbs.append(button);
    }
    for (const button of this.neighbors.children) {
      const dir = button.dataset.direction;
      const target = projectId && navTarget(dir, { programs, programIndex, treeIndex });
      button.hidden = !target;
      if (!target) continue;
      const row = programs.find((program) => program.entries.includes(target));
      button.dataset.projectId = target.id;
      button.textContent = `${{ L: "←", R: "→", U: "↑", D: "↓" }[dir]} ${row.title} · ${target.name || `дерево ${row.entries.indexOf(target) + 1}`}: ${target.title}`;
      button.title = button.textContent;
    }
    const visiblePrograms = programs.flatMap((program, i) =>
      columnInRow(programs, i, treeIndex) < 0 ? [] : [this.railButton(program, i)]);
    this.rail.replaceChildren(...visiblePrograms);
    this.rail.hidden = visiblePrograms.length === 0;
    this.treeRail.replaceChildren(...entries.map((entry, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.projectId = entry.id;
      button.title = `${entry.name || `Дерево ${i + 1}`}: ${entry.title}`;
      button.setAttribute("aria-label", button.title);
      if (entry.id === projectId) button.setAttribute("aria-current", "location");
      button.disabled = entry.hidden;
      return button;
    }));
    this.treeRail.hidden = !entries.some((entry) => !entry.hidden);
    if (this.directory.matches(":popover-open")) this.renderDirectory(snapshot.directoryPrograms);
  }

  separator() {
    const el = document.createElement("span");
    el.textContent = "/";
    el.setAttribute("aria-hidden", "true");
    return el;
  }

  railButton(program, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.programIndex = String(index);
    button.title = program.title;
    button.setAttribute("aria-label", `Открыть программу ${program.title}`);
    if (index === this.lastSnapshot.programIndex) button.setAttribute("aria-current", "location");
    return button;
  }

}
