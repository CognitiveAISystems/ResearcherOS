const DRAFTS_KEY = "researchos-variant-drafts";

function mountVariantSettings() {
  if (document.getElementById("app-variant-dialog")) return;
  const template = document.createElement("template");
  template.innerHTML = `
    <button type="button" id="btn-app-variant" class="btn conversation-icon-button" aria-label="Настройки" title="Настройки" aria-haspopup="dialog" aria-controls="app-variant-dialog" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 3-.5 2-2 1-2-.5-2 3.5L5 10.5v3L3.5 15l2 3.5 2-.5 2 1 .5 2h4l.5-2 2-1 2 .5 2-3.5-1.5-1.5v-3L20.5 9l-2-3.5-2 .5-2-1L14 3Z"/><circle cx="12" cy="12" r="3"/></svg>
    </button>
    <dialog id="app-variant-dialog" class="tag-settings-dialog app-variant-dialog" aria-labelledby="app-variant-title">
      <form>
        <h2 id="app-variant-title">Настройки</h2>
        <button type="button" class="modal-close" data-cancel aria-label="Закрыть настройки">×</button>
        <div class="settings-content">
        <section class="settings-trees" aria-labelledby="settings-trees-title">
          <h3 id="settings-trees-title">Управление деревьями</h3>
          <div class="view-control view-control__segmented settings-archive-switch" aria-label="Показать деревья">
            <button type="button" class="view-control__seg" data-show-archive="false" aria-pressed="true">Текущие</button>
            <button type="button" class="view-control__seg" data-show-archive="true" aria-pressed="false">Архивированные</button>
          </div>
          <div class="settings-tree-columns" data-archive="false"></div>
        </section>
        </div>
        <p role="status" aria-live="polite"></p>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Готово</button>
        </div>
      </form>
    </dialog>`;
  document.querySelector(".toolbar").append(template.content.querySelector("button"));
  document.body.append(template.content.querySelector("dialog"));
}

export const usesChatNavigation = () => document.documentElement.dataset.appVariant !== "light";

export function preserveVariantDrafts(controllers) {
  const saved = {};
  for (const [name, controller] of Object.entries(controllers)) {
    controller.rememberDraft();
    saved[name] = { drafts: [...controller.drafts], row: controller.row };
  }
  // Session storage spans this UI reload; the setting itself lives on the server
  // because the desktop origin changes its port on the next application launch.
  sessionStorage.setItem(DRAFTS_KEY, JSON.stringify(saved));
}

export function restoreVariantDrafts(controllers) {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(DRAFTS_KEY) || "null");
    sessionStorage.removeItem(DRAFTS_KEY);
  } catch { return; }
  for (const [name, controller] of Object.entries(controllers)) {
    if (!saved?.[name]) continue;
    controller.drafts = new Map(saved[name].drafts);
    if (name === "main") controller.row = saved[name].row;
    controller.input.value = controller.drafts.get(controller.row?.id || controller.draftKey()) || "";
  }
}

