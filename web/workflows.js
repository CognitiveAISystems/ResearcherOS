import { agentAvatar } from "./agent-avatar.js";
const labels = {
  draft: 'Черновик', active: 'В работе', paused: 'На паузе', waiting: 'Ожидание',
  stopped: 'Остановлен', replaced: 'Заменён', completed: 'Завершён', ready: 'Очередь',
  question: 'Ждёт ответа', running: 'В работе', done: 'Готово', approval: 'Нужно решение', approved: 'Разрешено',
  rejected: 'Отклонено', cancelled: 'Отменено', error: 'Ошибка', read: 'Проверка',
  write: 'Изменение с согласованием', notify: 'Сообщение в чат', finish: 'Завершение',
};
const icon = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 7v5M5 16v-4h14v4"/><circle cx="12" cy="4.5" r="2.8"/><circle cx="5" cy="19" r="2.8"/><circle cx="19" cy="19" r="2.8"/></svg>';
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const stamp = t => t ? new Date(t * 1000).toLocaleString('ru-RU', {dateStyle:'short', timeStyle:'medium'}) : '';
const status = f => Object.values(f.nodes).some(n => n.state === 'approval') && f.state === 'active' ? 'approval' : f.state;

const working = f => f.state === 'active' && Object.values(f.nodes).some(n => n.state === 'running');
const pulse = '<span class="wf-pulse" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
const lastRun = f => f.resumed_at || f.started || f.first_started || 0;
const primaryFlow = flows => flows.find(f => status(f) === 'approval') || flows.find(working) ||
  flows.find(f => f.state === 'active') || flows.find(f => f.state === 'waiting') || flows.filter(f => f.state === 'paused').sort((a,b) => lastRun(b) - lastRun(a))[0] || flows.find(f => f.state === 'draft');

function countdown(flow) {
  const node = Object.values(flow.nodes).find(n => n.state === 'question');
  if (flow.state !== 'active' || !node?.deadline) return '';
  const seconds = Math.max(0, Math.ceil(node.deadline - Date.now()/1000));
  return seconds ? ' · ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0') : ' · выбор варианта';
}

function trackClock(el, flow) {
  clearInterval(el.clock);
  if (!countdown(flow)) return;
  el.clock = setInterval(() => {
    const clock = el.querySelector('[data-clock]');
    if (!el.isConnected || !clock) return clearInterval(el.clock);
    clock.textContent = countdown(flow);
  }, 1000);
}

function activity(flow) {
  const entries = Object.entries(flow.nodes);
  if (flow.state === 'waiting' && flow.waiting_for_gpu) return 'Жду свободные GPU · проверка ' + stamp(flow.due);
  if (flow.state === 'waiting' && flow.waiting_for_process) return 'Следующая проверка ' + stamp(flow.due);
  if (flow.state === 'waiting' && flow.phase === 'queue') return 'Проверка очереди ' + stamp(flow.due);
  if (flow.state === 'waiting' && flow.plan.card_cycle && flow.phase !== 'monitor') return 'Переход к следующему шагу';
  if (flow.state === 'waiting' && flow.plan.card_cycle) return 'Следующая проверка ' + stamp(flow.due);
  if (flow.state === 'waiting') return 'Следующий запуск ' + stamp(flow.due);
  if (flow.state === 'paused') return entries.some(([,n]) => n.state === 'error') ? 'Пауза из-за ошибки' :
    entries.some(([,n]) => n.state === 'running') ? 'Пауза · шаг завершается' : 'На паузе';
  if (flow.state !== 'active') return labels[flow.state];
  const steps = indexSteps(flow.plan);
  if (entries.some(([,n]) => n.state === 'question')) return 'Ожидаю ответа в чате';
  const pending = entries.find(([,n]) => n.state === 'approval');
  const running = entries.filter(([,n]) => n.state === 'running');
  const roles = [...new Set(running.map(([id,n]) => n.diagnosis ? 'Дебагер' : steps.get(id).role))];
  const parts = [];
  if (pending) parts.push(steps.get(pending[0]).role + ' ждёт разрешения');
  if (flow.plan.card_cycle && running.length && !pending) {
    return running.map(([key,n]) => {
      const role = steps.get(key).role;
      const action = n.actions?.findLast(a => a.at >= n.started &&
        !['Выполняю команду…','Команда завершена','Пишу ответ…'].includes(a.message))?.message;
      const task = {execute:'Выполняю план карточки',repair:'Ищу причину сбоя',verify:'Сверяю результаты с критериями'};
      return role + ' · ' + (action || task[flow.phase] || steps.get(key).task);
    }).join(' · ');
  }
  if (roles.length > 1) parts.push('Агенты работают · ' + roles.join(', '));
  else if (running.some(([,n]) => n.diagnosis)) parts.push('Дебагер выясняет причину');
  else if (roles.length) {
    const kind = steps.get(running[0][0]).kind;
    parts.push(roles[0] + (kind === 'read' ? ' проверяет задачу' : kind === 'write' ? ' вносит изменения' : ' выполняет шаг'));
  }
  return parts.join(' · ') || 'Подготовка следующего шага';
}

