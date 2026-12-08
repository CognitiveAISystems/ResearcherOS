const modes = ["По запросу", "С подтверждением", "Автономный"];
const efforts = ["low", "medium", "high", "xhigh"];
const levels = ["Низкий", "Средний", "Высокий", "Максимальный"];
const key = agent => "koi-chat-settings:" + agent;

function options(agent) {
  try { return JSON.parse(localStorage.getItem(key(agent))) || {}; }
  catch { return {}; }
}

export function codexOptions(agent, model) {
  if (agent !== "codex") return {};
  const c = options(agent);
  const inherit = c.inherit ?? !model;
  return {codex_profile: c.profile || undefined, codex_effort: inherit ? undefined : efforts[c.effort ?? 1]};
}

export function bindModelSettings(select, trigger, loadModels, choose) {
  const main = document.querySelector("#agentQuick");
  const sub = document.querySelector("#agentQuickSub");
  const dialog = document.querySelector("#agentAdvanced");
  const field = dialog.querySelector("form");
  let section, agent, models, generation = 0;
  const current = () => options(agent);
  const inherited = () => agent === "codex" && (current().inherit ?? !select.dataset.model);
  const save = patch => localStorage.setItem(key(agent), JSON.stringify({...current(), ...patch}));
  function close() {
    generation++;
    main.hidden = sub.hidden = true;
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
      sub.append(document.querySelector("#aq-mode-template").content.cloneNode(true));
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
      sub.append(document.querySelector("#aq-limits-template").content.cloneNode(true));
    }
    sub.hidden = false;
    const box = main.getBoundingClientRect();
    position(sub, box.right + sub.offsetWidth > innerWidth - 8 ? box.left - sub.offsetWidth : box.right, row.getBoundingClientRect().top);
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
    field.querySelector("[data-default]").hidden = codex;
    field.querySelector("[type=submit]").hidden = !codex;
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
    agent = select.value;
    const version = ++generation;
    models = null;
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
  document.addEventListener("pointerdown", e => {
    if (!main.hidden && ![main, sub, trigger].some(el => el.contains(e.target))) close();
  });
  document.addEventListener("keydown", e => {
    if (!main.hidden && e.key === "Escape") { e.preventDefault(); close(); trigger.focus(); }
  }, true);
  window.addEventListener("resize", close);
}
