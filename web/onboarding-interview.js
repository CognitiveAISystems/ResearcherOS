import { formatAgentChatReply } from "./chat-markdown.js";
import { initVoiceInput, readChatAttachment } from "./chat-input-tools.js";
import { bindModelSettings, codexOptions } from './chat-model-settings.js';
import { KoiApi } from "./api.js";
import { appendTreeEdge, treeEdgeDefs } from './tree-edges.js';
import { mountChildOutlet, canvasTools, bindCanvasTitle, showChildTypes, canvasChildForm, MindmapCamera, openNodeMenu, treeNodeSize } from './lab-canvas.js';

const TYPE_LABELS = {
  topic: 'Тема', direction: 'Направление', program: 'Инженерное решение',
  problem: 'Проблема', cause: 'Причина', remediation: 'Гипотеза',
  cause_evidence: 'Доказательство', method: 'Метод', experiment: 'Эксперимент',
};
const CHILD_TYPES = { topic: ['problem', 'direction', 'program'], problem: ['method', 'program'], direction: ['method', 'program'], program: ['program', 'method'], method: [] };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

async function post(url, payload) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, language: document.documentElement.lang }), signal: AbortSignal.timeout(280000),
    });
  } catch (problem) {
    if (problem.name === 'TimeoutError' || problem.name === 'AbortError') throw new Error('Не удалось дождаться ответа агента. Повтори отправку или выбери другого агента.');
    throw problem;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || 'Не удалось продолжить интервью.');
  return data;
}

function layoutNodes(nodes) {
  const children = new Map();
  const ids = new Set(nodes.map(node => node.id));
  for (const node of nodes) {
    const parent = ids.has(node.parent_id) ? node.parent_id : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(node);
  }
  const sizes = new Map(nodes.map(node => [node.id, treeNodeSize(node.type, node.title)]));
  const levels = [];
  function measure(node, depth) {
    levels[depth] = Math.max(levels[depth] || 0, sizes.get(node.id).h);
    for (const child of children.get(node.id) || []) measure(child, depth + 1);
  }
  for (const root of children.get(null) || []) measure(root, 0);
  const tops = [38];
  levels.forEach((height, depth) => tops.push(tops[depth] + height + 66));
  const positions = new Map();
  let cursor = 0;
  function place(node, depth) {
    const kids = children.get(node.id) || [];
    kids.forEach(child => place(child, depth + 1));
    const x = kids.length
      ? (positions.get(kids[0].id).x + positions.get(kids.at(-1).id).x) / 2
      : (cursor++ * 336 + 170);
    const size = sizes.get(node.id);
    positions.set(node.id, { x, y: tops[depth] + size.h / 2, ...size });
  }
  (children.get(null) || []).forEach(node => place(node, 0));
  return positions;
}

function renderTree(world, nodes, empty, pendingId, positions, actions = null) {
  world.querySelectorAll('.onboarding-interview__node, .canvas-child-ghost, .canvas-child-type-menu').forEach((node) => node.remove());
  const svg = world.querySelector('.onboarding-interview__edges');
  empty.hidden = nodes.length > 0;
  for (const node of nodes) {
    const point = positions.get(node.id);
    const { w: width, h: height, round: radius } = point;
    const card = el('div', `map-node onboarding-interview__node ${node.type}`);
    card.dataset.nodeId = node.id;
    if (node.id === pendingId) card.classList.add('is-pending');
    card.style.left = `${point.x}px`;
    card.style.top = `${point.y}px`;
    card.style.width = `${width}px`;
    card.style.height = `${height}px`;
    card.style.borderRadius = radius;
    card.title = node.description;
    card.append(el('span', 'node-label', TYPE_LABELS[node.type]), el('span', 'node-title', node.title));
    if (actions) {
      card.tabIndex = 0;
      card.setAttribute('aria-label', `${node.title}. Двойной щелчок или Enter — редактировать`);
      const title = card.querySelector('.node-title');
      const select = () => actions.select(card);
      bindCanvasTitle(card, title, node, select, () => {}, true, value => actions.rename(node, value), 'Имя узла');
      card.onkeydown = event => {
        if (event.key === 'Enter' && event.target === card) {
          event.preventDefault();
          select();
          card.dispatchEvent(new MouseEvent('dblclick'));
        }
      };
      const types = CHILD_TYPES[node.type] || [];
      if (types.length) {
        const plus = el('button', 'plus canvas-node-plus');
        plus.type = 'button';
        plus.hidden = true;
        plus.setAttribute('aria-label', 'Добавить узел');
        plus.innerHTML = '<span class="liquid-icon liquid-icon--Plus" aria-hidden="true"></span>';
        let ghost;
        const clear = () => ghost?.remove();
        const preview = type => {
          clear();
          const draft = { id: '__draft__', parent_id: node.id, type, title: 'Новый узел' };
          const pos = layoutNodes([...nodes, draft]).get(draft.id);
          ghost = el('div', `canvas-child-ghost node ghost graph-color-${type}`);
          ghost.append(el('b', '', TYPE_LABELS[type]), el('div', 'card'));
          ghost.lastChild.append(el('span', '', draft.title));
          ghost.style.left = `${pos.x - 150}px`;
          ghost.style.top = `${pos.y - pos.h / 2}px`;
          world.append(ghost);
        };
        const open = drop => {
          select();
          return showChildTypes(world, plus, types, TYPE_LABELS, type => actions.add(node, type), drop, preview, clear);
        };
        plus.onclick = event => { event.stopPropagation(); open(); };
        card.style.setProperty('--node-card-height', `${height}px`);
        mountChildOutlet(card, world.parentElement, svg, 'onboard-arrow-topic', open);
        card.append(plus);
      }
      const menu = el('div', 'node-action-menu'); menu.popover = 'auto';
      menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', 'Действия с узлом');
      for (const type of CHILD_TYPES[node.type] || []) {
        const choice = el('button', '', `Добавить: ${TYPE_LABELS[type]}`);
        choice.type = 'button'; choice.dataset.nodeType = type;
        choice.addEventListener('click', event => { event.stopPropagation(); menu.hidePopover(); actions.add(node, type); });
        menu.append(choice);
      }
      const edit = el('button', '', 'Редактировать узел');
      edit.type = 'button';
      edit.addEventListener('click', () => { menu.hidePopover(); actions.edit(node); });
      menu.append(edit);
      const openMenu = event => openNodeMenu(event, menu, () => {
        if (menu.matches(':popover-open')) { menu.hidePopover(); return; }
        menu.showPopover();
        const anchor = card.getBoundingClientRect(); const rect = menu.getBoundingClientRect();
        const left = anchor.right + rect.width + 16 <= innerWidth ? anchor.right + 8 : anchor.left - rect.width - 8;
        menu.style.left = `${Math.max(8, left)}px`;
        menu.style.top = `${Math.max(8, Math.min(anchor.bottom - rect.height, innerHeight - rect.height - 8))}px`;
        menu.querySelector('button')?.focus();
      });
      card.addEventListener('contextmenu', openMenu);
      card.append(menu);
      if (node.id === actions.tutorialId) {
        card.classList.add('is-tutorial');
        card.addEventListener('mouseenter', actions.discover, { once: true });
        card.addEventListener('focusin', actions.discover, { once: true });
      }
    }
    world.append(card);
  }
  drawEdges(svg, nodes, positions);
}