const stepLabel = (step,plan) => plan.card_cycle && step.kind === 'write' ? 'Исполнение' : step.local_fix ? 'Локальная правка без запроса' : labels[step.kind];

// The verification step follows both monitors. Keep stored keys for history and selection.
function exitCondition(row) {
  // Early drafts clipped long conditions mid-sentence at 160 characters.
  if (row.until.length === 160 && row.until.includes('. ')) return row.until.split('. ')[0] + '.';
  return row.until;
}

function processDiagram(flow) {
  const rows = flow.plan.processes;
  const current = rows.findIndex(row => !row.done);
  const names = {work:'Подготовка', submit:'Запуск', monitor:'Дебагер и исследователь', report:'Итоги'};
  const keys = {work:'0', submit:'0', monitor:'0.yes.0', report:'0.yes.0.yes.0'};
  return '<div class="wf-processes">' + rows.map((row,i) => {
    const active = i === current && flow.state !== 'draft';
    const key = active ? Object.keys(flow.nodes)[0] || '0' : keys[row.kind];
    const period = row.kind === 'monitor' ? ' · каждые ' + flow.plan.minutes + ' мин' :
      row.kind === 'submit' ? ' · ↻ проверка очереди каждые ' + flow.plan.minutes + ' мин' : '';
    const prefix = row.done ? '✓ ' : ['submit','report'].includes(row.kind) ? '' : '↻ ';
    const repair = active && flow.phase === 'repair' ?
      '<small>↳ Дебагер · диагностика · ' + (flow.failures?.length || 0) + ' из 3 неудач</small>' : '';
    return `<button type="button" class="wf-node" data-step="${key}" data-process="${i}"
      data-state="${row.done ? 'done' : active ? 'running' : ''}">
      <small>${row.nested ? '↳ Вложенная проверка' : names[row.kind]}${period}</small>
      <strong>${prefix}${esc(row.title)}</strong><span>${row.done ? '' : 'Условие завершения · '}${esc(exitCondition(row))}</span>
      ${row.next_check && !row.done ? '<small>Следующая проверка ' + esc(stamp(row.next_check)) + '</small>' : ''}${repair}</button>`;
  }).join('') + '</div>';
}