function mountUpdates(dialog, desktop) {
  if (!desktop?.update) return;
  const section = document.createElement('section');
  section.className = 'settings-update';
  section.setAttribute('aria-labelledby', 'settings-update-title');
  section.innerHTML = `
    <div class="settings-update-info">
      <h3 id="settings-update-title"></h3>
      <p role="status"></p>
      <details hidden><summary></summary><p translate="no"></p></details>
    </div>
    <div class="settings-update-actions"></div>`;
  dialog.querySelector('.settings-content').prepend(section);
  const actions = section.querySelector('.settings-update-actions');
  const details = section.querySelector('details');
  const status = section.querySelector('[role=status]');
  let result = {};
  let pending = '';

  function render() {
    const t = (ru, en) => document.documentElement.lang === 'en' ? en : ru;
    section.querySelector('h3').textContent = t('Обновление приложения', 'App updates') + ' · v' + desktop.version;
    details.hidden = !result.notes || !!pending;
    details.querySelector('summary').textContent = t('Что нового', 'Release notes');
    details.querySelector('p').textContent = result.notes || '';
    actions.replaceChildren();
    function button(action, label) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'btn';
      item.textContent = label;
      item.onclick = () => run(action);
      actions.append(item);
    }
    if (pending) {
      status.textContent = pending === 'check' ? t('Проверяем обновления…', 'Checking for updates…')
        : pending === 'download' ? t('Скачиваем и проверяем файл…', 'Downloading and verifying…')
        : t('Открываем папку…', 'Opening folder…');
      return;
    }
    if (result.name) {
      const instructions = {
        darwin: t('Закройте ResearcherOS, откройте DMG и перетащите приложение в «Программы» с заменой.', 'Quit ResearcherOS, open the DMG and drag the app into Applications. Confirm replacement.'),
        win32: t('Закройте ResearcherOS, запустите установщик и следуйте инструкциям.', 'Quit ResearcherOS, run the installer and follow its instructions.'),
        linux: t('Закройте ResearcherOS, замените старый AppImage и разрешите запуск нового файла в его свойствах.', 'Quit ResearcherOS, replace the old AppImage and allow execution in the new file’s properties.'),
      };
      status.textContent = t(
        `Версия ${result.version} скачана и проверена. Найдите ${result.name} в «Загрузках». `,
        `Version ${result.version} downloaded and verified. Locate ${result.name} in Downloads. `
      ) + instructions[result.platform];
      button('show', t('Показать в папке', 'Show in folder'));
      button('quit', t('Закрыть ResearcherOS', 'Quit ResearcherOS'));
      return;
    }
    if (result.version) {
      status.textContent = t('Доступна версия ', 'Available version ') + result.version;
      button('download', t('Скачать обновление', 'Download update'));
      return;
    }
    const errors = {
      unavailable: t('Для этой системы нет сборки с контрольной суммой.', 'No build with a checksum is available for this system.'),
      download: t('Не удалось скачать или проверить файл. Повторите проверку.', 'Could not download or verify the file. Check again.'),
      show: t('Файл недоступен. Проверьте обновления ещё раз.', 'File unavailable. Check for updates again.'),
      busy: t('Обновление уже выполняется.', 'Update already in progress.'),
    };
    status.textContent = result.error ? errors[result.error] || t('Не удалось проверить обновления. Попробуйте позже.', 'Could not check for updates. Try again later.')
      : result.current ? t('Установлена последняя версия', 'You’re up to date') : '';
    button('check', t('Проверить обновления', 'Check for updates'));
  }

  async function run(action) {
    if (pending) return;
    pending = action;
    details.open = false;
    render();
    try {
      result = await desktop.update(action) || {};
    } catch {
      result = { error: action };
    }
    pending = '';
    render();
    if (dialog.open && document.activeElement === document.body) actions.firstElementChild?.focus();
  }
  window.addEventListener('languagechange', render);
  render();
}

