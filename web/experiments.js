const colors = ["#bd2866", "#3469ce", "#ad620c", "#138466", "#8755cb", "#1481a1"];
const labels = {
  archived: "Архив", connected: "Подключено", waiting: "Ждём метрики", ssh_error: "Нет связи по SSH",
  source_error: "Проверь папку и Python 3", invalid_data: "Ошибка чтения событий",
  event_too_large: "Событие больше 8 МиБ",
};

function node(tag, parent, text) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  parent.append(item);
  return item;
}

function trainingStatus(parent, run) {
  if (run.status === "local" || run.status === "archived") {
    const states = {queued:"В очереди", running:"Выполняется", finished:"Завершён", failed:"Ошибка", cancelled:"Отменён", paused:"На паузе"};
    node("small", parent, states[run.training] || (run.status === "archived" ? "Статус неизвестен" : "Без TensorBoard"));
    return;
  }
  const available = ["connected", "waiting"].includes(run.status);
  const connection = available ? "connected" : ["source_error", "ssh_error"].includes(run.status) ? "disconnected" : "read error";
  const state = !available && run.training === "running" ? "unknown" : run.training || "unknown";
  const label = node("small", parent);
  label.className = "exp-state";
  label.title = labels[run.status] + (state === "unknown" ? " · Статус обучения не подтверждён" : "");
  node("span", label, connection + " · ");
  node("b", label, state).dataset.state = state;
  if (!available && run.updated && Object.values(run.metrics || {}).some(points => points?.length)) {
    const en = document.documentElement.lang === "en";
    const date = new Date(run.updated * 1000).toLocaleString(en ? "en" : "ru");
    node("br", label);
    node("span", label, (en ? "Cached data from " : "Данные сохранены ") + date);
  }
}

