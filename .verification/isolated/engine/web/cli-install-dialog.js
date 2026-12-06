import { cliAgentAvatars } from "./cli-agent-avatar.js";

let pending;

export function installedAgentStatus(readStatus) {
  if (!pending) pending = check().finally(() => { pending = null; });
  return pending;

  async function check() {
    let status = await readStatus();
    if (status.cli.some(agent => agent.available)) return status;

    const dialog = document.createElement("dialog");
    dialog.className = "cli-install-dialog";
    dialog.setAttribute("aria-labelledby", "cli-install-title");
    const avatar = cliAgentAvatars[Math.floor(Math.random() * cliAgentAvatars.length)];
    const layers = avatar.map(src => `<image href="${src}" x="0" y="0" width="100" height="100"/>`).join("");
    dialog.innerHTML = `
      <div class="cli-install-avatar" aria-hidden="true"><svg viewBox="0 0 100 100" focusable="false">${layers}</svg></div>
      <h2 id="cli-install-title">Установите CLI-агента</h2>
      <p>Для работы нужен хотя бы один CLI-агент: Claude Code, Cursor, Codex или OpenCode.</p>
      <p role="status"></p>
      <button class="btn btn-primary" type="button">Проверить установку</button>`;
    document.body.append(dialog);
    dialog.addEventListener("cancel", event => event.preventDefault());
    const button = dialog.querySelector("button");
    const message = dialog.querySelector('[role="status"]');
    let ready = false;
    dialog.showModal();
    await new Promise(resolve => {
      button.onclick = async () => {
        if (ready) { resolve(); return; }
        button.disabled = true;
        dialog.classList.add("checking");
        message.textContent = "Проверяем установку…";
        try {
          [status] = await Promise.all([readStatus(), new Promise(done => setTimeout(done, 450))]);
          const agents = status.cli.filter(agent => agent.available);
          ready = agents.length > 0;
          message.textContent = ready ? agents.map(agent => agent.label).join(", ") : "CLI всё ещё не установлен.";
          if (ready) {
            dialog.querySelector("h2").textContent = "Агент готов к работе";
            dialog.querySelector("p").hidden = true;
            button.textContent = "Продолжить";
          }
        } catch {
          message.textContent = "Не удалось проверить установку. Попробуйте ещё раз.";
        } finally {
          dialog.classList.remove("checking");
          button.disabled = false;
          button.focus();
        }
      };
    });
    dialog.close();
    dialog.remove();
    return status;
  }
}