function drawEdges(svg, nodes, positions) {
  svg.innerHTML = treeEdgeDefs('onboard-arrow');
  for (const node of nodes) {
    if (!node.parent_id || !positions.has(node.parent_id)) continue;
    const point = positions.get(node.id);
    const parent = positions.get(node.parent_id);
    const parentHeight = parent.h;
    appendTreeEdge(svg, { x: parent.x, y: parent.y + parentHeight / 2 },
      { x: point.x, y: point.y - point.h / 2 }, { node_type: node.type }, 'onboard-arrow');
  }
}

export function renderExistingTree(container, nodes, branch) {
  const frame = el('div', 'desktop-onboarding__tree-frame');
  const viewport = el('div', 'desktop-onboarding__tree-map');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', 'Дерево исследования');
  const branchLabel = el('p', 'desktop-onboarding__tree-branch', branch ? `Ветка: ${branch}` : 'Локальное дерево');
  branchLabel.title = branch || 'Локальное дерево';
  frame.append(viewport, branchLabel);
  container.append(frame);
  if (!nodes.length) {
    viewport.classList.add('is-empty');
    viewport.append(el('p', 'desktop-onboarding__lead', 'В этом дереве пока нет узлов.'));
    return () => {};
  }
  const world = el('div', 'onboarding-interview__world mindmap');
  world.innerHTML = `<svg class="onboarding-interview__edges" aria-hidden="true"></svg>`;
  const positions = layoutNodes(nodes);
  renderTree(world, nodes, { hidden: true }, null, positions);
  const width = Math.max(...[...positions.values()].map(point => point.x)) + 170;
  const height = Math.max(...[...positions.values()].map(point => point.y + point.h / 2 + 38));
  world.style.width = `${width}px`;
  world.style.height = `${height}px`;
  world.querySelector('svg').setAttribute('viewBox', `0 0 ${width} ${height}`);
  viewport.append(world);
  const view = treeCamera(frame, viewport, world);
  view.resize(width, height);
  return view.disconnect;
}

function treeCamera(frame, viewport, world) {
  const toolbar = el('div', 'desktop-onboarding__tree-tools');
  const camera = new MindmapCamera(viewport, world);
  let bounds;
  const fit = () => {
    if (!bounds) return;
    camera.setWorldBounds(bounds);
    camera.minScale = Math.min(camera.minScale, 0.5);
    camera.maxScale = 1;
    camera.fitWorld(64);
    camera.maxScale = 2;
  };
  for (const [path, label, action] of [
    ['M5 12h14', 'Уменьшить дерево', () => camera.zoomBy(1 / 1.25)],
    ['M5 12h14M12 5v14', 'Увеличить дерево', () => camera.zoomBy(1.25)],
    ['M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5', 'Показать целиком', fit],
  ]) {
    const control = el('button', 'desktop-onboarding__button');
    control.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
    control.type = 'button';
    control.setAttribute('aria-label', label);
    control.title = label;
    control.addEventListener('click', action);
    toolbar.append(control);
  }
  viewport.addEventListener('keydown', event => {
    if (event.target !== viewport) return;
    const delta = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[event.key];
    if (!delta) return;
    event.preventDefault();
    camera.x += delta[0];
    camera.y += delta[1];
    camera._apply();
  });
  frame.append(toolbar);
  const observer = new ResizeObserver(fit);
  observer.observe(viewport);
  return {
    camera,
    resize(width, height) {
      toolbar.hidden = !width;
      if (!width) { bounds = null; camera.restoreView({ x: 0, y: 0, scale: 1 }); return; }
      if (bounds?.width === width && bounds.height === height) return;
      bounds = { x: 0, y: 0, width, height };
      fit();
    },
    disconnect: () => observer.disconnect(),
  };
}