function cardDiagram(flow, steps) {
  if (flow.plan.processes?.length) return processDiagram(flow);
  function node(key, description, condition = '') {
    const state = flow.nodes[key]?.state;
    return `<button type="button" class="wf-node" data-step="${key}" data-state="${state || ''}">
      <strong>${esc(steps.get(key).role)}</strong>${state ? `<small>${labels[state]}</small>` : ''}
      <span>${description}</span>${condition ? `<em>◇ ${condition}</em>` : ''}</button>`;
  }
  return `<div class="wf-card-diagram">
    ${node('0','Подготовить эксперимент и запустить','Запуск подтверждён?')}
    <div class="wf-row">
      <div class="wf-branch"><small>Да</small>
        <section class="wf-loop" data-loop="monitor">
          <strong>↻ Мониторинг · каждые ${esc(flow.plan.minutes)} мин</strong>
          <div class="wf-pair">
            ${node('0.yes.0','Проверить ошибки и ресурсы')}
            ${node('0.yes.1','Оценить качество и прогресс')}
          </div>
          <small>При сбое — к исправлению ошибки</small>
        </section>
        <div class="wf-path"><small>После завершения</small>
          ${node('0.yes.0.yes.0','Сверить результаты с критериями и проверить отчёт')}
        </div>
      </div>
      <div class="wf-branch"><small>Ошибка запуска</small>
        <section class="wf-loop" data-loop="repair">
          <strong>↻ Исправление · до 3 попыток</strong>
          ${node('0.no.0','Найти причину сбоя')}
          <div class="wf-retry">Оркестратор исправляет ошибку и повторяет запуск</div>
          <small>При успехе — к мониторингу.<br>После 3 неудач — вопрос пользователю.</small>
        </section>
      </div>
    </div>
  </div>`;
}

function tree(flow, steps, prefix = '', compact = false) {
  return '<div class="wf-row">' + steps.map((step, i) => {
    const key = prefix + i, node = flow.nodes[key];
    const branches = compact ? '' : ['yes', 'no'].map(branch => {
      if (!step[branch].length) return '';
      const chosen = node?.state === 'done' && (node.decision === (branch === 'yes'));
      return `<div class="wf-branch" data-chosen="${chosen}" data-skipped="${node?.state === 'done' && !chosen}">${step.condition ? `<small>${branch === 'yes' ? 'Да' : 'Нет'}</small>` : ''}
        ${tree(flow, step[branch], key + '.' + branch + '.', compact)}
        ${key === '0' && ({while:'yes',until:'no'})[flow.plan.mode] === branch ? '<div class="wf-return">↰ Снова проверить условие</div>' : ''}</div>`;
    }).join('');
    return `<div class="wf-path"><button type="button" class="wf-node" data-step="${key}" data-state="${node?.state || ''}">
      <strong>${esc(step.role)}</strong><small>${labels[node?.state] || stepLabel(step,flow.plan)}</small>
      ${compact ? '' : `<span>${esc(step.task)}</span>`}
      ${step.condition ? `<em>◇ ${esc(step.condition)}${node?.state === "done" ? (node.decision ? " Да" : " Нет") : ""}</em>` : ''}</button>
      ${branches ? `<div class="wf-row">${branches}</div>` : ''}</div>`;
  }).join('') + '</div>';
}

function scheduleText(plan, compact = false) {
  if (plan.card_cycle && plan.processes && !plan.processes.some(r => r.kind === 'monitor')) return 'До выполнения';
  if (plan.card_cycle) return compact ? `Проверка · ${plan.minutes} мин` : `После запуска проверка каждые ${plan.minutes} мин`;
  if (plan.mode === "while" || plan.mode === "until") {
    const mode = plan.mode === "while" ? "While" : "Until";
    const timing = plan.immediate ? "без задержки" : scheduleText({...plan, mode:"interval"}, compact);
    return mode + " · " + timing;
  }
  const schedule = plan.schedule;
  if (schedule?.phases?.length) {
    return schedule.phases.map(p => compact ? p.minutes : `с ${p.start} мин — каждые ${p.minutes} мин`).join(' → ') + (compact ? ' мин' : '');
  }
  if (schedule?.staged) return (compact ? '' : 'run-monitor · ') + '10 → 30 → 60 мин';
  return (compact ? '' : 'Каждые ') + plan.minutes + ' мин';
}

const previewLabel = f => f.iterative ? 'Пошаговая работа в чате' : status(f) === 'active' ? 'Цикл запущен' :
  f.state === 'draft' ? 'Открыть схему' : labels[status(f)];

