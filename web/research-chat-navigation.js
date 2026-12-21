import { conversationDisplayTitle, renderMessageCard } from './chat-conversations.js';

const navIcon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${{
  plus: '<path d="M12 3v18M3 12h18"/>',
  compose: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4Z"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  tree: '<rect x="9" y="2" width="6" height="5" rx="1.5"/><rect x="2" y="17" width="6" height="5" rx="1.5"/><rect x="16" y="17" width="6" height="5" rx="1.5"/><path d="M12 7v5M5 17v-5h14v5"/>',
  chat: '<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/>',
  all: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>'
}[name]}</svg>`;

/* Program folders collect chats across their research trees. */
export class ResearchChatNavigation {
  constructor({ sidebar, rail, groups, activeTree, chooseTree, openList, collapse, leaveContext }) {
    Object.assign(this, { sidebar, rail, groups, activeTree, chooseTree, openList, collapse, leaveContext });
    this.followActive = true;
    this.sectionStates = new Map();
    this.query = '';
    this.quick = document.documentElement.dataset.appVariant === 'quick';
    this.host = document.createElement('section');
    this.host.className = 'research-chat-browser';
    this.host.innerHTML = `<header class="research-chat-heading"><h2></h2><button type="button" class="conversation-icon-button" data-research-collapse aria-label="Свернуть панель" title="Свернуть панель">${navIcon("left")}</button></header>
      <div class="research-chat-search-row"><label class="research-chat-search"><span class="sr-only">Поиск по чатам</span>${navIcon("search")}<input type="search" placeholder="Поиск по чатам" aria-label="Поиск по чатам"></label><button type="button" class="btn research-create" data-research-create aria-label="Новый чат" title="Новый чат">${navIcon("compose")}</button></div>
      <div class="research-chat-entries"></div>`;
    const foldButton = this.host.querySelector('[data-research-collapse]');
    this.searchInput = this.host.querySelector("input");
    sidebar.prepend(this.host);
    this.programs = document.createElement('nav');
    this.programs.className = 'research-programs';
    this.programs.setAttribute('aria-label', 'Научные программы');
    rail.insertBefore(this.programs, rail.querySelector('#btn-app-variant'));
    const compose = document.createElement('button');
    compose.type = 'button'; compose.className = 'btn btn-primary research-global-compose';
    compose.innerHTML = navIcon('compose');
    compose.title = 'Написать в общий чат'; compose.setAttribute('aria-label', compose.title);
    if (!this.quick) rail.append(compose);
    compose.onclick = async () => {
      if (this.controller.contextScope) return;
      compose.disabled = true;
      try {
        this.controller.setContext(null);
        await this.selectGroup(this.groups().find(g => g.id === 'global'));
        await this.controller.newChat({project_id: null});
      } finally { compose.disabled = Boolean(this.controller.contextScope); }
    };
    this.createButton = this.host.querySelector('[data-research-create]');
    if (this.quick) {
      this.host.querySelector('h2').tabIndex = 0;
      foldButton.setAttribute('aria-controls', 'agent-chat-conversations agent-chat-content');
      foldButton.id = "workspace-chat-fold";
      const add = this.addButton = document.createElement('button');
      add.type = 'button'; add.className = 'btn research-chat-add'; add.hidden = true;
      add.dataset.researchAddChat = '';
      add.innerHTML = navIcon('plus') + '<span>Новый чат</span>';
      add.onclick = async () => {
        add.disabled = true;
        try { await this.create(); } finally { add.disabled = false; }
      };
      this.host.append(add);
      const old = this.host.querySelector('.research-chat-search-row');
      const form = document.createElement('form');
      form.className = 'note-search research-folder-search';
      this.searchInput.placeholder = 'Поиск…';
      this.searchInput.setAttribute('aria-label', 'Поиск в выбранной папке');
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.setAttribute('aria-label', 'Найти');
      submit.innerHTML = navIcon('search');
      form.append(this.searchInput, submit);
      form.addEventListener('submit', event => {
        event.preventDefault();
        this.renderEntries();
      });
      old.replaceWith(form);
    }
    this.createButton.onclick = () => void this.create();
    foldButton.onclick = collapse;
    this.searchInput.oninput = event => { this.query = event.target.value; this.renderEntries(); };
    this.host.querySelector('.research-chat-entries').addEventListener('scroll', () => this.scheduleIndicators(), {passive: true});
    new ResizeObserver(() => this.scheduleIndicators()).observe(this.host);
    if (this.quick) {
      this.programs.addEventListener('scroll', () => this.scheduleIndicators(), {passive: true});
      new ResizeObserver(() => this.scheduleIndicators()).observe(this.programs);
    }
  }

  async selectGroup(group) {
    if (this.quick && this.controller.contextScope) {
      if (await this.leaveContext() === false) return;
    }
    if (!group || !this.allowsGroup(group)) return;
    this.followActive = false;
    this.groupId = group.id;
    this.quickTreeId = null;
    this.keepAllPrograms = group.id === 'all';
    this.query = ''; this.searchInput.value = '';
    this.openList();
    this.render(this.controller);
    const tree = group.trees.find(t => t.id === this.activeTree()) || group.trees[0];
    if (!this.quick && !this.controller.contextScope && tree && tree.id !== this.activeTree() && !['global', 'all'].includes(group.id)) await this.chooseTree(tree.id);
    this.render(this.controller);
  }

  async focusConversation(row) {
    if (this.controller.contextScope) return;
    if (this.quick && row && !row.project_id) {
      this.groupId = this.groups().some(group => group.id === row.program_id) ? row.program_id : 'global';
      this.quickTreeId = null;
      this.keepAllPrograms = false; this.followActive = false;
      this.render(this.controller);
      return;
    }
    if (!row?.project_id) return;
    const groups = this.groups().filter(g => !['global', 'all'].includes(g.id) && g.trees.some(t => t.projectIds.includes(row.project_id)));
    const group = groups.find(g => g.id === row.program_id) || groups.find(g => g.id === this.groupId) || groups[0];
    if (!group) return;
    this.groupId = group.id;
    this.keepAllPrograms = false;
    this.followActive = false;
    const tree = group.trees.find(t => t.projectIds.includes(row.project_id));
    this.quickTreeId = tree.id;
    if (tree.id !== this.activeTree()) await this.chooseTree(tree.id);
    this.render(this.controller);
  }

  get selectedChatTree() {
    if (['global', 'all'].includes(this.groupId)) return null;
    return this.quick || this.followActive ? this.tree : null;
  }

  get emptyPaper() {
    const scope = this.controller.contextScope;
    return scope?.kind === 'paper' && !scope.paper_slug;
  }

  create() {
    if (this.emptyPaper) return;
    if (this.controller.contextScope) return this.controller.newChat(this.controller.contextScope);
    if (this.selectedChatTree?.projectIds.length) return this.controller.newChat({project_id: this.tree.projectIds[0]});
    const scope = {project_id: null};
    if (!['global', 'all'].includes(this.groupId)) {
      scope.program_id = this.groupId;
      // This remembers where an unassigned draft is listed; it grants no project scope.
      scope.focus_project_id = this.tree?.projectIds[0] || null;
    }
    return this.controller.newChat(scope);
  }

  visibleRows(rows) {
    if (this.emptyPaper) return rows.filter(row => row.kind === "git_sync" && this.controller.acceptsScope(row));
    rows = rows.filter(row => this.controller.acceptsScope(row));
    if (this.controller.contextScope) return rows;
    const group = this.groups().find(g => g.id === this.groupId);
    if (this.selectedChatTree) return rows.filter(row => this.tree.projectIds.includes(row.project_id) && (!row.kind || row.kind === 'report' || row.kind === 'git_sync'));
    if (this.groupId === 'all') return rows;
    return rows.filter(row => this.rowInGroup(row, group));
  }

  rowInGroup(row, group) {
    if (!group || group.id === 'global') return !row.project_id && !row.program_id;
    if (row.program_id) return row.program_id === group.id;
    return group.trees.some(tree => tree.projectIds.includes(row.project_id));
  }

  allowsGroup(group) {
    const scope = this.controller?.contextScope;
    return !scope || !['all', 'global'].includes(group.id) && group.trees.some(tree => tree.projectIds.includes(scope.project_id));
  }

  render(controller) {
    if (!controller) return;
    this.controller = controller;
    const groups = this.groups();
    const scope = controller.contextScope;
    if (scope && !this.savedNavigation) {
      this.savedNavigation = {groupId: this.groupId, quickTreeId: this.quickTreeId, keepAllPrograms: this.keepAllPrograms, followActive: this.followActive, query: this.query};
      this.query = ''; this.searchInput.value = '';
    } else if (!scope && this.savedNavigation) {
      Object.assign(this, this.savedNavigation); this.savedNavigation = null;
      this.searchInput.value = this.query;
    }
    if (scope && !groups.some(group => group.id === this.groupId && this.allowsGroup(group))) {
      this.groupId = groups.find(group => this.allowsGroup(group))?.id;
    }
    this.rail.querySelectorAll('.research-global-compose, .research-manage').forEach(button => button.disabled = Boolean(scope));
    document.querySelectorAll('#btn-new-project, #projects-archive-bar button').forEach(button => button.disabled = Boolean(scope));
    const create = this.createButton;
    create.disabled = this.emptyPaper;
    if (this.addButton) this.addButton.disabled = this.emptyPaper;
    create.title = scope?.kind === 'paper' ? 'Новый чат статьи' : scope?.card_id ? 'Новый чат карточки' : scope?.board_id ? 'Новый чат метода' : scope ? 'Новый чат проекта' : 'Новый чат';
    create.setAttribute('aria-label', create.title);
    const active = this.activeTree();
    const readingChat = this.sidebar.closest('.workspace').classList.contains('is-chat-open');
    const activeGroup = groups.find(g => g.trees.some(t => t.id === active));
    if (!scope && (!this.groupId || this.followActive && !readingChat && !this.keepAllPrograms)) {
      if (activeGroup && activeGroup.id !== this.groupId) {
        this.query = ''; this.searchInput.value = '';
      }
      this.groupId = activeGroup?.id || this.groupId;
    }
    const group = groups.find(g => g.id === this.groupId) || activeGroup || groups[0];
    this.groupId = group?.id;
    if (this.quick && this.followActive && !readingChat && !scope) this.quickTreeId = active;
    this.tree = group?.trees.find(t => scope ? t.projectIds.includes(scope.project_id) : t.id === (this.quick ? this.quickTreeId || active : active)) || null;
    if (this.quick && !this.tree && !['global', 'all'].includes(this.groupId)) this.tree = group?.trees[0] || null;
    if (this.quick && this.tree && !scope) this.quickTreeId = this.tree.id;
    if (this.quick) {
      create.title = scope?.kind === 'paper' ? 'Новый чат статьи' : scope?.card_id ? 'Новый чат карточки' : scope?.board_id ? 'Новый чат метода' : scope ? 'Новый чат проекта' : this.selectedChatTree ? 'Новый чат дерева' : 'Новый общий чат';
      this.addButton.setAttribute('aria-label', create.title);
      create.title = 'Новый общий чат';
      create.setAttribute('aria-label', create.title);
      const search = this.searchInput;
      search.placeholder = 'Поиск (⌘K)';
      search.setAttribute('aria-label', scope ? 'Поиск в текущем контексте' : 'Поиск по всем чатам');
    }
    const signature = JSON.stringify([groups, this.quick ? null : this.groupId, scope, this.quick ? null : controller.rows.map(r => [r.id, r.pending, r.agent_active, r.unread, r.program_id, r.project_id])]);
    if (signature !== this.signature) {
      this.signature = signature;
      const key = this.programs.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
      if (this.quick) this.renderQuickRail(groups);
      else this.programs.replaceChildren(...groups.map(g => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'research-program';
        button.disabled = !this.allowsGroup(g);
        button.dataset.focusKey = 'program-' + g.id;
        button.dataset.programId = g.id;
        button.title = g.title; button.setAttribute('aria-label', g.title);
        button.setAttribute('aria-pressed', String(g.id === this.groupId));
        const initial = document.createElement('span'); initial.className = 'research-program-initial';
        if (g.icon) initial.innerHTML = navIcon(g.icon);
        else initial.textContent = g.title.split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase();
        const label = document.createElement('span'); label.textContent = g.title;
        button.append(initial, label);
        button.onclick = () => void this.selectGroup(g);
        return button;
      }));
      if (key) [...this.programs.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === key)?.focus({preventScroll: true});
    }
    const heading = (scope && controller.contextTitle) || group?.title || 'Чаты';
    this.host.querySelector('.research-chat-heading').classList.toggle('shows-path-program',
      !scope && !['all', 'global'].includes(group?.id) && Boolean(group?.trees.some(tree => tree.id === active)));
    this.host.querySelector('h2').textContent = heading;
    this.host.querySelector('h2').title = heading;
    if (this.quick) this.paintQuickIndicators();
    this.renderEntries();
    this.scheduleIndicators();
  }

  renderQuickRail(groups) {
    const folders = groups.filter(group => group.id !== 'all');
    this.programs.replaceChildren(...folders.map(group => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'research-program program-folder';
      button.dataset.tooltipSide = 'right';
      button.dataset.programId = group.id;
      button.dataset.focusKey = 'program-' + group.id;
      button.innerHTML = group.id === 'global'
        ? navIcon('chat')
        : '<span class="liquid-icon liquid-icon--Folder" aria-hidden="true"></span>';
      const label = document.createElement('span');
      label.textContent = group.title;
      button.append(label);
      button.onclick = () => void this.selectGroup(group);
      return button;
    }));
  }

  paintQuickIndicators() {
    for (const group of this.groups()) {
      const button = [...this.programs.children].find(item => item.dataset.programId === group.id);
      if (!button) continue;
      const rows = this.controller.rows.filter(row => this.rowInGroup(row, group));
      const unread = rows.some(row => row.unread);
      const active = rows.some(row => row.agent_active);
      button.setAttribute('aria-pressed', String(group.id === this.groupId));
      button.classList.toggle('has-unread', unread);
      button.classList.toggle('has-activity', active);
      const label = [group.title, unread ? 'Есть непрочитанный ответ' : '', active ? 'Агент отвечает' : ''].filter(Boolean).join(' · ');
      if (button.getAttribute('aria-label') !== label) {
        button.title = label;
        button.setAttribute('aria-label', label);
      }
    }
  }

  scheduleIndicators() {
    cancelAnimationFrame(this.indicatorFrame);
    this.indicatorFrame = requestAnimationFrame(() => this.paintIndicators());
  }

  paintIndicators() {
    if (!this.controller) return;
    if (this.quick) { this.paintQuickIndicators(); return; }
    const visible = node => {
      if (getComputedStyle(node).visibility !== 'visible') return false;
      const rect = node.getBoundingClientRect();
      const area = (node.closest('.research-chat-entries, .conversation-sidebar') || node).getBoundingClientRect();
      const height = Math.min(rect.bottom, area.bottom, innerHeight) - Math.max(rect.top, area.top, 0);
      return rect.width > 0 && rect.height > 0 && height >= Math.min(24, rect.height / 2);
    };
    const shown = new Set([...document.querySelectorAll('.conversation-entry[data-conversation], .agent-chat-log[data-conversation]')]
      .filter(visible).map(node => node.dataset.conversation));
    for (const group of this.groups()) {
      const button = [...this.programs.children].find(b => b.dataset.programId === group.id);
      if (!button) continue;
      const hidden = this.controller.rows.filter(row => !shown.has(row.id) && (group.id === 'all' ||
        (group.id === 'global' ? !row.project_id : row.program_id ? row.program_id === group.id : group.trees.some(t => t.projectIds.includes(row.project_id)))));
      const unread = hidden.some(row => row.unread), working = hidden.some(row => row.agent_active);
      button.classList.toggle('has-unread', unread);
      button.classList.toggle('has-activity', working);
      button.title = [group.title, unread ? 'Непрочитанные ответы' : '', working ? 'Агент отвечает…' : ''].filter(Boolean).join(' · ');
      button.setAttribute('aria-label', button.title);
    }
  }

  renderEntries() {
    this.scheduleIndicators();
    const controller = this.controller;
    if (!controller || controller.dragging) return;
    const group = this.groups().find(g => g.id === this.groupId);
    if (this.addButton) this.addButton.hidden = !group || Boolean(this.query.trim());
    const terms = this.query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const visible = this.visibleRows(controller.rows);
    const singleGit = visible.filter(row => row.kind === 'git_sync').length === 1;
    const rows = visible.filter(r => {
      if (singleGit && r.kind === 'git_sync') return true;
      const text = [conversationDisplayTitle(r.title), r.last_message_preview].join(' ').toLocaleLowerCase();
      return terms.every(term => text.includes(term));
    });
    rows.sort((a, b) => Number(b.kind === "git_sync") - Number(a.kind === "git_sync") || (Date.parse(b.updated_at || b.created_at) || 0) - (Date.parse(a.updated_at || a.created_at) || 0));
    const entries = this.host.querySelector('.research-chat-entries');
    const signature = JSON.stringify([group, this.tree?.id, controller.contextScope, rows, controller.row?.id, this.query, new Date().toDateString()]);
    if (signature === this.entriesSignature) return;
    this.entriesSignature = signature;
    if (!group) { entries.replaceChildren(); return; }
    if (this.lastFocusedTree !== this.tree?.id && this.tree) {
      for (const tree of group.trees) if (tree.id !== this.tree.id) {
        const state = this.sectionStates.get(JSON.stringify([group.id, tree.id, this.quick ? controller.contextScope : null]));
        if (state) Object.assign(state, {open: false, full: false});
      }
    }
    const searching = this.quick && this.query.trim() && !controller.contextScope;
    this.host.classList.toggle('is-searching', Boolean(searching));
    const trees = searching ? [...new Map(this.groups().filter(g => !['global', 'all'].includes(g.id)).flatMap(g => g.trees).map(t => [t.id, t])).values()] : group.trees;
    const sections = this.quick ? [{id: group.id, title: group.title, icon: 'chat', rows}] : [
      ...(rows.some(r => !r.project_id) || this.groupId === 'global' ? [{id: 'unassigned', title: 'Общие чаты', icon: 'chat', rows: rows.filter(r => !r.project_id)}] : []),
      ...trees.filter(tree => searching || !this.quick || this.groupId === 'all' || tree.id === this.tree?.id).map(tree => ({id: tree.id, title: tree.title, icon: 'tree', tree,
        disabled: Boolean(controller.contextScope && !tree.projectIds.includes(controller.contextScope.project_id)),
        rows: rows.filter(r => tree.projectIds.includes(r.project_id))}))
    ].filter(section => section.disabled || !this.query || section.rows.length);
    const focusKey = entries.contains(document.activeElement) ? document.activeElement.closest('[data-focus-key]')?.dataset.focusKey : null;
    const keep = new Set();
    for (const [index, data] of sections.entries()) {
      const key = JSON.stringify([group.id, data.id, this.quick ? controller.contextScope : null]);
      keep.add(key);
      let section = [...entries.children].find(el => el.dataset.chatSection === key);
      if (!section) {
        section = document.createElement('section'); section.className = 'research-chat-section conversation-group';
        section.dataset.chatSection = key;
        section.dataset.sectionId = data.id;
        section.innerHTML = `<h3><button type="button" class="research-chat-section-toggle">${navIcon(data.icon)}<span class="research-chat-section-title"></span>${navIcon('left')}</button></h3><div class="research-chat-section-content"></div>`;
        if (this.quick) section.querySelector('h3').innerHTML = '<span class="research-chat-section-label">' + navIcon(data.icon) + '<span class="research-chat-section-title"></span></span>';
        const button = section.querySelector('.research-chat-section-toggle');
        const content = section.lastElementChild;
        content.id = 'chat-section-' + crypto.randomUUID();
        if (button) {
          button.setAttribute('aria-controls', content.id);
          button.dataset.focusKey = 'chat-section-' + key;
          button.onclick = event => {
            if (event.detail > 1 || section.chatData.disabled) return;
            const state = this.sectionStates.get(key);
            state.open = !state.open;
            if (!state.open) state.full = false;
            this.paintSection(section);
            if (state.open && section.chatData.tree && !this.controller.contextScope) {
              this.followActive = false;
              void this.chooseTree(section.chatData.tree.id);
            }
          };
          button.ondblclick = event => {
            event.preventDefault();
            if (section.chatData.disabled) return;
            Object.assign(this.sectionStates.get(key), {open: true, full: true});
            this.paintSection(section);
          };
        }
      }
      section.chatData = data;
      section.querySelector('.research-chat-section-title').textContent = data.title;
      if (!this.sectionStates.has(key)) this.sectionStates.set(key, {open: !data.tree || data.tree.id === this.tree?.id, full: false});
      const selectedIndex = data.rows.findIndex(row => row.id === controller.row?.id);
      if (selectedIndex >= 0 && this.lastSelectedChat !== controller.row?.id && this.sidebar.closest('.workspace').classList.contains('is-chat-open')) {
        Object.assign(this.sectionStates.get(key), {open: true, full: selectedIndex >= 3});
      }
      // A map focus change reveals the corresponding tree, without opening every group.
      if (data.tree && data.tree.id === this.tree?.id && this.lastFocusedTree !== this.tree?.id) this.sectionStates.get(key).open = true;
      const button = section.querySelector('.research-chat-section-toggle');
      section.classList.toggle('research-chat-unassigned', !data.tree);
      if (button) {
        const incoming = data.tree && data.rows.find(row => row.kind === 'git_sync' && row.git_panel?.behind > 0);
        let alert = section.querySelector('.git-tree-alert');
        if (incoming && !data.disabled) {
          if (!alert) {
            alert = document.createElement('button');
            alert.type = 'button';
            alert.className = 'git-tree-alert';
            alert.textContent = '!';
            button.after(alert);
          }
          alert.title = data.title + ' · Входящих коммитов: ' + incoming.git_panel.behind + '. Открыть Git-чат';
          alert.setAttribute('aria-label', alert.title);
          alert.onclick = () => controller.select(incoming);
        } else alert?.remove();
        button.disabled = Boolean(data.disabled);
        section.classList.toggle('is-context-disabled', button.disabled);
        button.querySelector('.research-chat-section-title').textContent = data.title;
        button.title = [data.title, data.tree && data.tree.id === this.tree?.id ? 'Дерево в фокусе' : '', data.rows.some(row => row.agent_active) ? 'Агент отвечает' : '', data.rows.length > 3 ? 'Двойной клик — все чаты' : ''].filter(Boolean).join(' · ');
        button.classList.toggle('is-focused-tree', Boolean(data.tree && data.tree.id === this.tree?.id));
      }
      this.paintSection(section);
      if (entries.children[index] !== section) entries.insertBefore(section, entries.children[index] || null);
    }
    for (const section of [...entries.children]) if (!keep.has(section.dataset.chatSection)) section.remove();
    this.lastFocusedTree = this.tree?.id;
    this.lastSelectedChat = controller.row?.id;
    if (!sections.length) {
      const empty = document.createElement('p'); empty.className = 'conversation-list-empty';
      empty.textContent = 'Чаты не найдены'; entries.append(empty);
    }
    if (focusKey) [...entries.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === focusKey)?.focus({preventScroll: true});
  }

  paintSection(section) {
    this.scheduleIndicators();
    const data = section.chatData;
    const state = this.sectionStates.get(section.dataset.chatSection);
    const open = !data.disabled && (this.quick || state.open || Boolean(this.query));
    const content = section.lastElementChild;
    section.querySelector('.research-chat-section-toggle')?.setAttribute('aria-expanded', String(open));
    content.hidden = !open;
    const signature = JSON.stringify([data.rows, this.controller.row?.id, open, state.full, this.query, new Date().toDateString()]);
    if (content.dataset.signature === signature) return;
    content.dataset.signature = signature;
    if (!open) { content.replaceChildren(); return; }
    const full = this.quick || state.full || Boolean(this.query);
    this.renderChats(content, full ? data.rows : data.rows.slice(0, 3));
    if (!this.quick && data.rows.length > 3 && !this.query) {
      const more = document.createElement('button'); more.type = 'button'; more.className = 'research-chat-show-all';
      more.textContent = full ? 'Свернуть' : 'Показать все';
      more.setAttribute('aria-expanded', String(full));
      more.dataset.focusKey = 'chat-history-' + section.dataset.chatSection;
      more.onclick = () => {
        state.full = !state.full; this.paintSection(section);
        const target = state.full ? content.querySelector('.research-chat-show-all') : section.querySelector('.research-chat-section-toggle');
        target.focus({preventScroll: true});
      };
      content.append(more);
    }
  }

  renderChats(container, rows) {
    const today = new Date();
    const focusKey = container.contains(document.activeElement) ? document.activeElement.closest('[data-focus-key]')?.dataset.focusKey : null;
    const multipleGit = rows.filter(r => r.kind === 'git_sync').length > 1;
    container.replaceChildren(...rows.map(row => {
      const entry = this.controller.entry(row);
      if (row.project_id || this.quick) entry.addEventListener('click', event => {
        if (event.target.closest('[data-conversation]')) void this.focusConversation(row);
      });
      if (row.kind === 'git_sync') {
        if (multipleGit) {
          entry.querySelector('.git-summary-name').textContent = 'Git · ' + (this.controller.projectName(row.project_id) || row.project_id);
        } else entry.classList.add('is-pinned');
        return entry;
      }
      const meta = document.createElement('small'); meta.className = 'research-chat-meta';
      const kind = row.card_id ? 'Карточка' : row.board_id ? 'Метод' : row.program_id && !row.project_id ? 'Общий чат программы' : 'Разговор';
      const date = new Date(row.updated_at || row.created_at);
      const when = Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('ru', date.toDateString() === today.toDateString() ? {hour: '2-digit', minute: '2-digit'} : {day: 'numeric', month: 'short'}).format(date);
      meta.textContent = this.controller.status(row) || [kind, when].filter(Boolean).join(' · ');
      if (this.quick) {
        const button = entry.matches('[data-conversation]') ? entry : entry.querySelector('[data-conversation]');
        const title = conversationDisplayTitle(row.title);
        const author = row.last_message_role === 'user' ? 'Вы' : row.backend || 'Агент';
        const preview = row.last_message_preview || 'Нет сообщений';
        renderMessageCard(button, {
          title: title || 'Чат',
          author: row.last_message_preview ? author : '',
          text: row.agent_active ? 'Агент отвечает…' : row.pending ? 'Ожидает агента' : preview,
          date: row.updated_at || row.created_at,
          unread: row.unread,
          decision: row.priority === 'decision',
        });
        if (row.project_id) button.title = `tree/${row.project_id} · ${title}`;
        return entry;
      }
      entry.querySelector('.conversation-entry-text').append(meta);
      return entry;
    }));
    if (!rows.length) {
      const empty = document.createElement('p'); empty.className = 'conversation-list-empty';
      empty.textContent = this.query ? 'Чаты не найдены' : 'Пока нет чатов'; container.append(empty);
    }
    if (focusKey) [...container.querySelectorAll('[data-focus-key]')].find(n => n.dataset.focusKey === focusKey)?.focus({preventScroll: true});
  }
}