export async function runOnboardingInterview({ overlay, repoPath = null, workspaceRoot = null, onBack, onClose = onBack, onCreated, program, branch, localProject = null, onboarding = false }) {
  const previousFocus = document.activeElement;
  const shell = el('dialog', 'desktop-onboarding__shell onboarding-interview');
  shell.setAttribute('role', 'dialog');
  shell.setAttribute('aria-modal', 'true');
  shell.setAttribute('aria-labelledby', 'tree-interview-title');
  shell.innerHTML = `
    <header class="desktop-onboarding__header">
      <div class="onboarding-interview__top"><button class="onboarding-interview__back" type="button">← Назад</button><p id="tree-interview-title" class="desktop-onboarding__eyebrow">ResearcherOS</p><span class="onboarding-interview__repo">Репозиторий <strong></strong></span><button class="onboarding-interview__close" type="button" aria-label="Закрыть настройку" title="Закрыть настройку">×</button></div>
      <div class="onboarding-interview__toolbar"><ol class="desktop-onboarding__steps" aria-label="Этапы интервью"></ol><button class="onboarding-interview__back" data-restart type="button">Начать заново</button></div>
      <p class="onboarding-interview__step-hint" role="status"></p>
    </header>
    <div class="onboarding-interview__body">
      <section class="onboarding-interview__chat" aria-label="Интервью">
        <div class="onboarding-interview__tabs view-control" role="group" aria-label="Чат или бриф"><div class="view-control__segmented"><button class="view-control__seg is-active" data-panel="chat" type="button" aria-pressed="true">Чат</button><button class="view-control__seg onboarding-interview__brief-toggle" data-panel="brief" type="button" aria-pressed="false" disabled>Бриф</button></div></div>
        <div class="onboarding-interview__brief-panel" aria-label="Бриф построения дерева" role="region" hidden></div>
        <div class="onboarding-interview__messages" role="log" aria-live="polite"></div>
        <div class="onboarding-interview__composer">
          <div class="onboarding-interview__input-wrap agent-chat-composer">
            <textarea id="tree-interview-answer" class="onboarding-interview__input agent-chat-input" rows="1" placeholder="Ваш ответ…" aria-label="Ваш ответ"></textarea>
            <ul class="agent-chat-attachments" aria-label="Вложения" hidden></ul>
            <div class="agent-chat-composer-toolbar"><div class="onboarding-interview__agent-controls agent-chat-composer-configuration">
              <div class="agent-cli-picker"><select class="agent-cli-select" aria-label="Выбрать агента"></select></div>
              <button class="agent-chat-tool onboarding-interview__settings" type="button" aria-label="Параметры модели" title="Параметры модели" aria-expanded="false" aria-controls="interview-model-settings"><span class="liquid-icon liquid-icon--Settings" aria-hidden="true"></span></button>
            </div>
            <div class="agent-chat-composer-actions">
              <input type="file" multiple hidden>
              <button type="button" class="agent-chat-tool" data-attach aria-label="Прикрепить файлы"><span class="liquid-icon liquid-icon--Clip2" aria-hidden="true"></span></button>
              <button type="button" class="agent-chat-mic" data-voice-input="tree-interview-answer" aria-label="Начать запись речи"><span class="liquid-icon liquid-icon--Mic" aria-hidden="true"></span><span class="agent-chat-mic__level" aria-hidden="true"></span></button>
            <button class="btn btn-primary agent-chat-send onboarding-interview__send" type="button" aria-label="Отправить сообщение" title="Отправить сообщение"><span class="liquid-icon liquid-icon--Send" aria-hidden="true"></span></button></div></div>
          </div>
          <button class="desktop-onboarding__button desktop-onboarding__button--primary onboarding-interview__finish" type="button" hidden>Создать проект с этим деревом</button>
          <p class="agent-chat-form-status" role="status" hidden></p>
          <p class="onboarding-interview__error" role="alert"></p>
        </div>
      </section>
      <div class="onboarding-interview__canvas"><section class="onboarding-interview__map" tabindex="0" aria-label="Дерево исследования">
        <div class="onboarding-interview__world mindmap">
          <svg class="onboarding-interview__edges" viewBox="0 0 720 650" aria-hidden="true"></svg>
          <div class="onboarding-interview__empty"><span>Здесь появится дерево вашего исследования</span></div>
        </div>
      </section></div>
    </div>
`;
  overlay.replaceChildren(shell);
  shell.addEventListener('cancel', event => { if (event.target === shell) event.preventDefault(); });
  shell.showModal();
  shell.querySelector('.onboarding-interview__repo strong').textContent = repoPath?.split('/').filter(Boolean).at(-1) || localProject?.title || '';
  const messages = shell.querySelector('.onboarding-interview__messages');
  const messageSize = new ResizeObserver(() => {
    if (messages.querySelector('.is-ready')) messages.scrollTop = messages.scrollHeight;
  });
  messageSize.observe(messages);
  const textarea = shell.querySelector('textarea');
  const send = shell.querySelector('.onboarding-interview__send');
  const agentSelect = shell.querySelector('.agent-cli-select');
  const settings = shell.querySelector('.onboarding-interview__settings');
  function restoreModel() {
    agentSelect.dataset.model = localStorage.getItem(`koi-chat-cli-model:${agentSelect.value}`) || '';
  }
  bindModelSettings(agentSelect, settings, async agent => {
    try { return (await KoiApi.getAgentModels(agent)).models || []; }
    catch { return []; }
  }, (agent, model) => {
    agentSelect.dataset.model = model;
    localStorage.setItem(`koi-chat-cli-model:${agent}`, model);
  });
  agentSelect.disabled = true;
  try {
    const agents = (await KoiApi.getAgentBackends()).cli.filter(agent => agent.available);
    for (const agent of agents) agentSelect.add(new Option(agent.label, agent.id));
    try {
      const saved = localStorage.getItem('koi-chat-cli-agent');
      if (agents.some(agent => agent.id === saved)) agentSelect.value = saved;
    } catch { /* private mode */ }
    agentSelect.disabled = !agents.length;
  } catch { agentSelect.disabled = true; }
  agentSelect.addEventListener('change', () => {
    try { localStorage.setItem('koi-chat-cli-agent', agentSelect.value); } catch { /* private mode */ }
    restoreModel();
  });
  const finish = shell.querySelector('.onboarding-interview__finish');
  const error = shell.querySelector('.onboarding-interview__error');
  initVoiceInput(shell);
  const files = [];
  const picker = shell.querySelector('input[type=file]');
  const attachmentList = shell.querySelector('.agent-chat-attachments');
  function showFiles() {
    attachmentList.hidden = !files.length;
    attachmentList.replaceChildren(...files.map((file, index) => {
      const item = el('li');
      const remove = el('button', '', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Убрать вложение ' + file.name);
      remove.onclick = () => { files.splice(index, 1); showFiles(); };
      item.append(el('span', '', file.name), remove);
      return item;
    }));
  }
  function addFiles(incoming) {
    if (busy) return;
    const next = [...files, ...incoming];
    if (next.length > 5 || next.reduce((size, file) => size + file.size, 0) > 10 * 1024 * 1024) {
      error.textContent = 'Можно прикрепить до 5 файлов общим размером до 10 МБ.';
      return;
    }
    files.push(...incoming);
    error.textContent = '';
    showFiles();
  }
  shell.querySelector('[data-attach]').onclick = () => picker.click();
  picker.onchange = () => { addFiles(picker.files); picker.value = ''; };
  const inputWrap = picker.closest('.agent-chat-composer');
  inputWrap.onpaste = event => {
    if (event.clipboardData.files.length) { event.preventDefault(); addFiles(event.clipboardData.files); }
  };
  inputWrap.ondragover = event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); };
  inputWrap.ondrop = event => { event.preventDefault(); addFiles(event.dataTransfer.files); };
  const restart = shell.querySelector('[data-restart]');
  const back = shell.querySelector('.onboarding-interview__back');
  const world = shell.querySelector('.onboarding-interview__world');
  const steps = shell.querySelector('.desktop-onboarding__steps');
  const empty = shell.querySelector('.onboarding-interview__empty');
  const view = treeCamera(shell.querySelector('.onboarding-interview__canvas'), world.parentElement, world);
  const progress = shell.querySelector('.onboarding-interview__step-hint');
  let state = null;
  let busy = false;
  restoreModel();
  let programStep = false;
  const localSessionKey = localProject ? `researchos-tree-interview:${localProject.tag}` : null;
  const address = () => ({ repo_path: repoPath, branch, session_id: state?.session_id });

  async function mutate(decision, node) {
    if (busy) return;
    error.textContent = ''; setBusy(true, 'Обновляем дерево');
    try {
      state = await post('/api/desktop/onboarding/interview/reply', { ...address(), decision, node });
      if (decision === 'tutorial_seen') {
        world.querySelector('.is-tutorial')?.classList.remove('is-tutorial');
        messages.replaceChildren(...state.messages.map(messageRow));
        messages.scrollTop = messages.scrollHeight;
      } else render();
    } finally { setBusy(false); }
  }
  async function discoverEditing() {
    if (busy || !state?.tutorial_required || state.tutorial_seen) return;
    try { await mutate('tutorial_seen'); }
    catch (problem) { error.textContent = problem.message; }
  }
  const tools = el('div', 'tb interview-tools');
  tools.hidden = true;
  tools.innerHTML = canvasTools();
  tools.querySelector('[data-group]').disabled = true;
  const move = tools.querySelector('[data-move]');
  const changeType = tools.querySelector('[data-type]');
  const offsets = new Map();
  let positions;
  move.onclick = () => {
    const moving = selected.classList.toggle('is-node-moving');
    move.setAttribute('aria-pressed', String(moving));
    const plus = selected.querySelector('.canvas-node-plus');
    if (plus) plus.hidden = moving;
  };
  changeType.onclick = () => {
    const root = state.nodes.find(node => node.id === selected.dataset.nodeId);
    editNode({ ...root, type: root.node_type }, true);
  };
  world.addEventListener('pointerdown', event => {
    if (!selected?.classList.contains('is-node-moving') || event.target.closest('.map-node') !== selected || event.button !== 0) return;
    event.preventDefault();
    const card = selected;
    const id = card.dataset.nodeId;
    const point = positions.get(id);
    const start = { ...point };
    const previous = offsets.get(id) || { x: 0, y: 0 };
    card.setPointerCapture(event.pointerId);
    card.onpointermove = next => {
      const dx = (next.clientX - event.clientX) / view.camera.scale;
      const dy = (next.clientY - event.clientY) / view.camera.scale;
      point.x = start.x + dx;
      point.y = start.y + dy;
      offsets.set(id, { x: previous.x + dx, y: previous.y + dy });
      card.style.left = `${point.x}px`;
      card.style.top = `${point.y}px`;
      drawEdges(world.querySelector('svg'), state.nodes.map(n => ({ ...n, type: n.node_type })), positions);
    };
    card.onlostpointercapture = () => { card.onpointermove = null; };
  });
  world.parentElement.parentElement.append(tools);
  let selected = null;
  function select(card) {
    if (card && card === selected) return;
    selected?.classList.remove('is-group-selected', 'is-node-moving');
    move.setAttribute('aria-pressed', 'false');
    changeType.disabled = !card || Boolean(state.nodes.find(n => n.id === card.dataset.nodeId)?.parent_id);
    const old = selected?.querySelector('.canvas-node-plus');
    if (old) old.hidden = true;
    selected = card;
    tools.hidden = !card;
    card?.classList.add('is-group-selected');
    const plus = card?.querySelector('.canvas-node-plus');
    if (plus) plus.hidden = false;
  }
  tools.querySelector('[data-edit]').onclick = () => selected?.dispatchEvent(new MouseEvent('dblclick'));
  world.parentElement.addEventListener('pointerdown', event => {
    if (!event.target.closest('.map-node, .canvas-child-type-menu, .canvas-inline-child')) select(null);
  });

  function addNode(parent, type) {
    if (busy || world.querySelector('.canvas-inline-child')) return;
    const draft = { id: '__draft__', parent_id: parent.id, type, title: 'Новый узел' };
    const position = drawTree(draft);
    const form = canvasChildForm(type, TYPE_LABELS[type]);
    form.style.left = `${position.x - 150}px`;
    form.style.top = `${position.y - position.h / 2}px`;
    world.querySelector('[data-node-id="__draft__"]').replaceWith(form);
    const title = form.querySelector('[contenteditable]');
    const save = form.querySelector('.edit-save');
    if (parent.type === 'problem') {
      const fields = el('div', 'canvas-child-edge-fields');
      fields.innerHTML = '<label>Тип связи <select name="edge_type"><option value="hypothesis">Гипотеза</option><option value="evidence">Доказательство</option></select></label><label>Подпись связи <textarea name="edge_label" rows="2" maxlength="500"></textarea></label>';
      form.querySelector('.edit-actions').prepend(fields);
    }
    const cancel = () => {
      if (busy) return;
      drawTree();
      world.querySelector(`[data-node-id="${parent.id}"]`)?.focus();
    };
    form.querySelector('.edit-cancel').onclick = cancel;
    form.onkeydown = event => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); cancel(); }
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); form.requestSubmit(); }
    };
    title.oninput = () => { save.disabled = !title.textContent.trim(); };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy || !title.textContent.trim()) return;
      try {
        await mutate('add_node', { parent_id: parent.id, node_type: type, title: title.textContent.trim(),
          description: '', edge_type: form.elements.edge_type?.value || 'direction',
          edge_label: form.elements.edge_label?.value.trim() || '' });
      } catch (problem) { error.textContent = problem.message; }
    };
    const bounds = form.getBoundingClientRect();
    const viewport = world.parentElement.getBoundingClientRect();
    if (bounds.left < viewport.left || bounds.right > viewport.right || bounds.bottom > viewport.bottom || bounds.top < viewport.top) {
      view.camera.centerAtWorld(position.x, position.y + (form.offsetHeight - position.h) / 2);
    }
    title.focus({ preventScroll: true });
    window.getSelection().selectAllChildren(title);
  }
  function editNode(node, focusType = false) {
    if (busy) return;
    const dialog = el('dialog', 'onboarding-interview__brief-dialog');
    dialog.setAttribute('aria-label', 'Редактировать узел');
    const header = el('header', 'desktop-onboarding__header');
    const cancel = el('button', 'desktop-onboarding__button', 'Отмена'); cancel.type = 'button';
    cancel.addEventListener('click', () => dialog.close());
    header.append(el('h2', '', 'Редактировать узел'), cancel);
    const form = el('form', 'onboarding-interview__node-form');
    const field = (name, control) => { const label = el('label', 'desktop-onboarding__field', name); control.id = `node-field-${form.children.length}`; label.htmlFor = control.id; form.append(label, control); return control; };
    const kind = el('select');
    if (!node.parent_id) {
      const children = state.nodes.filter(item => item.parent_id === node.id);
      for (const type of ['topic', 'problem', 'direction', 'program']) {
        const option = new Option(TYPE_LABELS[type], type);
        option.disabled = children.some(child => !CHILD_TYPES[type].includes(child.node_type)
          || (type === 'problem') !== (child.edge_type !== 'direction'));
        kind.append(option);
      }
      field('Начальный узел', kind).value = node.type;
    }
    const title = field('Название', el('input')); title.required = true; title.maxLength = 180; title.value = node.title;
    const description = field('Описание', el('textarea')); description.rows = 4; description.maxLength = 4000; description.value = node.description;
    const parent = state.nodes.find(item => item.id === node.parent_id);
    const edge = el('select');
    for (const [value, label] of [['hypothesis', 'Гипотеза'], ['evidence', 'Доказательство']]) { const option = el('option', '', label); option.value = value; edge.append(option); }
    const edgeLabel = el('input'); edgeLabel.maxLength = 1500;
    if (parent?.node_type === 'problem' || parent?.type === 'problem') {
      field('Связь с проблемой', edge); field('Формулировка связи', edgeLabel);
      edge.value = node.edge_type; edgeLabel.value = node.edge_label;
    }
    const formError = el('p', 'onboarding-interview__error'); formError.setAttribute('role', 'alert');
    const save = el('button', 'desktop-onboarding__button desktop-onboarding__button--primary', 'Сохранить изменения'); save.type = 'submit';
    form.append(formError, save);
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (busy) return; save.disabled = true;
      const problemParent = parent?.node_type === 'problem' || parent?.type === 'problem';
      try {
        await mutate('edit_node', { id: node.id, parent_id: node.parent_id, node_type: kind.value || node.type, title: title.value.trim(), description: description.value.trim(), edge_type: problemParent ? edge.value : 'direction', edge_label: problemParent ? edgeLabel.value.trim() : '' });
        dialog.close();
      } catch (problem) { formError.textContent = problem.message; }
      finally { save.disabled = false; }
    });
    dialog.append(header, form); shell.append(dialog);
    dialog.addEventListener('close', () => { dialog.remove(); world.querySelector(`[data-node-id="${node.id}"]`)?.focus(); }, { once: true });
    dialog.showModal(); (focusType ? kind : title).focus();
  }

  function sizeInput() {
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
  }
  function renderBrief(entry) {
    const brief = el('div', 'onboarding-interview__brief');
    brief.append(el('h2', '', 'Бриф'));
    for (const section of entry.brief || []) {
      const heading = el('h3', '', section.title);
      const scroll = el('div', 'onboarding-interview__brief-scroll');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', section.title);
      const table = el('table');
      const head = el('thead');
      const titles = el('tr');
      for (const text of ['Тип узла', 'Вопрос', 'Мой ответ', 'Нужно ли уточнение', 'Что уточнить?']) {
        const th = el('th', '', text); th.scope = 'col'; titles.append(th);
      }
      head.append(titles);
      const body = el('tbody');
      for (const row of section.rows) {
        const tr = el('tr');
        for (const text of [row.node_type, row.question, `${row.answer} (${row.source})`, row.needs_clarification ? 'Да' : 'Нет', row.clarification || '—']) tr.append(el('td', '', text));
        body.append(tr);
      }
      table.append(head, body); scroll.append(table); brief.append(heading, scroll);
    }
    const question = entry.question;
    brief.append(el('h3', '', 'Неуверенность в дереве и текущее уточнение'));
    brief.append(el('p', '', question ? `${question.target_title || question.target_id}: ${question.text}` : 'Структурных уточнений нет.'));
    if (question) for (const variant of question.alternatives) brief.append(el('p', '', variant));
    brief.append(el('h3', '', 'Ответы пользователя'));
    for (const answer of state.messages.slice(0, state.messages.indexOf(entry)).filter(item => item.role === 'user')) {
      brief.append(el('p', '', `${answer.question_text || 'Описание проекта'} — ${answer.text}`));
    }
    if (question) brief.append(el('p', '', `${question.text} — ожидается`));
    brief.append(el('h3', '', 'Изменения дерева'), el('p', '', entry.changes || 'Нет'));
    brief.append(el('h3', '', 'Лимиты'), el('p', '', `Вопросы: ${entry.question_count}/4; подтверждения: ${entry.confirmation_count}/2`));
    return brief;
  }
  function messageRow(entry) {
    const row = el('div', `onboarding-interview__row ${entry.role === 'user' ? 'is-user' : 'is-agent'}`);
    const bubble = el('div', entry.role === 'user' ? 'agent-chat-q' : 'agent-chat-reply');
    bubble.innerHTML = formatAgentChatReply(entry.text);
    row.append(bubble);
    return row;
  }
  const inspect = shell.querySelector('.onboarding-interview__brief-toggle');
  const briefPanel = shell.querySelector('.onboarding-interview__brief-panel');
  const composer = shell.querySelector('.onboarding-interview__composer');
  let activePanel = 'chat';
  function showPanel(panel) {
    activePanel = panel;
    messages.hidden = panel !== 'chat';
    composer.hidden = panel !== 'chat';
    briefPanel.hidden = panel !== 'brief';
    for (const button of shell.querySelectorAll('[data-panel]')) {
      button.classList.toggle('is-active', button.dataset.panel === panel);
      button.setAttribute('aria-pressed', String(button.dataset.panel === panel));
    }
  }
  for (const button of shell.querySelectorAll('[data-panel]')) button.addEventListener('click', () => showPanel(button.dataset.panel));
  function setBusy(value, label = 'Агент печатает') {
    busy = value;
    shell.setAttribute('aria-busy', String(value));
    textarea.disabled = value;
    send.disabled = value;
    shell.querySelector('[data-attach]').disabled = value;
    attachmentList.querySelectorAll('button').forEach(button => { button.disabled = value; });
    agentSelect.disabled = value || !agentSelect.value;
    finish.disabled = value || !state?.program_confirmed || Boolean(state?.tutorial_required && !state?.tutorial_seen);
    back.disabled = value;
    restart.disabled = value || !state;
    shell.querySelector('.onboarding-interview__close').disabled = value;
    settings.disabled = value || !agentSelect.value;
    inspect.disabled = !state?.nodes.length || !state?.messages.some(entry => entry.brief);
    messages.querySelector('[data-loading]')?.remove();
    if (value) {
      const loading = el('div', 'onboarding-interview__row agent-chat-reply--pending agent-chat-typing');
      loading.dataset.loading = 'true';
      loading.setAttribute('role', 'status');
      const dots = el('span', 'agent-chat-typing-dots');
      dots.setAttribute('aria-hidden', 'true');
      dots.append(el('i'), el('i'), el('i'));
      loading.append(el('span', '', label), dots);
      messages.append(loading);
      messages.scrollTop = messages.scrollHeight;
    }
  }
  function drawTree(draft = null) {
    select(null);
    world.querySelector('.canvas-inline-child')?.remove();
    const nodes = state.nodes.map(node => ({ ...node, type: node.node_type }));
    const tutorialId = state.complete && state.tutorial_required && !state.tutorial_seen ? nodes.find(node => CHILD_TYPES[node.type]?.length)?.id : null;
    if (draft) nodes.push(draft);
    positions = layoutNodes(nodes);
    for (const [id, delta] of offsets) {
      const point = positions.get(id);
      if (point) { point.x += delta.x; point.y += delta.y; }
    }
    renderTree(world, nodes, empty, state.question?.target_id, positions, draft ? null : { select, edit: editNode, add: addNode, rename: async (node, title) => { try { await mutate('edit_node', { ...node, title }); } catch (problem) { error.textContent = problem.message; } }, tutorialId, discover: discoverEditing });
    const points = [...positions.values()];
    const width = points.length ? Math.max(...points.map(point => point.x + 170)) : 0;
    const height = Math.max(0, ...points.map(point => point.y + point.h / 2 + (draft ? 180 : 38)));
    world.style.width = width ? `${width}px` : "100%";
    world.style.height = height ? `${height}px` : "100%";
    view.resize(width, height);
    world.querySelector('svg').setAttribute('viewBox', `0 0 ${width} ${height}`);
    return draft && positions.get(draft.id);
  }

  function render() {
    programStep = Boolean(state.tree_approved);
    messages.replaceChildren(...state.messages.map(messageRow));
    if (state.program_confirmed) messages.querySelector('.is-agent:last-child')?.classList.add('is-ready');
    const briefEntry = state.messages.findLast(entry => entry.brief);
    briefPanel.replaceChildren(...(briefEntry ? [renderBrief(briefEntry)] : []));
    showPanel(activePanel);
    drawTree();
    const current = state.phase === 'description' ? 0 : state.complete ? 2 : 1;
    steps.replaceChildren(...['Описание', 'Дерево', 'Уточнения'].map((title, index) => {
      const item = el('li', `desktop-onboarding__step${index < current || state.complete ? ' is-done' : index === current ? ' is-active' : ''}`);
      if (index === current && !state.complete) item.setAttribute('aria-current', 'step');
      item.append(el('span', 'desktop-onboarding__step-index', index < current || state.complete ? '✓' : String(index + 1)), el('span', '', title));
      return item;
    }));
    progress.textContent = state.phase === 'description' ? 'Описание → дерево → уточнения структуры' : `Вопросы: ${state.question_count}/4 · Подтверждения: ${state.confirmation_count}/2`;
    finish.hidden = !state.program_confirmed;
    finish.textContent = 'Перейти к исследованию';
    shell.querySelector('.onboarding-interview__input-wrap').hidden = false;
    textarea.placeholder = state.program_confirmed ? 'Изменить название…' : state.tree_name_pending ? 'Имя дерева или «Пропустить»' : programStep ? (state.program_confirmation_pending ? 'Да, нет или правка' : 'Что думаешь о названии?') : state.phase === 'description' ? 'Хочу исследовать…' : state.complete ? 'ОК, дерево согласовано — или что поправить' : 'Ответ одним предложением…';
    textarea.maxLength = 12000;
    settings.disabled = !agentSelect.value;
    if (!agentSelect.options.length) agentSelect.add(new Option('По умолчанию CLI', ''));
    agentSelect.disabled = !agentSelect.value;

    if (state.program_confirmed) progress.textContent = 'Дерево готово';
    else if (state.tree_name_pending) progress.textContent = 'Дерево согласовано · Имя дерева';
    else if (programStep) progress.textContent = 'Дерево согласовано · Направление исследований';
    const last = messages.lastElementChild;
    if (last) messages.scrollTop = Math.max(0, last.offsetTop - messages.offsetTop);
  }
  function watchProgress(id) {
    const loading = messages.querySelector('[data-loading]');
    const caption = loading.firstElementChild;
    const english = document.documentElement.lang === 'en';
    const labels = english ? {
      command: 'Running a command', done: 'Command completed', failed: 'Command failed',
      tool: 'Using a tool', building: 'Building the tree',
      draft: 'This is taking longer than usual. I’ve asked the agent to return the tree now using what it already knows.',
    } : {
      command: 'Агент выполняет команду', done: 'Команда выполнена', failed: 'Команда завершилась с ошибкой',
      tool: 'Агент использует инструмент', building: 'Агент строит дерево',
      draft: 'Агент работает дольше обычного. Попросили его сразу построить дерево по уже собранным данным.',
    };
    const timer = el('span', 'onboarding-interview__elapsed');
    timer.setAttribute('aria-hidden', 'true');
    loading.append(timer);
    const start = performance.now();
    let polling = false;
    const interval = setInterval(async () => {
      if (!loading.isConnected) { clearInterval(interval); return; }
      const seconds = Math.floor((performance.now() - start) / 1000);
      timer.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      if (polling) return;
      polling = true;
      try {
        const response = await fetch('/api/desktop/onboarding/interview/progress/' + id, {
          cache: 'no-store', signal: AbortSignal.timeout(4000),
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!loading.isConnected || !data.stage) return;
        const text = data.stage === 'message' ? data.message : labels[data.stage];
        const lines = data.urgent && data.stage !== 'draft' ? [labels.draft, text] : [text];
        const next = lines.filter(Boolean).join('\n');
        if (next && caption.textContent !== next) {
          const pinned = messages.scrollHeight - messages.clientHeight - messages.scrollTop < 32;
          caption.textContent = next;
          if (pinned) messages.scrollTop = messages.scrollHeight;
        }
      } catch {
        // A missed status update must not interrupt the reply.
      } finally { polling = false; }
    }, 1000);
    return () => clearInterval(interval);
  }
  async function submit() {
    const draft = textarea.value;
    const answer = draft.trim() || (files.length ? 'Посмотри вложения.' : '');
    if (busy || !state || !answer) return;
    error.textContent = '';
    const pending = messageRow({ role: 'user', text: answer });
    pending.dataset.pending = 'true'; messages.append(pending);
    textarea.value = ''; sizeInput(); setBusy(true);
    const progressId = programStep ? undefined : crypto.randomUUID?.();
    const stop = progressId && watchProgress(progressId);
    try {
      state = await post('/api/desktop/onboarding/interview/reply', { ...address(), answer, progress_id: progressId, attachments: await Promise.all(files.map(readChatAttachment)), cli_agent: agentSelect.value, cli_model: agentSelect.dataset.model || undefined, ...codexOptions(agentSelect.value, agentSelect.dataset.model) });
      files.length = 0; showFiles();
      shell.querySelector('.agent-chat-form-status').hidden = true;
      render();
    } catch (problem) {
      pending.remove(); textarea.value = draft; sizeInput(); error.textContent = problem.message;
    }
    finally { stop?.(); setBusy(false); }
    textarea.focus();
  }
  send.addEventListener('click', () => { void submit(); });
  textarea.addEventListener('input', sizeInput);
  textarea.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); void submit(); }
  });
  shell.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || shell.querySelector('dialog[open]')) return;
    const controls = [...shell.querySelectorAll('button:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]')].filter(node => node.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  shell.querySelector('.onboarding-interview__close').addEventListener('click', onClose);
  shell.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !busy && !shell.querySelector(':popover-open, dialog[open], .canvas-pending-link')) {
      event.preventDefault(); event.stopPropagation(); onClose();
    }
  });
  back.addEventListener('click', () => { if (!busy) { onBack(); if (previousFocus?.isConnected) previousFocus.focus(); } });
  finish.addEventListener('click', () => { if (!busy && state?.program_confirmed) void createProject(); });
  async function createProject() {
    error.textContent = ''; setBusy(true, 'Сохраняем исследование');
    try {
      const created = await post('/api/desktop/onboarding/interview/finish', { path: repoPath, branch, session_id: state.session_id });
      if (created.name_warning) window.alert(created.name_warning);
      if (localSessionKey) sessionStorage.removeItem(localSessionKey);
      if (onCreated) {
        try { await onCreated(created.project_id); }
        catch (problem) { window.alert(`Дерево создано. Не удалось сохранить позицию: ${problem.message}`); }
      }
      window.location.replace(`/?project=${encodeURIComponent(created.project_id)}`);
    } catch (problem) { error.textContent = problem.message; setBusy(false); }
  }
  function offerRestart(confirming) {
    const dialog = el('dialog', 'onboarding-interview__brief-dialog onboarding-interview__resume');
    const header = el('header', 'desktop-onboarding__header');
    const title = el('h2', '', confirming ? 'Начать заново?' : 'Продолжить настройку?');
    dialog.setAttribute('aria-label', title.textContent);
    header.append(title);
    const body = el('div', 'onboarding-interview__node-form');
    const note = el('div', '', confirming
      ? 'Переписка, бриф и черновик дерева будут удалены. Файлы репозитория останутся без изменений.'
      : 'Мы сохранили переписку и черновик дерева. Можно продолжить с того же шага.');
    const keep = el('button', 'btn btn-primary', confirming ? 'Отмена' : 'Продолжить');
    const reset = el('button', confirming ? 'btn btn-danger' : 'btn', 'Начать заново');
    keep.type = reset.type = 'button';
    keep.onclick = () => dialog.close();
    reset.onclick = () => {
      dialog.close();
      if (confirming) void start(true);
      else offerRestart(true);
    };
    body.append(note, keep, reset);
    dialog.append(header, body);
    shell.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }
  restart.onclick = () => offerRestart(true);

  async function start(reset) {
    setBusy(true);
    try {
      state = await post('/api/desktop/onboarding/interview/start', { restart: reset, repo_path: repoPath, workspace_root: workspaceRoot, branch, project_tag: localProject?.tag, title: localProject?.title, program_id: program?.id, program_title: program?.title, session_id: localSessionKey ? sessionStorage.getItem(localSessionKey) : null, onboarding });
      if (localSessionKey) sessionStorage.setItem(localSessionKey, state.session_id);
      if (reset) {
        activePanel = 'chat';
        textarea.value = '';
        files.length = 0; showFiles();
        error.textContent = '';
        shell.querySelector('.agent-chat-form-status').hidden = true;
      } else if (localProject?.description && state.phase === 'description') {
        textarea.value = localProject.description;
      }
      render();
      if (!reset && (state.nodes.length || state.messages.length > 1)) offerRestart(false);
    } catch (problem) { error.textContent = problem.message; }
    finally { setBusy(false); }
    if (!shell.querySelector('dialog[open]')) textarea.focus();
    sizeInput();
  }
  await start(false);
}
