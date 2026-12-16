const modes = ["По запросу", "С подтверждением", "Автономный"];
const efforts = ["low", "medium", "high", "xhigh"];
const levels = ["Низкий", "Средний", "Высокий", "Максимальный"];
const key = agent => "koi-chat-settings:" + agent;

function options(agent) {
  try { return JSON.parse(localStorage.getItem(key(agent))) || {}; }
  catch { return {}; }
}

export function trustOpenCode(agent) {
  return agent === "opencode" && options(agent).trusted === true;
}

export function codexOptions(agent, model) {
  if (agent !== "codex") return {};
  const c = options(agent);
  const inherit = c.inherit ?? !model;
  return {codex_profile: c.profile || undefined, codex_effort: inherit ? undefined : efforts[c.effort ?? 1]};
}

export function bindModelSettings(select, trigger, loadModels, choose) {
  const host = trigger.closest('.onboarding-interview') || document.body;
  const prefix = host === document.body ? 'agent' : 'interviewAgent';
  const menus = document.createElement('div');
  menus.innerHTML = String.raw`  <div id="${prefix}Quick" class="agent-quick" role="group" aria-label="Параметры оркестратора" hidden>
    <div class="aq-title">Параметры оркестратора</div>
    <button class="aq-row" data-section="model"><span>Модель</span><small></small> ›</button>
    <button class="aq-row" data-section="mode"><span>Режим работы</span><small></small> ›</button>
    <button class="aq-row" data-section="limits"><span>Лимиты</span><small>Нет данных</small> ›</button>
    <button class="aq-row">Расширенные настройки</button>
  </div>
  <div id="${prefix}QuickSub" class="agent-quick-sub" tabindex="-1" hidden></div>
  <template data-mode-template><div class="aq-subbody"><label>Уровень рассуждений <output></output><input type="range" min="0" max="3" step="1" aria-label="Уровень рассуждений"></label><div class="aq-ticks"><span>Низкий</span><span>Макс.</span></div><p>Более высокий уровень может увеличить время и расход ресурсов.</p></div></template>
  <template data-limits-template><div class="aq-subbody"><p>Остаток запросов — нет данных</p><p>Лимит токенов — нет данных</p><p>Обновление лимита — нет данных</p></div></template>
  <dialog id="${prefix}Advanced" class="agent-advanced" aria-labelledby="${prefix}-advanced-title"><form>
    <h2 id="${prefix}-advanced-title">Расширенные настройки оркестратора</h2><p>Параметры запуска оркестратора</p>
    <div data-codex><h3><label for="${prefix}-profile">Конфигурационный профиль</label></h3>
      <input id="${prefix}-profile" name="profile" maxlength="80" pattern="[A-Za-z0-9_][A-Za-z0-9_.\-]*" placeholder="Например, research">
      <p data-profile-path></p><label class="aq-inherit"><input type="checkbox" name="inherit"> Использовать модель и уровень рассуждений из конфигурации Codex</label>
      <h3>Предпросмотр команды <button type="button" data-copy>Копировать</button></h3><pre class="aq-code"></pre><output aria-live="polite"></output></div>
    <div data-trust hidden>
      <label class="aq-inherit"><input type="checkbox" name="trusted" aria-describedby="trust-details"> Доверять локальному агенту OpenCode</label>
      <p id="trust-details">В чатах проектов OpenCode сможет менять и удалять файлы с вашими правами без системной изоляции. Для этого режима не нужен Codex CLI.</p>
      <p>ResearcherOS предупредит об изменениях за пределами чата в подключённых деревьях. Другие файлы компьютера не отслеживаются. Отмена доступна не для всех изменений.</p>
      <p>Настройка действует для следующих запросов в этом браузере. Чтобы вернуть строгий режим, снимите флажок.</p>
    </div>
    <p data-default>Конфигурация запуска не задана.</p>
    <div class="aq-actions"><button type="button" data-cancel>Отмена</button><button type="submit" class="aq-save">Сохранить</button></div>
  </form></dialog>`;
  menus.className = 'chat-menu-layer';
  menus.popover = 'manual';
  host.append(menus);
  const main = menus.querySelector('.agent-quick');
  const sub = menus.querySelector('.agent-quick-sub');
  const dialog = menus.querySelector('dialog');
  host.append(dialog);
  trigger.setAttribute('aria-controls', main.id);
  let listeners;
  const field = dialog.querySelector("form");
  let section, agent, models, generation = 0;
  const current = () => options(agent);
  const inherited = () => agent === "codex" && (current().inherit ?? !select.dataset.model);
  const save = patch => localStorage.setItem(key(agent), JSON.stringify({...current(), ...patch}));
  function close() {
    listeners?.abort();
    generation++;
    main.hidden = sub.hidden = true;
    menus.hidePopover();
    section = null;
    trigger.setAttribute("aria-expanded", "false");
  }
  function position(el, x, y) {
    el.style.left = Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)) + "px";
    el.style.top = Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8)) + "px";
  }
  function render() {
    const model = select.dataset.model;
    main.querySelector("[data-section=model] small").textContent = inherited() ? "Из конфигурации" :
      models?.find(m => m.id === model)?.label || model || "Автоматически";
    main.querySelector("[data-section=mode] small").textContent = current().mode || modes[1];
    for (const row of main.querySelectorAll("[data-section]"))
      row.setAttribute("aria-expanded", String(row.dataset.section === section));
  }
  function choice(text, checked, action) {
    const button = document.createElement("button");
    button.className = "aq-row";
    button.type = "button";
    button.setAttribute("role", "menuitemradio");
    button.setAttribute("aria-checked", String(checked));
    button.textContent = text;
    button.onclick = action;
    sub.append(button);
  }
  function openSection(name, focus = false) {
    section = name;
    render();
    const row = main.querySelector('[data-section="' + name + '"]');
    sub.replaceChildren();
    const title = document.createElement("div");
    title.className = "aq-title";
    title.textContent = row.firstElementChild.textContent;
    sub.append(title);
    if (name === "model") {
      for (const m of [{id: "", label: "Автоматически"}, ...(models || [])]) {
        choice(m.label || m.id, !inherited() && (select.dataset.model || "") === m.id, () => {
          choose(agent, m.id);
          save({model: m.id, inherit: false});
          openSection(name, true);
        });
      }
      if (!models) sub.append("Загружаем модели…");
    } else if (name === "mode") {
      for (const mode of modes) choice(mode, (current().mode || modes[1]) === mode, () => {
        save({mode}); openSection(name, true);
      });
      sub.append(menus.querySelector("[data-mode-template]").content.cloneNode(true));
      const slider = sub.querySelector("input");
      const update = () => {
        slider.setAttribute("aria-valuetext", levels[slider.value]);
        sub.querySelector("output").textContent = levels[slider.value];
        slider.style.setProperty("--aq-progress", Number(slider.value) / 3 * 100 + "%");
      };
      slider.value = current().effort ?? 1;
      update();
      slider.oninput = () => {
        if (inherited()) choose(agent, current().model || "");
        save({effort: Number(slider.value), inherit: false});
        update(); render();
      };
    } else {
      sub.append(menus.querySelector("[data-limits-template]").content.cloneNode(true));
    }
    sub.hidden = false;
    const box = main.getBoundingClientRect();
    if (box.right + sub.offsetWidth <= innerWidth - 8) position(sub, box.right, row.getBoundingClientRect().top);
    else if (box.left >= sub.offsetWidth + 8) position(sub, box.left - sub.offsetWidth, row.getBoundingClientRect().top);
    else position(sub, box.left, box.top >= sub.offsetHeight + 8 ? box.top - sub.offsetHeight : box.bottom);
    if (focus) (sub.querySelector('[aria-checked=true]') || sub.querySelector("button") || sub).focus();
  }
  function preview() {
    const profile = field.elements.profile.value.trim();
    const inherit = field.elements.inherit.checked;
    const cmd = ["codex", "exec"];
    if (profile) cmd.push("--profile", profile);
    if (!inherit) {
      const model = current().model || select.dataset.model;
      if (model) cmd.push("--model", model);
      cmd.push("-c", 'model_reasoning_effort="' + efforts[current().effort ?? 1] + '"');
    }
    cmd.push("Запрос пользователя");
    field.querySelector("pre").textContent = cmd.map(s => /^[-\w.]+$/.test(s) ? s : "'" + s.replaceAll("'", "'\\''") + "'").join(" ");
    field.querySelector("output").textContent = "";
    field.querySelector("[data-profile-path]").textContent = profile ? "~/.codex/" + profile + ".config.toml" : "";
  }
  function advanced() {
    close();
    const codex = agent === "codex";
    field.querySelector("[data-codex]").hidden = !codex;
    const openCode = agent === "opencode" && trigger.id === "btn-agent-model-settings";
    field.querySelector("[data-trust]").hidden = !openCode;
    field.elements.trusted.checked = trustOpenCode(agent);
    field.querySelector("h2").textContent = openCode ? "Доступ OpenCode к файлам" : "Расширенные настройки оркестратора";
    field.querySelector("h2 + p").hidden = openCode;
    field.elements.profile.disabled = !codex;
    field.querySelector("[data-default]").hidden = codex || openCode;
    field.querySelector("[type=submit]").hidden = !codex && !openCode;
    field.elements.profile.value = current().profile || "";
    field.elements.inherit.checked = inherited();
    preview(); dialog.showModal();
  }
  field.oninput = preview;
  field.querySelector("[data-copy]").onclick = async () => {
    try { await navigator.clipboard.writeText(field.querySelector("pre").textContent); field.querySelector("output").textContent = "Команда скопирована"; }
    catch { field.querySelector("output").textContent = "Выделите команду и скопируйте вручную"; }
  };
  field.onsubmit = event => {
    event.preventDefault();
    const inherit = field.elements.inherit.checked;
    const model = select.dataset.model || current().model || "";
    if (agent === "opencode") {
      save({trusted: field.elements.trusted.checked});
      choose(agent, select.dataset.model || "");
      dialog.close();
      return;
    }
    save({profile: field.elements.profile.value.trim(), inherit, model});
    choose(agent, inherit ? "" : model);
    dialog.close();
  };
  field.querySelector("[data-cancel]").onclick = () => dialog.close();
  dialog.onclose = () => trigger.focus();
  for (const row of main.querySelectorAll("button")) {
    row.onpointerenter = () => {
      if (row.dataset.section) openSection(row.dataset.section);
      else { section = null; sub.hidden = true; render(); }
    };
    row.onclick = () => row.dataset.section ? openSection(row.dataset.section, true) : advanced();
  }
  trigger.onclick = async () => {
    if (!main.hidden) { close(); return; }
    listeners = new AbortController();
    document.addEventListener("pointerdown", e => {
      if (!main.hidden && ![main, sub, trigger].some(el => el.contains(e.target))) close();
    }, {signal: listeners.signal});
    document.addEventListener("keydown", e => {
      if (!main.hidden && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); trigger.focus(); }
    }, {capture: true, signal: listeners.signal});
    window.addEventListener("resize", close, {signal: listeners.signal});
    agent = select.value;
    const version = ++generation;
    models = null;
    menus.showPopover();
    main.hidden = false;
    render();
    const rect = trigger.getBoundingClientRect();
    position(main, rect.left, rect.top - main.offsetHeight - 8);
    trigger.setAttribute("aria-expanded", "true");
    main.querySelector("button").focus();
    const list = await loadModels(agent);
    if (version !== generation) return;
    models = list;
    if (section === "model") openSection(section); else render();
  };

}