function plot(parent, tag, runs, smoothing, pin, showStatus = false) {
  const card = node("article", parent);
  const heading = node("div", card);
  heading.className = "exp-heading";
  node("h3", heading, tag);
  pin?.(heading, "metric:" + tag, tag);
  const values = node("div", card);
  const series = runs.filter(r => r.metrics[tag]).map(run => {
    const line = showStatus ? node("div", values) : values;
    if (showStatus) {
      line.className = "exp-series";
      const name = node("span", line, run.name);
      name.title = run.name;
      name.style.setProperty("--run-color", run.color);
      trainingStatus(line, run);
    }
    const value = node("output", line);
    value.style.color = run.color;
    value.title = run.name;
    let last;
    const points = run.metrics[tag].map(([x, y]) => {
      last = last === undefined ? y : smoothing * last + (1 - smoothing) * y;
      return [x, last];
    });
    return {points, value, color: run.color};
  });
  const canvas = node("canvas", card);
  canvas.setAttribute("aria-label", tag);
  const ctx = canvas.getContext("2d");
  let low = Infinity, high = -Infinity;
  for (const {points} of series) for (const [, y] of points) {
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  if (high === low) { low -= 0.5; high += 0.5; }
  const format = n => Number(n.toPrecision(4)).toString();
  return function paint(min, max, step) {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.scale(ratio, ratio);
    const x = n => 56 + (w - 76) * (n - min) / (max - min);
    const y = n => 12 + (h - 40) * (high - n) / (high - low);
    const css = getComputedStyle(card);
    ctx.font = "11px Inter, sans-serif";
    ctx.fillStyle = css.color;
    ctx.strokeStyle = css.borderTopColor;
    for (let i = 0; i <= 4; i++) {
      const v = low + (high - low) * i / 4;
      ctx.textAlign = "right";
      ctx.fillText(format(v), 49, y(v) + 4, 48);
      ctx.beginPath(); ctx.moveTo(x(min), y(v)); ctx.lineTo(x(max), y(v)); ctx.stroke();
      if (i % 2 === 0) {
        const tick = Math.round(min + (max - min) * i / 4);
        if (i === 2 && max - min < 2) continue;
        ctx.textAlign = "center";
        ctx.fillText(format(tick), x(tick), h - 6, 40);
      }
    }
    ctx.lineWidth = 2;
    for (const {points, color, value} of series) {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.beginPath();
      for (const [a, b] of points) ctx.lineTo(x(a), y(b));
      ctx.stroke();
      const near = step == null ? points.at(-1) : points.reduce((p, q) =>
        Math.abs(p[0] - step) <= Math.abs(q[0] - step) ? p : q);
      const visible = step == null || (step >= points[0][0] && step <= points.at(-1)[0]);
      value.textContent = visible ? format(near[1]) + " · " + near[0] : "—";
      if (visible) {
        ctx.beginPath(); ctx.arc(x(near[0]), y(near[1]), 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (step != null) {
      ctx.strokeStyle = css.color;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(x(step), 10); ctx.lineTo(x(step), h - 28); ctx.stroke();
    }
  };
}

export const syncQuestion = "Восстанови синхронизацию метрик удалённых запусков. Обучение не перезапускай.";

export function experimentsPanel(api, recover) {
  const panel = document.createElement("section");
  panel.id = "experiments-workspace";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="exp-content">
      <header><h2>Эксперименты</h2><input class="exp-search" type="search" aria-label="Поиск графиков" placeholder="Поиск графиков"></header>
      <header><span>Значение · шаг</span><label>Сглаживание
        <input type="range" min="0" max="90" value="0" step="1"><output>0</output></label></header>
      <p role="status"></p><div class="exp-plots"></div>
    </div>
    <aside><header><h3>Запуски</h3>
      <button class="exp-sync" type="button" hidden aria-label="Восстановить синхронизацию через агента" title="Восстановить синхронизацию через агента">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 4v6h-6M3 20v-6h6M3.5 9a9 9 0 0 1 16.9-1L21 10M3 14l.6 2a9 9 0 0 0 16.9-1"/>
        </svg>
      </button></header><div role="alert"></div><input type="search" placeholder="Метод, карточка или запуск" aria-label="Поиск запусков">
      <select aria-label="Источник"></select>
      <div class="exp-selection"><button type="button">Выбрать все</button><button type="button">Снять выделение</button></div>
      <div class="exp-runs"></div></aside>`;
  const find = s => panel.querySelector(s);
  const plots = find(".exp-plots"), list = find(".exp-runs"), info = find("p");
  const chartSearch = find(".exp-search");
  const smooth = find("[type=range]"), search = find("aside [type=search]"), source = find("select");
  const sync = find(".exp-sync"), errorBox = find("[role=alert]");
  sync.onclick = async () => {
    const current = project;
    sync.disabled = true;
    sync.setAttribute("aria-busy", "true");
    errorBox.textContent = "";
    try {
      await recover(current);
    } catch (error) {
      if (current === project) errorBox.textContent = error.message;
    } finally {
      sync.disabled = false;
      sync.removeAttribute("aria-busy");
    }
  };
  let timer, project, runs = [], paints = [], min, max, version = 0;
  const excluded = new Set();
  const selectAll = find(".exp-selection button"), clear = find(".exp-selection button:last-child");
  selectAll.onclick = () => { excluded.clear(); render(); };
  clear.onclick = () => { for (const run of runs) excluded.add(run.id); render(); };
  let pins = new Set();
  const storageKey = () => "experiment-pins:" + project;
  function pin(parent, key, title) {
    const button = node("button", parent);
    const active = pins.has(key);
    button.type = "button";
    button.className = "exp-pin";
    button.title = (active ? "Открепить " : "Закрепить ") + title;
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", String(active));
    button.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M14 3l7 7-2 1-4 4v5L4 9h5l4-4zM9.5 14.5L3 21"/></svg>`;
    button.onclick = () => {
      if (active) pins.delete(key); else pins.add(key);
      saveSettings();
      render();
      const moved = [...panel.querySelectorAll(".exp-pin")].find(el => el.dataset.key === key);
      moved?.focus();
    };
    button.dataset.key = key;
  }
  function paint(step) {
    for (const fn of paints) fn(min, max, step);
  }
  function draw() {
    plots.replaceChildren();
    paints = [];
    const selected = runs.filter(r => !excluded.has(r.id));
    selectAll.disabled = selected.length === runs.length;
    clear.disabled = !selected.length;
    const tags = new Set();
    min = Infinity; max = -Infinity;
    for (const r of selected) for (const [tag, data] of Object.entries(r.metrics)) {
      tags.add(tag);
      min = Math.min(min, data[0][0]);
      max = Math.max(max, data.at(-1)[0]);
    }
    if (min === max) max++;
    find("output").value = smooth.value / 100;
    find("header span").textContent = (+smooth.value ? "Сглаженное значение" : "Значение") + " · шаг";
    const groups = new Map([[null, []]]);
    const query = chartSearch.value.toLowerCase().trim();
    for (const tag of tags) {
      if (!tag.toLowerCase().includes(query)) continue;
      const prefix = tag.slice(0, Math.max(0, tag.lastIndexOf("/")));
      const group = pins.has("metric:" + tag) ? null : prefix;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(tag);
    }
    for (const [prefix, metrics] of groups) {
      if (!metrics.length) continue;
      const zone = node("section", plots);
      node("h3", zone, prefix === null ? "Закреплённые" : prefix || "Общие");
      const grid = node("div", zone);
      grid.className = "exp-grid";
      for (const tag of metrics) paints.push(plot(grid, tag, selected, smooth.value / 100, pin, prefix === null));
    }
    if (tags.size && !paints.length) node("p", plots, "Графики не найдены");
    if (!tags.size) node("p", plots, !runs.length ? "Графики появятся автоматически, когда агент запустит обучение с логированием TensorBoard." :
      !selected.length ? "Отметь запуски для сравнения." : "Пока нет скалярных метрик. Проверь состояние источников.");
    paint();
  }
  function filter() {
    const query = search.value.trim().toLowerCase();
    for (const row of list.children) {
      row.hidden = !row.textContent.toLowerCase().replaceAll("\u202f", " ").includes(query.replaceAll("\u202f", " ")) ||
        Boolean(source.value && source.value !== row.dataset.host);
    }
  }
  async function showJournal(run, trigger) {
    const en = document.documentElement.lang === "en";
    const dialog = node("dialog", panel);
    dialog.className = "exp-journal";
    dialog.setAttribute("aria-labelledby", "exp-journal-title");
    const header = node("header", dialog);
    const heading = node("div", header);
    node("small", heading, en ? "Run report" : "Технический отчёт");
    node("h2", heading, run.name).id = "exp-journal-title";
    const close = node("button", header, "×");
    close.type = "button";
    close.setAttribute("aria-label", en ? "Close report" : "Закрыть отчёт");
    close.onclick = () => dialog.close();
    dialog.onclose = () => {
      dialog.remove();
      if (!panel.hidden) (trigger.isConnected ? trigger :
        [...list.querySelectorAll(".exp-report")].find(el => el.dataset.id === run.id))?.focus();
    };
    node("p", dialog, [run.method, run.title, run.id].join(" · ")).className = "exp-journal-context";
    const body = node("section", dialog, en ? "Loading…" : "Загружаем записи…");
    body.tabIndex = 0;
    body.setAttribute("aria-label", en ? "Run history" : "История запуска");
    dialog.showModal();
    try {
      const entries = await api.experimentJournal(project, run.id);
      if (!dialog.open) return;
      body.textContent = entries.length ? "" : en ? "No entries for this run yet." : "Для этого запуска пока нет записей.";
      for (const entry of entries.reverse()) {
        const article = node("article", body);
        article.translate = false;
        node("b", article, entry.actor);
        const date = new Date(entry.at);
        node("time", article, date.toLocaleString(en ? "en" : "ru", {dateStyle:"medium", timeStyle:"long"})).dateTime = entry.at;
        node("p", article, entry.text);
      }
    } catch {
      body.textContent = en ? "Could not load entries. Reopen the report to retry." : "Не удалось загрузить записи. Закройте отчёт и откройте его снова.";
    }
  }
  function render() {
    const failed = runs.filter(r => r.host && ["ssh_error", "source_error"].includes(r.status));
    sync.hidden = !failed.length;
    panel.failedSources = failed.map(r => r.name + " (" + r.host + ")").join(", ");
    if (sync.hidden) errorBox.textContent = "";
    const host = source.value;
    source.replaceChildren(new Option("Все источники", ""));
    list.replaceChildren();
    // Keep series colors independent of incoming metric updates and pin order.
    runs.forEach((run, i) => { run.color = colors[i % colors.length]; });
    const pinned = run => Number(pins.has("run:" + run.id));
    const ordered = [...runs].sort((a, b) =>
      pinned(b) - pinned(a) || (b.updated ?? -Infinity) - (a.updated ?? -Infinity));
    for (const run of ordered) {
      const row = node("div", list);
      const label = node("label", row);
      const box = node("input", label);
      box.type = "checkbox";
      box.checked = !excluded.has(run.id);
      box.onchange = () => {
        if (box.checked) excluded.delete(run.id); else excluded.add(run.id);
        draw();
      };
      const body = node("div", label);
      pin(row, "run:" + run.id, run.name);
      node("b", body, run.name.replace(/(\d) (?=\d{3}\b)/g, "$1\u202f")).style.setProperty("--run-color", run.color);
      node("small", body, run.method + " / " + run.title).className = "exp-path";
      row.dataset.host = run.host || "Локально";
      if (![...source.options].some(o => o.value === row.dataset.host)) source.add(new Option(row.dataset.host, row.dataset.host));
      const time = run.updated && ["connected", "waiting", "local", "archived"].includes(run.status) ? new Date(run.updated * 1000).toLocaleString("ru") : "";
      trainingStatus(body, run);
      node("small", body, [row.dataset.host, run.status === "connected" ? "" : labels[run.status], time].filter(Boolean).join(" · "));
      const report = node("button", row, "Отчёт");
      report.type = "button";
      report.className = "exp-report";
      report.dataset.id = run.id;
      report.setAttribute("aria-label", (document.documentElement.lang === "en" ? "Report · " : "Отчёт · ") + run.name);
      report.setAttribute("aria-haspopup", "dialog");
      report.onclick = () => showJournal(run, report);
    }
    if ([...source.options].some(o => o.value === host)) source.value = host;
    filter();
    draw();
  }
  function saveSettings() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify([...pins]));
      localStorage.setItem(storageKey() + ":smoothing", smooth.value);
    } catch { /* Session only. */ }
  }
  let revision;
  async function poll(epoch) {
    try {
      const [data, prefs] = await Promise.all([api.getExperiments(project), api.experimentPanel?.(project)]);
      if (version !== epoch) return;
      const changed = prefs?.revision && revision !== prefs.revision;
      if (changed) {
        const previous = revision || "";
        revision = prefs.revision;
        for (const [tag, active] of Object.entries(prefs.pins || {})) {
          if (prefs.pinVersions?.[tag] <= previous) continue;
          if (active) pins.add("metric:" + tag); else pins.delete("metric:" + tag);
        }
        if (prefs.smoothing != null && prefs.smoothingVersion > previous) smooth.value = Math.round(prefs.smoothing * 100);
        saveSettings();
        try { localStorage.setItem(storageKey() + ":revision", revision); } catch { /* Session only. */ }
      }
      info.textContent = "";
      const signature = rows => JSON.stringify(rows.map(r => [r.id, r.updated, r.status, r.training, r.name, r.title, r.method]));
      if (changed || !runs.length || signature(data) !== signature(runs)) {
        runs = data;
        render();
      }
    } catch (error) {
      if (version === epoch) info.textContent = "Нет обновлений. " + error.message;
    }
    if (version === epoch) timer = setTimeout(() => poll(epoch), 10000);
  }
  chartSearch.oninput = draw;
  smooth.oninput = () => { draw(); saveSettings(); };
  search.oninput = source.onchange = filter;
  plots.onpointermove = e => {
    if (e.target.tagName !== "CANVAS") return;
    const f = Math.max(0, Math.min(1, (e.offsetX - 56) / (e.target.clientWidth - 76)));
    paint(Math.round(min + f * (max - min)));
  };
  plots.onpointerout = () => paint();
  const observer = new ResizeObserver(() => paint());
  panel.close = () => {
    panel.querySelector(".exp-journal[open]")?.close();
    version++;
    clearTimeout(timer);
    observer.disconnect();
    panel.hidden = true;
  };
  panel.open = id => {
    panel.dataset.project = id || "";
    panel.close();
    if (project !== id) {
      project = id;
      chartSearch.value = "";
      revision = null;
      smooth.value = 0;
      try {
        pins = new Set(JSON.parse(localStorage.getItem(storageKey()) || "[]"));
        revision = localStorage.getItem(storageKey() + ":revision");
        smooth.value = localStorage.getItem(storageKey() + ":smoothing") || 0;
      }
      catch { pins = new Set(); }
      errorBox.textContent = "";
      excluded.clear();
      search.value = source.value = "";
      runs = [];
      render();
    }
    panel.hidden = false;
    observer.observe(plots);
    info.textContent = id ? "Загрузка…" : "Выбери дерево";
    if (id) poll(version);
  };
  return panel;
}

