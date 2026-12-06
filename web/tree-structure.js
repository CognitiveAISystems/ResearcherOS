/** Hierarchical visibility and navigation for the research canvas. */
export function createTreeStructure(host, actions) {
  const root = document.createElement('section');
  root.className = 'tree-structure';
  root.innerHTML = `<button type="button" class="tree-structure__toggle" aria-expanded="false"><span class="liquid-icon liquid-icon--TreeList" aria-hidden="true"></span> Структура</button>
    <div class="tree-structure__panel" hidden><header><strong>Структура исследований</strong><button type="button" data-expand>Свернуть все</button><button type="button" data-visibility>Скрыть все</button></header><div class="tree-structure__list"></div></div>`;
  host.append(root);
  const toggle = root.querySelector('.tree-structure__toggle');
  const panel = root.querySelector('.tree-structure__panel');
  const list = root.querySelector('.tree-structure__list');
  const expanded = new Set();
  let current = null, initialized = false;
  const close = () => { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
  toggle.onclick = () => { panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded', String(!panel.hidden)); if (!panel.hidden && current) render(current); };
  document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(); toggle.focus(); } });
  function makeButton(text, label, action) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = text;
    button.title = label; button.setAttribute('aria-label', label); button.onclick = action; return button;
  }
  function iconButton(icon, label, action) {
    const button = makeButton('', label, action);
    button.innerHTML = `<span class="liquid-icon liquid-icon--${icon}" aria-hidden="true"></span>`;
    return button;
  }
  function render(data) {
    current = data;
    if (panel.hidden) return;
    const groups = [...new Set(data.regions.map(region => region.row))].sort((a,b) => a-b).map(row => ({
      row, regions:data.regions.filter(region => region.row === row).sort((a,b) => a.column-b.column),
    }));
    if (!initialized) { groups.forEach(group => expanded.add(group.row)); initialized = true; }
    const allOpen = groups.length > 0 && groups.every(group => expanded.has(group.row));
    root.querySelector('[data-expand]').textContent = allOpen ? 'Свернуть все' : 'Развернуть все';
    root.querySelector('[data-expand]').onclick = () => {
      if (allOpen) expanded.clear(); else groups.forEach(group => expanded.add(group.row));
      render(current);
    };
    const anyHidden = data.regions.some(region => data.hiddenIds.has(region.projectId));
    root.querySelector('[data-visibility]').textContent = anyHidden ? 'Показать все' : 'Скрыть все';
    root.querySelector('[data-visibility]').onclick = () => actions.visibility(data.regions.map(region => region.projectId), anyHidden);
    list.replaceChildren();
    for (const group of groups) {
      const wrapper = document.createElement('section'); wrapper.className = 'tree-structure__group';
      const header = document.createElement('div'); header.className = 'tree-structure__row';
      const name = group.regions[0].projectTitle || 'Проект';
      const open = expanded.has(group.row);
      const expand = makeButton(open ? '▾' : '▸', `${open ? 'Свернуть' : 'Развернуть'}: ${name}`, () => {
        if (expanded.has(group.row)) expanded.delete(group.row); else expanded.add(group.row); render(current);
      });
      expand.setAttribute('aria-expanded', String(open));
      const title = document.createElement('strong'); title.textContent = name;
      const visible = group.regions.filter(region => !data.hiddenIds.has(region.projectId));
      const count = visible.length;
      const eye = iconButton(count === 0 ? 'Hide' : 'Show', `${name}: видно ${count} из ${group.regions.length}`, () => actions.visibility(group.regions.map(region => region.projectId), count !== group.regions.length));
      if (count > 0 && count < group.regions.length) eye.classList.add('is-mixed');
      const center = iconButton('Aim', `Центрировать ${name}`, () => actions.centerRow(group.row)); center.disabled = !count;
      const add = iconButton('Plus', `Новое дерево: ${name}`, () => actions.createTree(group.regions[0].projectId));
      add.disabled = group.regions[0].projectId.startsWith('composite:');
      header.append(expand, title, add, eye, center); wrapper.append(header);
      if (open) for (const region of group.regions) {
        const row = document.createElement('div'); row.className = 'tree-structure__row is-tree';
        const label = document.createElement('div'); label.className = 'tree-structure__tree-label';
        const title = document.createElement('span'); title.textContent = region.title;
        const index = document.createElement('small'); index.textContent = `дерево ${region.column + 1}`;
        const hidden = data.hiddenIds.has(region.projectId);
        const eye = iconButton(hidden ? 'Hide' : 'Show', `${hidden ? 'Показать' : 'Скрыть'}: ${region.title}`, () => actions.visibility([region.projectId], hidden));
        const center = iconButton('Aim', `Центрировать: ${region.title}`, () => actions.centerTree(region.projectId)); center.disabled = hidden;
        label.append(title, index); row.append(label, eye, center); wrapper.append(row);
      }
      list.append(wrapper);
    }
  }
  return {render};
}