export function workflowAttachment(chat, id) {
  const f = chat?.flows?.find(x => x.item === id);
  if (!f) return '';
  return `<section class="wf-preview" data-flow="${esc(f.id)}">
    <button class="btn" type="button">${icon} <span class="wf-preview-label">${esc(previewLabel(f))}</span><span>${esc(scheduleText(f.plan, true))}</span></button>
    <div class="wf-scroll">${f.plan.processes ? f.plan.processes.map((r,i)=>`<div class="wf-summary-step"><span>${r.done ? '✓' : r.nested ? '↳' : i+1}</span>${esc(r.title)}</div>`).join('') : tree(f, f.plan.steps, '', true)}</div>
    ${f.state === 'draft' ? `<div class="wf-choices">
      <button type="button" data-choice="start">Запустить цикл</button>
      <button type="button" data-choice="iterative">Действовать итеративно</button>
      <small role="alert"></small>
    </div>` : ''}</section>`;
}

function indexSteps(plan) {
    const steps = new Map();
    function collect(items, prefix = '') {
      items.forEach((s, i) => {
        steps.set(prefix+i, s);
        for (const b of ['yes','no']) collect(s[b], prefix+i+'.'+b+'.');
      });
    }
    collect(plan.steps);
    return steps;
}

export function workflowParticipants(flows) {
  const rows = [];
  for (const flow of flows) {
    if (!['active','waiting'].includes(flow.state)) continue;
    const steps = indexSteps(flow.plan);
    const roles = [...new Set([...steps.values()].map(s => s.role))];
    const byRole = new Map();
    function add(role, state, time, message, action = false) {
      if (!byRole.has(role)) {
        const row = {id: `workflow-${flow.id}-${roles.indexOf(role)}-${role}`, role,
          avatarIndex: roles.includes(role) ? roles.indexOf(role) : roles.length, events: [],
          task: flow.plan.title + ' · Итерация ' + flow.number};
        rows.push(row);
        byRole.set(role, row);
      }
      const row = byRole.get(role);
      row.status = state;
      row.events.push({id:row.events.length+1, at:time ? new Date(time*1000).toISOString() : '', message, action});
    }
    for (const past of flow.work_log || []) {
      const role = steps.get(past.step)?.role;
      if (role && past.iteration && past.iteration < flow.number)
        add(role, 'completed', past.at, past.result);
    }
    for (const [key,n] of Object.entries(flow.nodes)) {
      const step = steps.get(key);
      if (!step || !['read','write'].includes(step.kind) || !n.started && !n.requested) continue;
      const state = ({done:'completed',error:'failed',running:'running',cancelled:'cancelled',rejected:'cancelled'})[n.state] || 'waiting';
      add(step.role, state, n.started || n.requested, step.task);
      for (const a of n.actions || []) {
        if (!n.diagnostic_at || a.at < n.diagnostic_at) add(a.role, state, a.at, a.message, true);
      }
      if (n.diagnosis && step.role !== 'Дебагер') byRole.get(step.role).status = state === 'running' ? 'waiting' : state;
      if (n.diagnosis) add('Дебагер', state, n.diagnostic_at, 'Диагностика · '+n.diagnosis);
      if (n.diagnostic_at) for (const a of n.actions || []) {
        if (a.at >= n.diagnostic_at) add(a.role, state, a.at, a.message, true);
      }
      if (n.result) add(n.diagnosis ? 'Дебагер' : step.role, state, n.ended, n.result);
    }
  }
  return rows.sort((a,b) => Number(b.status==='failed')-Number(a.status==='failed'));
}

function portrait(steps, role) {
  const roles = [...new Set([...steps.values()].map(s => s.role))];
  return `<span class="wf-avatar">${agentAvatar(roles.indexOf(role))}</span>`;
}