// Batch chart rows rendered together without requesting unrelated histories.
const loading = new Map();
function readRuns(context, config) {
  const key = context.project;
  if (!loading.has(key)) {
    const batch = {runs: new Set(), metrics: new Set()};
    batch.promise = Promise.resolve().then(() => {
      loading.delete(key);
      return context.load(key, batch);
    });
    loading.set(key, batch);
  }
  const batch = loading.get(key);
  for (const id of config.runs) batch.runs.add(id);
  for (const tag of config.metrics) batch.metrics.add(tag);
  return batch.promise;
}

export async function chooseCharts(context, previous) {
  const dialog = document.createElement("dialog");
  dialog.className = "chart-picker";
  dialog.setAttribute("aria-label", "Интерактивные графики");
  dialog.innerHTML = `<form method="dialog">
    <h3>Интерактивные графики</h3>
    <input type="search" placeholder="Поиск графиков" aria-label="Поиск графиков" autofocus>
    <b>Метрики в одном ряду · до 4</b><div class="chart-options"></div>
    <b>Запуски</b><div class="chart-options"></div>
    <label>Сглаживание <input type="range" min="0" max="90"><output></output></label>
    <div role="status">Загрузка…</div>
    <footer><button type="button" class="btn">Отмена</button><button class="btn" disabled value="ok">Вставить</button></footer>
  </form>`;
  document.body.append(dialog);
  const [tags, runs] = dialog.querySelectorAll(".chart-options");
  const [cancel, submit] = dialog.querySelectorAll("button");
  const [search, smooth] = dialog.querySelectorAll("input");
  const status = dialog.querySelector('[role="status"]');
  const selected = el => [...el.querySelectorAll("input:checked")].map(box => box.value);
  const result = () => ({ metrics: selected(tags), runs: selected(runs), smoothing: smooth.value / 100 });
  const closed = new Promise(resolve => {
    dialog.onclose = () => {
      resolve(dialog.returnValue === "ok" ? result() : null);
      dialog.remove();
    };
  });
  cancel.onclick = () => dialog.close();
  dialog.querySelector("form").onsubmit = e => { if (submit.disabled) e.preventDefault(); };
  submit.classList.add("chart-insert");
  submit.textContent = previous ? "Применить" : "Вставить";
  smooth.value = Math.round((previous?.smoothing || 0) * 100);
  smooth.oninput = () => { dialog.querySelector("output").value = smooth.value / 100; };
  smooth.oninput();
  dialog.showModal();
  function choice(container, label, value, checked) {
    const row = node("label", container);
    const box = node("input", row);
    box.type = "checkbox"; box.value = value; box.checked = checked;
    node("span", row, label);
  }
  context.load(context.project).then(data => {
    const names = new Set(data.flatMap(r => Object.keys(r.metrics)));
    for (const tag of [...names].sort()) choice(tags, tag, tag, previous?.metrics.includes(tag));
    for (const r of data) choice(runs, r.name + " · " + r.title, r.id,
      previous ? previous.runs.includes(r.id) : r.card === context.card);
    function validate() {
      const current = result();
      const chosen = data.filter(r => current.runs.includes(r.id));
      const missing = current.metrics.find(tag => !chosen.some(r => r.metrics[tag]?.length));
      status.textContent = !names.size ? "В дереве пока нет метрик." :
        current.metrics.length > 4 ? "В одном ряду помещается до четырёх графиков." :
        chosen.length > 32 ? "Выберите до 32 запусков." :
        missing && chosen.length ? "Нет данных для " + missing : "";
      submit.disabled = Boolean(status.textContent) || !chosen.length || !current.metrics.length;
    }
    dialog.onchange = validate;
    search.oninput = () => {
      for (const row of tags.children) row.hidden = !row.textContent.toLowerCase().includes(search.value.trim().toLowerCase());
    };
    search.oninput();
    validate();
  }).catch(error => { status.textContent = error.message; });
  return closed;
}

