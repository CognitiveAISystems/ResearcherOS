/** Compact, spatial overview of the live laboratory canvas. */
export function overviewGeometry(world, camera, width = 240, height = 145, zoomFactor = 1) {
  const w = Math.max(1, world.width), h = Math.max(1, world.height);
  const scale = Math.min((width - 12) / w, (height - 12) / h) * zoomFactor;
  const x = (width - w * scale) / 2 - (world.x || 0) * scale;
  const y = (height - h * scale) / 2 - (world.y || 0) * scale;
  const viewport = camera.viewportSize();
  const zoom = Math.max(camera.scale, .00001);
  return { scale, x, y, viewport: { x: x - camera.x / zoom * scale, y: y - camera.y / zoom * scale, width: viewport.width / zoom * scale, height: viewport.height / zoom * scale } };
}

export function createTreeOverview(host, { focusTree, restoreTree }) {
  const mapWidth = 226, mapHeight = 130;
  const root = document.createElement('section');
  root.className = 'tree-overview';
  root.setAttribute('aria-label', 'Навигация по деревьям');
  root.innerHTML = `<button type="button" class="tree-overview__toggle" aria-expanded="false" aria-controls="tree-overview-panel" title="Навигация по деревьям"><span class="liquid-icon liquid-icon--Map" aria-hidden="true"></span><span class="sr-only">Навигация по деревьям</span></button><div class="tree-overview__zoom"><button type="button" data-zoom-in title="Увеличить" aria-label="Увеличить">+</button><button type="button" data-zoom-out title="Уменьшить" aria-label="Уменьшить">−</button></div><div class="tree-overview__panel" id="tree-overview-panel" hidden><div class="tree-overview__map" aria-label="Расположение деревьев"></div><div class="tree-overview__status"></div><button type="button" class="tree-overview__hidden" aria-expanded="false" hidden></button><div class="tree-overview__hidden-list" hidden></div></div>`;
  host.append(root);
  const toggle = root.querySelector('.tree-overview__toggle');
  const panel = root.querySelector('.tree-overview__panel');
  const map = root.querySelector('.tree-overview__map');
  const hiddenButton = root.querySelector('.tree-overview__hidden');
  const hiddenList = root.querySelector('.tree-overview__hidden-list');
  let current = null;
  let mapZoom = 1;
  let pointer = null;
  let ignoreClick = false;
  root.querySelector('[data-zoom-in]').onclick = () => current?.camera?.zoomBy(1.25);
  root.querySelector('[data-zoom-out]').onclick = () => current?.camera?.zoomBy(1 / 1.25);
  function geometry() { return overviewGeometry(current.layout.bbox, current.camera, map.clientWidth || mapWidth, map.clientHeight || mapHeight, mapZoom); }
  function moveCamera(clientX, clientY, offsetX = 0, offsetY = 0) {
    if (!current?.camera) return;
    const rect = map.getBoundingClientRect();
    const g = geometry();
    const wx = (clientX - rect.left - g.x) / g.scale + offsetX;
    const wy = (clientY - rect.top - g.y) / g.scale + offsetY;
    const size = current.camera.viewportSize();
    current.camera.x = size.width / 2 - wx * current.camera.scale;
    current.camera.y = size.height / 2 - wy * current.camera.scale;
    current.camera._apply();
  }
  map.addEventListener('pointerdown', event => {
    if (!current || event.button !== 0 || !event.isPrimary) return;
    const rect = map.getBoundingClientRect();
    const g = geometry();
    const wx = (event.clientX - rect.left - g.x) / g.scale;
    const wy = (event.clientY - rect.top - g.y) / g.scale;
    const v = current.camera.viewportWorldRect();
    const inside = wx >= v.x && wx <= v.x + v.width && wy >= v.y && wy <= v.y + v.height;
    pointer = {id:event.pointerId, x:event.clientX, y:event.clientY, moved:false,
      offsetX:inside ? v.x + v.width / 2 - wx : 0, offsetY:inside ? v.y + v.height / 2 - wy : 0};
  });
  map.addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!pointer.moved) {
      if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 4) return;
      pointer.moved = true;
      map.setPointerCapture(event.pointerId);
    }
    moveCamera(event.clientX, event.clientY, pointer.offsetX, pointer.offsetY);
  });
  map.addEventListener('pointerup', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const drag = pointer; pointer = null;
    if (drag.moved) {
      ignoreClick = true;
      setTimeout(() => { ignoreClick = false; }, 0);
    } else if (!event.target.closest('button')) moveCamera(event.clientX, event.clientY);
  });
  map.addEventListener('pointercancel', () => { pointer = null; });
  map.addEventListener('wheel', event => {
    event.preventDefault(); event.stopPropagation();
    mapZoom = Math.max(.5, Math.min(3, mapZoom * Math.exp(-event.deltaY * .0015)));
    if (current) render(current);
  }, {passive:false});
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden && current) render(current);
  });
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => { if (!panel.hidden && current) render(current); }).observe(map);
  } else {
    window.addEventListener('resize', () => { if (!panel.hidden && current) render(current); });
  }
  hiddenButton.addEventListener('click', () => {
    hiddenList.hidden = !hiddenList.hidden;
    hiddenButton.setAttribute('aria-expanded', String(!hiddenList.hidden));
  });
  function updateCamera(camera) {
    if (!current || panel.hidden || !camera) return;
    const rect = map.querySelector('.tree-overview__viewport');
    if (!rect) return;
    const v = overviewGeometry(current.layout.bbox, camera, map.clientWidth || mapWidth, map.clientHeight || mapHeight, mapZoom).viewport;
    Object.assign(rect.style, {left:`${v.x}px`,top:`${v.y}px`,width:`${v.width}px`,height:`${v.height}px`});
  }
  function updateActive(activeId) {
    if (!current) return;
    current.activeId = activeId;
    for (const tile of map.querySelectorAll('.tree-overview__tree')) {
      if (tile.dataset.projectId === activeId) tile.setAttribute('aria-current', 'location');
      else tile.removeAttribute('aria-current');
    }
    const active = current.layout?.projectRegions?.[activeId];
    const status = root.querySelector('.tree-overview__status');
    status.textContent = active ? `Текущее: ${active.projectTitle} · дерево ${active.column + 1}` : 'Центр холста вне дерева';
    status.title = status.textContent;
  }
  function render(data) {
    current = data;
    if (panel.hidden || !data?.layout || !data.camera) return;
    const {layout, camera, activeId, hiddenTrees} = data;
    const g = geometry();
    const hiddenIds = new Set(hiddenTrees.map(tree => tree.id));
    map.replaceChildren();
    for (const placement of layout.placements) {
      if (hiddenIds.has(placement.project.id)) continue;
      const region = placement.region;
      const tile = document.createElement('button');
      tile.type = 'button'; tile.className = 'tree-overview__tree';
      tile.dataset.projectId = placement.project.id;
      tile.setAttribute('aria-label', `Открыть дерево: ${region.title}`);
      tile.title = region.title;
      if (placement.project.id === activeId) tile.setAttribute('aria-current', 'location');
      Object.assign(tile.style, {left:`${g.x + region.x*g.scale+2}px`,top:`${g.y + region.y*g.scale+2}px`,width:`${Math.max(1,region.width*g.scale-4)}px`,height:`${Math.max(1,region.height*g.scale-4)}px`});
      for (const [id, pos] of Object.entries(placement.positions)) {
        const mark = document.createElement('span'); mark.className = 'tree-overview__node';
        const size = placement.nodeSizes[id] || {w:300, h:100};
        Object.assign(mark.style,{left:`${(pos.x-region.x-size.w/2)*g.scale-2}px`,top:`${(pos.y-region.y-size.h/2)*g.scale-2}px`,width:`${Math.max(1,size.w*g.scale)}px`,height:`${Math.max(1,size.h*g.scale)}px`});
        tile.append(mark);
      }
      tile.addEventListener('click', () => { if (!ignoreClick) focusTree(placement.project.id); });
      map.append(tile);
    }
    const viewport = document.createElement('div'); viewport.className = 'tree-overview__viewport'; viewport.setAttribute('aria-hidden','true'); map.append(viewport);
    updateActive(activeId);
    hiddenButton.hidden = !hiddenTrees.length;
    hiddenButton.textContent = `Скрытые деревья: ${hiddenTrees.length}`;
    hiddenList.replaceChildren();
    for (const tree of hiddenTrees) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = tree.title; button.title = `Показать: ${tree.title}`;
      button.addEventListener('click', () => restoreTree(tree.id)); hiddenList.append(button);
    }
    if (!hiddenTrees.length) { hiddenList.hidden = true; hiddenButton.setAttribute('aria-expanded', 'false'); }
    updateCamera(camera);
  }
  return {render, updateCamera, updateActive};
}