function syncApprovals(chat, flows) {
  if (!chat.controls) return;
  const requests = flows.filter(f => f.state === 'active').flatMap(f =>
    Object.entries(f.nodes).filter(([,n]) => n.state === 'approval').map(([key]) => ({f,key})));
  const old = chat.controls.querySelector('.wf-requests');
  const signature = JSON.stringify(requests.map(({f,key}) => [f.id,f.number,key,f.nodes[key].approval_text]));
  if (old?.dataset.requests === signature) return;
  old?.remove();
  if (!requests.length) return;
  const panel = document.createElement('div');
  panel.className = 'wf-requests';
  panel.dataset.requests = signature;
  for (const {f,key} of requests) {
    const steps = indexSteps(f.plan);
    const step = steps.get(key);
    const previous = f.nodes[key.split('.').slice(0,-2).join('.')];
    const card = document.createElement('section');
    card.innerHTML = `<small>${esc(f.plan.title)} · Итерация ${f.number}</small>
      <h3>${portrait(steps,step.role)}${esc(step.role)} просит разрешение</h3>
      <p><b>${esc(f.nodes[key].approval_text || step.task)}</b></p><p>${esc(previous?.result)}</p>
      <button type="button" class="btn btn-primary" data-decision="approve">Разрешить один раз</button>
      <button type="button" class="btn" data-decision="reject">Отклонить</button><div role="alert"></div>`;
    card.onclick = async event => {
      const action = event.target.closest('button')?.dataset.decision;
      if (!action || chat.row?.id !== f.cid) return;
      const buttons = card.querySelectorAll('button');
      buttons.forEach(b => b.disabled = true);
      try {
        const updated = await chat.api.workflowAction(f.cid, f.id, {action, number:f.number, key});
        if (chat.row?.id === f.cid) syncWorkflows(chat, chat.flows.map(x => x.id === f.id ? updated : x));
      } catch (e) {
        card.querySelector('[role=alert]').textContent = e.message;
        buttons.forEach(b => b.disabled = false);
      }
    };
    panel.append(card);
  }
  chat.controls.append(panel);
}

export function syncWorkflows(chat, flows) {
  chat.flows = flows;
  const primary = primaryFlow(flows);
  const live = primary && ['active','waiting'].includes(primary.state) ? primary : null;
  const regular = (chat.regularParticipants || []).filter(row => !row.workflow_id || row.workflow_id === live?.id);
  chat.renderParticipants([...workflowParticipants(live ? [live] : []), ...regular]);
  syncApprovals(chat, flows);
  if (!chat.flowButton && flows.length && chat.sendButton) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'agent-chat-tool wf-trigger';
    button.innerHTML = icon;
    button.onclick = () => openWorkflow(chat, primaryFlow(chat.flows));
    chat.sendButton.before(button);
    chat.flowButton = button;
    chat.log?.addEventListener('click', async event => {
      const target = event.target.closest('[data-flow]');
      if (!target) return;
      const flow = chat.flows.find(f => f.id === target.dataset.flow);
      if (!flow) return;
      const action = event.target.closest('[data-choice]')?.dataset.choice;
      if (!action) return openWorkflow(chat,flow);
      if (flow.state !== 'draft') return;
      const buttons = target.querySelectorAll('[data-choice]');
      buttons.forEach(b => b.disabled = true);
      try {
        const updated = await chat.api.workflowAction(flow.cid,flow.id,{action});
        if (!chat.flows.some(f => f.id === flow.id)) return;
        syncWorkflows(chat,chat.flows.map(f => f.id === flow.id ? updated : f));
        if (action === 'iterative') {
          const first = flow.plan.first_task || flow.plan.processes?.[0]?.title || flow.plan.steps[0].task;
          if (!chat.input.value.trim()) {
            chat.input.value = `Действуем пошагово. Выполни только первый шаг «${first}» и сообщи результат. Перед следующим шагом дождись моего ответа.`;
            chat.input.dispatchEvent(new Event('input',{bubbles:true}));
          }
          chat.input.focus();
        }
      } catch (error) {
        buttons.forEach(b => b.disabled = false);
        target.querySelector('[role=alert]').textContent = error.message;
      }
    });
  }
  if (chat.flowButton) {
    const button = chat.flowButton;
    button.hidden = !primary;
    button.dataset.state = primary ? status(primary) : '';
    button.dataset.working = String(flows.some(working));
    button.title = 'Цикл агентов · ' + (primary ? activity(primary) : '');
    button.setAttribute('aria-label', button.title);
  }
  const summary = [primaryFlow(flows.filter(f => ['active','paused','waiting'].includes(f.state)))].filter(Boolean).map(f => {
    return `<button type="button" class="wf-chat-state" data-wid="${f.id}">${icon}<span><strong>${working(f) ? pulse : ''}${esc(activity(f))}<span data-clock>${countdown(f)}</span></strong><small>${esc(f.plan.title)}${f.number ? ' · итерация '+f.number : ''}</small></span></button>`;
  }).join('');
  if (chat.controls && (summary || chat.flowSummary)) {
    if (!chat.flowSummary) {
      chat.flowSummary = document.createElement('div');
      chat.flowSummary.onclick = e => openWorkflow(chat, chat.flows.find(f => f.id === e.target.closest('button')?.dataset.wid));
    }
    if (chat.flowSummary.innerHTML !== summary) {
      chat.flowSummary.innerHTML = summary;
      if (live) trackClock(chat.flowSummary, live);
    }
    if (!summary) chat.flowSummary.remove();
    else if (!chat.flowSummary.isConnected) chat.controls.prepend(chat.flowSummary);
  }
  for (const preview of chat.log?.querySelectorAll('.wf-preview[data-flow]') || []) {
    const flow = flows.find(f => f.id === preview.dataset.flow);
    if (flow && flow.state !== 'draft') preview.querySelector('.wf-choices')?.remove();
    const label = preview.querySelector('.wf-preview-label');
    if (flow && label && label.textContent !== previewLabel(flow)) label.textContent = previewLabel(flow);
  }
  chat.updateWorkflow?.();
}