export async function initAppVariant(api, prepareSwitch, trees) {
  mountVariantSettings();
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("./app-variant.css", import.meta.url).href;
  document.head.append(stylesheet);
  document.documentElement.dataset.appVariant = "quick";
  const trigger = document.getElementById("btn-app-variant");
  const dialog = document.getElementById("app-variant-dialog");
  mountUpdates(dialog, window.researchOSDesktop);
  const form = dialog.querySelector("form");
  const status = form.querySelector(':scope > [role="status"]');
  const apply = form.querySelector('[type="submit"]');
  const cancel = dialog.querySelector('[data-cancel]');
  trigger.hidden = false;
  trigger.onclick = async () => {
    status.textContent = "";
    columns.replaceChildren();
    dialog.showModal();
    status.textContent = "Загружаем деревья…";
    try {
      await trees.refresh();
      renderTrees();
      status.textContent = "";
    } catch (error) {
      status.textContent = `Не удалось загрузить деревья. ${error.message}`;
    }
  };
  const columns = dialog.querySelector('.settings-tree-columns');
  const archiveSwitch = dialog.querySelector('.settings-archive-switch');
  let moving = false;
  archiveSwitch.onclick = event => {
    const button = event.target.closest('[data-show-archive]');
    if (!button) return;
    if (columns.dataset.archive === button.dataset.showArchive) return;
    columns.dataset.archive = button.dataset.showArchive;
    const visibleList = columns.querySelector('[data-archived="' + columns.dataset.archive + '"] .settings-program-scroll');
    if (visibleList) visibleList.scrollTop = 0;
    for (const item of archiveSwitch.children) item.setAttribute('aria-pressed', String(item === button));
  };
  function renderTrees() {
    columns.replaceChildren();
    for (const archived of [false, true]) {
      const column = document.createElement('section');
      column.dataset.archived = String(archived);
      const heading = document.createElement('h4');
      heading.textContent = archived ? 'Архивированные' : 'Текущие';
      column.append(heading);
      const scroll = document.createElement('div');
      scroll.className = 'settings-program-scroll';
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', archived ? 'Архивированные программы и деревья' : 'Текущие программы и деревья');
      column.append(scroll);
      let count = 0;
      for (const group of trees.groups()) {
        const items = group.trees.filter(tree => tree.archived === archived);
        if (!items.length) continue;
        count += items.length;
        const block = document.createElement('section');
        block.className = 'settings-program';
        const title = document.createElement('h5');
        title.textContent = group.title;
        block.append(title);
        const list = document.createElement('ul');
        for (const tree of items) {
          const row = document.createElement('li');
          const name = document.createElement('span');
          name.textContent = tree.title;
          const action = document.createElement('button');
          action.type = 'button';
          action.className = 'conversation-icon-button';
          action.title = archived ? 'Восстановить' : 'В архив';
          action.setAttribute('aria-label', `${action.title}: ${tree.title}`);
          action.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${archived ? 'M4 10l5-5M4 10l5 5M4 10h10a6 6 0 0 1 6 6v3' : 'M3 4h18v4H3zM5 8v12h14V8M10 12h4'}"/></svg>`;
          action.onclick = async () => {
            if (moving) return;
            moving = true;
            for (const button of columns.querySelectorAll('button')) button.disabled = true;
            apply.disabled = true;
            status.textContent = 'Сохраняем…';
            try {
              await trees.archive(tree.id, !archived);
              status.textContent = trees.groups().some(group => group.trees.some(item => item.id === tree.id && item.archived === !archived))
                ? (archived ? 'Дерево восстановлено.' : 'Дерево перенесено в архив.')
                : 'Не удалось изменить архив. Повторите попытку.';
            } catch (error) {
              status.textContent = `Не удалось изменить архив. ${error.message}`;
            } finally {
              moving = false;
              apply.disabled = false;
              renderTrees();
              const target = [...columns.querySelectorAll('button')].find(button => button.dataset.treeId === tree.id && button.closest('section[data-archived]').dataset.archived === columns.dataset.archive);
              (target || columns.querySelector(`section[data-archived="${columns.dataset.archive}"] button`) || cancel).focus();
            }
          };
          action.dataset.treeId = tree.id;
          row.append(name, action);
          list.append(row);
        }
        block.append(list);
        scroll.append(block);
      }
      const counter = document.createElement('span');
      counter.className = 'settings-tree-count';
      counter.textContent = count;
      heading.append(counter);
      if (!count) {
        const empty = document.createElement('p');
        empty.textContent = archived ? 'В архиве пока нет деревьев.' : 'Нет текущих деревьев.';
        scroll.append(empty);
      }
      columns.append(column);
    }
  }
  cancel.onclick = () => dialog.close();
  dialog.addEventListener("close", () => trigger.focus());
  form.onsubmit = event => {
    event.preventDefault();
    if (!moving) dialog.close();
  };
}
