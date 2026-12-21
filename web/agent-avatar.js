// The original Figma layers from ResearchOS.html, composed in the same order.
export function agentAvatar(index) {
  const eyes = ["spark", "up", "eepy", "wise"];
  const accessories = ["antenna", "leaf", "crown", "cat"];
  const layers = [`acc-${accessories[(index + Math.floor(index / 4)) % 4]}`, "base", `eyes-${eyes[index % 4]}`];
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">${layers.map((layer) =>
    `<image href="icons/agents/${layer}.svg" width="100" height="100"/>`).join("")}</svg>`;
}