function openWorkflow(chat, flow) {
  if (!flow || chat.row?.id !== flow.cid) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'wf-dialog tag-settings-dialog';
  dialog.setAttribute('aria-label', 'Цикл агентов');
  document.body.append(dialog);
  let snapshot, selected, processIndex, signature, busy = false, error = '';
  const button = (action, label, primary = false) =>
    `<button type="button" class="btn ${primary ? 'btn-primary' : ''}" data-action="${action}">${label}</button>`;
  function render() {
    const current = chat.flows.find(f => f.id === flow.id);
    if (!current || chat.row?.id !== flow.cid) return dialog.close();
    flow = current;
    const view = snapshot || flow;
    const next = JSON.stringify([view, chat.flows.map(f => [f.id, f.state]), selected, processIndex, error]);
    if (signature === next) return;
    signature = next;
    const scroll = dialog.querySelector('.wf-scroll');
    const focus = dialog.contains(document.activeElement) ? document.activeElement.dataset : null;
    const steps = indexSteps(view.plan);
    dialog.classList.toggle('wf-wide', steps.size > 12);
    const entries = Object.entries(view.nodes);
    const key = selected || ['question','approval','error','running'].map(state =>
      entries.find(([,n]) => n.state === state)?.[0]).find(Boolean) || '0';
    const step = steps.get(key);
    const rows = view.plan.processes || [];
    const index = processIndex ?? rows.findIndex(row => !row.done);
    const process = rows[index];
    const node = process && index !== rows.findIndex(row => !row.done) ? undefined : view.nodes[key];
    const editable = !snapshot && ['draft','waiting','active','paused'].includes(flow.state);
    const previous = view.nodes[key.split('.').slice(0,-2).join('.')];
    const eventTime = n => n.ended || n.started || n.decided || n.requested || 0;
    const events = entries.sort((a,b) => eventTime(b[1]) - eventTime(a[1]));
    const summary = snapshot ? 'История цикла' : flow.state === 'draft' ? 'Проверьте схему перед запуском' : activity(flow);
    const play = flow.state === 'draft' ? 'start' : 'resume';
    const playLabel = play === 'resume' ? 'Продолжить' : flow.previous ? 'Заменить и запустить' : 'Запустить цикл';
    dialog.innerHTML = `<header>${icon}<h2>${esc(flow.plan.title)}</h2>
      ${editable ? '<button type="button" class="wf-edit" data-action="edit" aria-label="Изменить в чате" title="Изменить в чате"><span class="liquid-icon liquid-icon--Pencil" aria-hidden="true"></span></button>' : ''}
      <button type="button" class="wf-close" data-action="close" aria-label="Закрыть">×</button></header>
      <div class="wf-meta">
      ${editable ? `<button type="button" class="wf-play" data-action="${play}" aria-label="${playLabel}" ${flow.state === 'draft' || flow.state === 'paused' ? `title="${playLabel}"` : ''} ${['draft','paused'].includes(flow.state)?'':'disabled'}><svg viewBox="0 0 24 24"><path d="M6 2l15 10L6 22z"/></svg></button>
      <button type="button" class="wf-pause" data-action="pause" aria-label="Приостановить" title="Приостановить" ${['active','waiting'].includes(flow.state)?'':'disabled'}><svg viewBox="0 0 24 24"><path d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg></button>` : ''}
      <strong role="status">${!snapshot && working(flow) ? pulse : ''}${esc(summary)}<span data-clock>${snapshot ? "" : countdown(flow)}</span>${view.plan.limit ? ' · лимит '+view.plan.limit : ''}</strong>
      ${flow.number > 1 ? `<select data-list="history" aria-label="Итерация"><option value="">Итерация ${flow.number}</option>
      ${Array.from({length:flow.number-1}, (_,i) => flow.number-1-i).map(n =>
        `<option value="${n}" ${snapshot?.number === n ? 'selected' : ''}>Итерация № ${n}</option>`).join('')}</select>` : flow.number ? '<span>Итерация&nbsp;1</span>' : ''}</div>
      <div class="wf-body"><div class="wf-scroll"><div class="wf-canvas">${view.plan.card_cycle ? cardDiagram(view, steps) :
        `<div class="wf-root">↻ ${esc(scheduleText(view.plan))}</div>${tree(view, view.plan.steps)}`}
      </div></div>
      <aside><section class="wf-detail"><small>${stepLabel(step,view.plan)} · ${labels[node?.state] || 'В плане'}</small>
      <h3>${portrait(steps,step.role)}${esc(step.role)}</h3><p>${node?.approval_text ? '<b>'+esc(node.approval_text)+'</b>' : esc(process?.title || step.task)}</p>
      ${process ? `<small>Условие завершения</small><p>${esc(exitCondition(process))}</p><p>${esc(process.evidence || '')}</p>` : step.condition ? `<b>${esc(step.condition)}</b> ${node?.state === 'done' ? (node.decision ? 'Да' : 'Нет') : ''}` : ''}
      ${node?.state === 'question' ? `${node.context ? '<p>'+esc(node.context)+'</p>' : ''}<p><b>${esc(node.question)}</b></p><p>${node.deadline ? 'Когда время истечёт, оркестратор проверит рекомендацию и выберет вариант. '+esc(node.recommendation) : 'Нужен ваш ответ в чате. Таймер отключён.'}</p>` : ''}
      ${!snapshot && node?.state === 'question' && flow.state === 'active' ? button('answer','Ответить в чате',true) : ''}
      ${(node?.answers || []).map(a => `<p>${esc(a.question)}<br>${a.source === 'user' ? 'Вы' : 'Оркестратор'} · ${esc(a.answer)}</p>`).join('')}
      ${node?.diagnosis ? `<p>Дебагер · ${esc(node.diagnosis)}</p>` : ''}
      <p>${esc(node?.result)}</p>
      ${node?.state === 'error' && !node.result?.includes('Что нужно от вас') ? '<p>Уточните данные через «Изменить в чате» и подтвердите обновлённый граф.</p>' : ''}
      ${previous?.result ? `<small>Результат предыдущего шага</small><p>${esc(previous.result)}</p>` : ''}
      ${!snapshot && node?.state === 'approval' && flow.state === 'active' ? button('approve','Разрешить один раз',true)+button('reject','Отклонить') : ''}
      </section>
      ${editable ? `<label class="wf-timeout">Время на ответ, мин
      <input type="number" min="1" max="1440" step="1" required data-timeout value="${Number(flow.answer_minutes || 10)}"></label>` : ''}
      ${events.length ? '<h4>События</h4>' : ''}
      ${events.map(([id,n]) => `<button type="button" class="wf-event" aria-current="${id === key}" data-step="${id}"><small>${stamp(eventTime(n))}</small>${esc(steps.get(id).role)} · ${labels[n.state]}<small>${esc(steps.get(id).task)}</small></button>`).join('')}</aside></div>
      <div role="alert">${esc(error)}</div>`;
    if (!snapshot) trackClock(dialog, flow);
    const graph = dialog.querySelector('.wf-scroll');
    graph.scrollLeft = scroll ? scroll.scrollLeft : (graph.scrollWidth - graph.clientWidth)/2;
    graph.scrollTop = scroll?.scrollTop || 0;
    const active = process ? dialog.querySelector(`[data-process="${index}"]`) : dialog.querySelector(`.wf-node[data-step="${key}"]`);
    active?.setAttribute('aria-pressed','true');
    if (active && dialog.open && !selected) active.scrollIntoView({block:'nearest',inline:'nearest'});
    if (focus?.step) dialog.querySelector(`[data-step="${focus.step}"]`)?.focus({preventScroll:true});
  }
  async function request(fn) {
    if (busy) return;
    busy = true;
    error = '';
    try { await fn(); } catch (e) { error = e.message; }
    finally { busy = false; render(); }
  }
  dialog.onchange = event => request(async () => {
    const value = event.target.value;
    if (event.target.hasAttribute('data-timeout')) {
      if (!event.target.reportValidity()) return;
      const updated = await chat.api.workflowAction(flow.cid,flow.id,{action:'timeout',minutes:Number(value)});
      syncWorkflows(chat,chat.flows.map(f => f.id === updated.id ? updated : f));
      return;
    }
    snapshot = value ? await chat.api.workflowHistory(flow.cid, flow.id, value) : null;
    processIndex = undefined;
    selected = null;
  });
  dialog.onclick = event => {
    const target = event.target.closest('button');
    if (!target || busy) return;
    const {step, action} = target.dataset;
    if (step) {
      processIndex = target.hasAttribute("data-process") ? Number(target.dataset.process) : undefined;
      selected = step;
      render();
      dialog.querySelector('.wf-node[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
      return;
    }
    if (action === 'close') return dialog.close();
    if (action === 'answer') {
      if (Object.values(flow.nodes).filter(n => n.state === 'question').length > 1) {
        const key = dialog.querySelector('[aria-pressed="true"]').dataset.step;
        chat.input.value = `Ответ на шаг ${key} — ` + chat.input.value;
        chat.input.dispatchEvent(new Event('input',{bubbles:true}));
      }
      dialog.close();
      chat.input.focus();
      return;
    }
    if (action === 'edit') {
      dialog.close();
      chat.input.value = `Измени цикл «${flow.plan.title}» (${flow.id.slice(0,8)}) — ` + chat.input.value;
      chat.input.dispatchEvent(new Event('input',{bubbles:true}));
      chat.input.focus();
      return;
    }
    const key = dialog.querySelector('[aria-pressed="true"]')?.dataset.step;
    request(async () => {
      const updated = await chat.api.workflowAction(flow.cid, flow.id, {action, number:flow.number, key});
      processIndex = undefined;
      selected = null;
      syncWorkflows(chat, chat.flows.map(f => f.id === updated.id ? updated : f));
    });
  };
  dialog.onclose = () => { chat.updateWorkflow = null; dialog.remove(); };
  chat.updateWorkflow = render;
  render();
  dialog.showModal();
  const canvas = dialog.querySelector('.wf-scroll');
  const children = [...canvas.querySelectorAll('.wf-node[data-step="0.yes.0"], .wf-node[data-step="0.no.0"]')];
  if (!flow.plan.card_cycle && flow.plan.steps.length === 1 && children.length === 2) {
    const [left, right] = children.map(node => node.getBoundingClientRect());
    canvas.scrollLeft += (left.left + right.right - canvas.clientWidth) / 2 - canvas.getBoundingClientRect().left;
  } else {
    canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
  }
  dialog.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
}
