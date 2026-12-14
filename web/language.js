(() => {
  const desktop = window.researchOSDesktop;
  const root = document.documentElement;
  let choice = desktop?.language;
  try { choice ||= localStorage.getItem("koi-language"); } catch {}
  const system = desktop?.systemLanguage || navigator.language;
  const lang = ["ru", "en"].includes(choice) ? choice : /^ru(-|$)/i.test(system) ? "ru" : "en";
  root.lang = lang;

  const switcher = document.querySelector(".language-switch");
  if (switcher) {
    for (const button of switcher.querySelectorAll("button")) {
      button.onclick = async () => {
        if (desktop?.setLanguage) await desktop.setLanguage(button.lang);
        try { localStorage.setItem("koi-language", button.lang); } catch {}
        changeLanguage(button.lang);
        window.dispatchEvent(new Event("languagechange"));
      };
    }
  }

  const dictionary = window.koiEnglish;
  const reverse = new WeakMap();
  const attributes = ["title", "aria-label", "placeholder", "data-tooltip", "alt"];
  const userContent = '[translate="no"], [contenteditable], .node-title, .node-desc, .kanban-card-title, .conversation-title, .agent-chat-q, .agent-chat-reply, .markdown-preview, .research-quick-tree[data-tree-id]';
  const controls = '.node-label, button, label, option, legend, [role="tab"], [role="menuitem"], [role="status"], .toast, .modal-title, .empty-state, .settings-label, .workspace-dock, .language-switch, #researcheros-tooltip, .chat-skills-title, .chat-skills-empty, .desktop-onboarding__lead, .desktop-onboarding__path[data-empty], .col-empty, .conversation-list-empty, #desktop-onboarding-title, .settings-content h3, #app-variant-title, .research-chat-heading, .cli-install-dialog, .onboarding-interview';
  function localize(node, key, text) {
    if (!text) return;
    const record = reverse.get(node) || {};
    const previous = record[key];
    const source = previous?.translated === text ? previous.source : text;
    const value = source.trim();
    const prefix = key === "text" && node.parentElement?.id === "save-status" && value.startsWith("Новый проект на диске:") ? "Новый проект на диске:" : null;
    const translation = prefix ? dictionary[prefix] + value.slice(prefix.length) : Object.hasOwn(dictionary, value) && dictionary[value];
    const result = root.lang === "en" && translation ? source.replace(value, () => translation) : source;
    if (text === result) return;
    record[key] = {source, translated: result};
    reverse.set(node, record);
    if (key === "text") node.data = result;
    else node.setAttribute(key, result);
  }
  function scan(node, initial = false) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, textarea, pre, code') || parent.closest(userContent)) return;
      if (initial || reverse.has(node) || parent.closest(controls)) localize(node, "text", node.data);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches(userContent)) return;
    for (const attr of attributes) localize(node, attr, node.getAttribute(attr));
    for (const child of node.childNodes) scan(child, initial);
  }
  // Remember the original shell separately from project content inserted later.
  const shell = [];
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    if (Object.hasOwn(dictionary, walker.currentNode.data.trim())) shell.push(walker.currentNode);
  }
  function changeLanguage(next) {
    root.lang = next;
    switcher?.setAttribute("aria-label", next === "ru" ? "Язык интерфейса" : "Interface language");
    for (const button of switcher?.querySelectorAll("button") || []) {
      button.setAttribute("aria-pressed", String(button.lang === next));
    }
    for (const node of shell) if (node.isConnected) scan(node, true);
    scan(root);
  }
  changeLanguage(lang);
  window.addEventListener("storage", event => {
    if (event.key === "koi-language" && ["en", "ru"].includes(event.newValue)) changeLanguage(event.newValue);
  });
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "attributes") {
        const key = record.attributeName;
        if (!record.target.closest(userContent)) localize(record.target, key, record.target.getAttribute(key));
      } else if (record.type === "characterData") scan(record.target);
      else for (const child of record.addedNodes) scan(child);
    }
  }).observe(root, {subtree: true, childList: true, characterData: true, attributeFilter: attributes});
})();