export function reportCharts(el, context, config, edit, remove) {
  el.replaceChildren();
  el.classList.add("chart-row");
  const bar = node("div", el);
  bar.className = "exp-heading";
  const legend = node("div", bar);
  node("small", el, (config.smoothing ? "Сглаженное значение" : "Значение") + " · шаг обучения");
  if (edit) {
    for (const [title, fn] of [["Изменить", edit], ["Удалить", remove]]) {
      const button = node("button", bar, title);
      button.type = "button"; button.className = "btn"; button.onclick = fn;
    }
  }
  const status = node("small", el, "Загрузка графиков…");
  const grid = node("div", el);
  grid.className = "exp-plots report-chart-grid";
  grid.style.setProperty("--columns", config.metrics.length);
  let min, max, paints = [];
  const paint = step => paints.forEach(fn => fn(min, max, step));
  grid.onpointermove = event => {
    if (event.target.tagName !== "CANVAS") return;
    const pos = (event.offsetX - 56) / (event.target.clientWidth - 76);
    paint(Math.round(min + Math.min(1, Math.max(0, pos)) * (max - min)));
  };
  grid.onpointerleave = () => paint();
  const resize = new ResizeObserver(() => paint());
  resize.observe(grid);
  async function update() {
    try {
      if (!context.active()) return;
      const data = await readRuns(context, config);
      if (!el.isConnected || !el.contains(grid) || !context.active()) return;
      const rows = data.map((r, i) => ({...r, color: colors[i % colors.length]})).filter(r => config.runs.includes(r.id));
      legend.replaceChildren();
      grid.replaceChildren();
      paints = [];
      min = Infinity; max = -Infinity;
      for (const row of rows) {
        const item = node("div", legend);
        item.className = "report-chart-run";
        node("span", item, row.name).style.setProperty("--run-color", row.color);
        trainingStatus(item, row);
        for (const tag of config.metrics) {
          const points = row.metrics[tag];
          if (!points?.length) continue;
          min = Math.min(min, points[0][0]);
          max = Math.max(max, points.at(-1)[0]);
        }
      }
      status.textContent = rows.length !== config.runs.length ? "Часть запусков недоступна на этом компьютере." : "";
      if (min === max) max++;
      for (const tag of config.metrics) {
        if (rows.some(r => r.metrics[tag]?.length)) paints.push(plot(grid, tag, rows, config.smoothing || 0));
        else node("p", grid, tag + " · нет данных");
      }
      paint();
    } catch (error) { status.textContent = error.message; }
    finally {
      if (el.isConnected && el.contains(grid)) setTimeout(update, 10000);
      else resize.disconnect();
    }
  }
  void update();
}
