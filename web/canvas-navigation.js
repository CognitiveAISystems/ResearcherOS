import { gridNeighbor } from './research-grid.js';

/** Camera-independent breadcrumbs and matrix navigation. */
export function createCanvasNavigation(host, actions) {
  const root = document.createElement('div');
  root.className = 'canvas-navigation';
  root.innerHTML = `<nav class="canvas-navigation__crumbs" aria-label="Путь к дереву"></nav>
    <div class="canvas-navigation__rows" aria-label="Проекты"></div>
    <div class="canvas-navigation__columns" aria-label="Деревья"></div>
    <div class="canvas-navigation__hints"></div>`;
  host.append(root);
  const crumbs = root.querySelector('.canvas-navigation__crumbs');
  const rowsEl = root.querySelector('.canvas-navigation__rows');
  const columnsEl = root.querySelector('.canvas-navigation__columns');
  const hints = root.querySelector('.canvas-navigation__hints');
  function button(text, label, action) {
    const element = document.createElement('button');
    element.type = 'button'; element.textContent = text;
    element.title = label; element.setAttribute('aria-label', label);
    element.addEventListener('click', action);
    return element;
  }
  function render(regions, activeId, hiddenIds, mode, trail = []) {
    const active = regions.find(region => region.projectId === activeId);
    root.hidden = !active;
    if (!active) return;
    crumbs.replaceChildren(); rowsEl.replaceChildren(); columnsEl.replaceChildren(); hints.replaceChildren();
    const home = button('⌂', 'Все проекты', actions.home);
    home.innerHTML = '<span class="liquid-icon liquid-icon--Home" aria-hidden="true"></span>';
    const project = button(active.projectTitle, active.projectTitle, actions.project);
    const tree = button(`дерево ${active.column + 1}`, active.title, actions.tree);
    const current = mode === 'chief' ? home : mode === 'teamlead' ? project : tree;
    if (!trail.length) current.setAttribute('aria-current', 'page');
    const separator = () => { const span = document.createElement('span'); span.textContent = '/'; span.setAttribute('aria-hidden', 'true'); return span; };
    crumbs.append(home, separator(), project, separator(), tree);
    trail.forEach((group, index) => {
      const crumb = button(group.title, group.title, () => actions.subgraph(index + 1));
      if (index === trail.length - 1) crumb.setAttribute('aria-current', 'page');
      crumbs.append(separator(), crumb);
    });
    const rowIndices = [...new Set(regions.map(region => region.row))].sort((a,b) => a-b);
    for (const row of rowIndices) {
      const candidates = regions.filter(region => region.row === row && !hiddenIds.has(region.projectId)).sort((a,b) => a.column-b.column);
      const target = candidates.find(region => region.column === active.column) || candidates.at(-1);
      const step = button('•', target ? target.projectTitle : `Проект ${row + 1}`, () => target && actions.select(target.projectId, false));
      step.disabled = !target;
      if (row === active.row) step.setAttribute('aria-current', 'location');
      rowsEl.append(step);
    }
    for (const region of regions.filter(item => item.row === active.row).sort((a,b) => a.column-b.column)) {
      const step = button('•', region.title, () => actions.select(region.projectId, mode === 'teamlead'));
      step.disabled = hiddenIds.has(region.projectId);
      if (region.projectId === activeId) step.setAttribute('aria-current', 'location');
      columnsEl.append(step);
    }
    for (const [direction, arrow] of [['left','←'], ['right','→'], ['up','↑'], ['down','↓']]) {
      const id = gridNeighbor(regions, activeId, direction, hiddenIds);
      if (!id) continue;
      const target = regions.find(region => region.projectId === id);
      const hint = button(`${arrow} ${target.projectTitle} · дерево ${target.column + 1}: ${target.title}`,
        target.title, () => actions.select(id, mode === 'teamlead' && (direction === 'left' || direction === 'right')));
      hint.className = `canvas-navigation__hint is-${direction}`;
      hints.append(hint);
    }
  }
  return {render};
}
