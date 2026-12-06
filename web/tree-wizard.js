const STEPS = [
  ['Тема', '#B92461', 'Назовите тему исследования.'],
  ['Проблема', '#7774B6', 'Опишите проблему, которую хотите исследовать.'],
  ['Причина', '#16A99A', 'Почему возникает эта проблема?'],
  ['Доказательство', '#1B96B8', 'Что подтверждает эту причину?'],
];

/** Four-step draft; no data is written until the final confirmation. */
export function openTreeWizard(projectTitle, createTree) {
  const dialog = document.createElement('dialog');
  dialog.className = 'tree-wizard';
  dialog.setAttribute('aria-labelledby', 'tree-wizard-title');
  dialog.innerHTML = `<form><header><div><h2 id="tree-wizard-title">Новое дерево</h2><p></p></div><button type="button" data-close aria-label="Закрыть">×</button></header>
    <div class="tree-wizard__body"><section class="tree-wizard__chat"><div class="tree-wizard__steps"></div><div class="tree-wizard__messages" aria-live="polite"></div><div class="tree-wizard__entry"><label for="tree-wizard-input">Ответ</label><input id="tree-wizard-input" maxlength="500" autocomplete="off"><button type="button" data-next>Далее</button></div><p role="alert"></p></section>
    <section class="tree-wizard__preview" aria-label="Предпросмотр дерева"><div class="tree-wizard__plane"></div></section></div>
    <footer><button type="button" data-close>Отменить</button><button type="submit" data-create disabled>Создать дерево</button></footer></form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form'), input = form.querySelector('input');
  const messages = form.querySelector('.tree-wizard__messages'), steps = form.querySelector('.tree-wizard__steps');
  const plane = form.querySelector('.tree-wizard__plane'), preview = form.querySelector('.tree-wizard__preview');
  const answers = [];
  let busy = false, zoom = 1, pan = {x:0, y:0}, drag = null;
  form.querySelector('header p').textContent = projectTitle;
  function applyPreview() { plane.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`; }
  function render() {
    steps.replaceChildren(); messages.replaceChildren(); plane.replaceChildren();
    STEPS.forEach(([label, color, prompt], index) => {
      const step = document.createElement('span'); step.textContent = label;
      step.style.setProperty('--step-color', color); if (index === answers.length) step.classList.add('is-current');
      if (index < answers.length) step.classList.add('is-done'); steps.append(step);
      const card = document.createElement('div'); card.className = 'tree-wizard__card'; card.style.setProperty('--step-color', color);
      const heading = document.createElement('b'); heading.textContent = label;
      const content = document.createElement('span'); content.textContent = answers[index] || `Содержимое: ${label.toLowerCase()}`;
      card.append(heading, content); if (index >= answers.length) card.classList.add('is-pending');
      if (index) { const arrow = document.createElement('div'); arrow.className = 'tree-wizard__arrow'; arrow.textContent = '↓'; plane.append(arrow); }
      plane.append(card);
      if (index < answers.length) {
        const answer = document.createElement('p'); answer.className = 'tree-wizard__answer'; answer.textContent = answers[index]; messages.append(answer);
      } else if (index === answers.length) {
        const question = document.createElement('p'); question.textContent = prompt; messages.append(question);
      }
    });
    if (answers.length === STEPS.length) { const done = document.createElement('p'); done.textContent = 'Все этапы заполнены. Создайте дерево.'; messages.append(done); }
    input.disabled = answers.length === STEPS.length || busy;
    form.querySelector('[data-next]').disabled = input.disabled;
    form.querySelector('[data-create]').disabled = answers.length !== STEPS.length || busy;
    messages.scrollTop = messages.scrollHeight;
  }
  const next = () => {
    const value = input.value.trim();
    if (!value || answers.length >= STEPS.length) { input.focus(); return; }
    answers.push(value); input.value = ''; render(); if (!input.disabled) input.focus();
  };
  form.querySelector('[data-next]').onclick = next;
  input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); next(); } });
  const mayClose = () => !busy && (!(answers.length || input.value.trim()) || window.confirm('Закрыть и потерять черновик дерева?'));
  form.querySelectorAll('[data-close]').forEach(button => { button.onclick = () => { if (mayClose()) dialog.close(); }; });
  dialog.addEventListener('cancel', event => { if (!mayClose()) event.preventDefault(); });
  const beforeUnload = event => { if (answers.length || input.value.trim()) { event.preventDefault(); event.returnValue = true; } };
  window.addEventListener('beforeunload', beforeUnload);
  dialog.addEventListener('close', () => { window.removeEventListener('beforeunload', beforeUnload); dialog.remove(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || answers.length !== STEPS.length) return;
    busy = true; render(); form.querySelector('[role=alert]').textContent = '';
    try { await createTree([...answers]); dialog.close(); }
    catch (error) { form.querySelector('[role=alert]').textContent = error.message; busy = false; render(); }
  });
  preview.addEventListener('wheel', event => { event.preventDefault(); zoom = Math.max(.3, Math.min(2, zoom * Math.exp(-event.deltaY * .0015))); applyPreview(); }, {passive:false});
  preview.addEventListener('pointerdown', event => { if (event.button !== 0) return; drag = {id:event.pointerId,x:event.clientX,y:event.clientY,px:pan.x,py:pan.y}; preview.setPointerCapture(event.pointerId); });
  preview.addEventListener('pointermove', event => { if (drag?.id !== event.pointerId) return; pan = {x:drag.px+event.clientX-drag.x, y:drag.py+event.clientY-drag.y}; applyPreview(); });
  const stop = event => { if (drag?.id === event.pointerId) drag = null; };
  preview.addEventListener('pointerup', stop); preview.addEventListener('pointercancel', stop);
  render(); dialog.showModal(); input.focus();
}
