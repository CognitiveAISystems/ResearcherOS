/** Incoming edge metadata belongs to the child; old trees retain their nodes. */
export const EDGE_LABELS = { direction: "Направление", hypothesis: "Гипотеза", evidence: "Доказательство" };
const NODE_EDGE_COLORS = { topic:'#B92461', problem:'#7774B6', cause:'#16A99A',
  remediation:'#2F7DE1', method:'#B92461', cause_evidence:'#1B96B8', sub:'#0E1F4A',
  direction:'#B92461', program:'#B92461' };

export function edgeKind(node) {
  if (node.edge_type && node.edge_type !== "direction") return node.edge_type;
  if (node.node_type === "remediation") return "hypothesis";
  if (node.node_type === "cause_evidence") return "evidence";
  return "direction";
}

export function edgeCaption(node) {
  if (edgeKind(node) !== "hypothesis") return "";
  const label = (node.edge_label || "").trim();
  return label || (node.edge_type && node.edge_type !== "direction" ? EDGE_LABELS[node.edge_type] : "");
}

export function edgeLabelHeight(node) {
  const text = edgeCaption(node);
  return text ? Math.max(44, Math.ceil(text.length / 23) * 14 + 28) : 0;
}

export function treeEdgeDefs(prefix) {
  return `<defs>${Object.entries(NODE_EDGE_COLORS).map(([type, color]) => `<marker id="${prefix}-node-${type}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="${color}"/></marker>`).join("")}</defs>`;
}

export function appendTreeEdge(group, start, end, node, prefix, onEdit) {
  const ns = "http://www.w3.org/2000/svg";
  const kind = edgeKind(node);
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", `M${start.x} ${start.y + 6} L${end.x} ${end.y - 28}`);
  path.setAttribute("class", `edge tree-edge tree-edge-${kind}`);
  const type = Object.hasOwn(NODE_EDGE_COLORS, node.node_type) ? node.node_type : 'topic';
  path.style.setProperty('--edge-color', NODE_EDGE_COLORS[type]);
  path.setAttribute("marker-end", `url(#${prefix}-node-${type})`);
  group.append(path);
  const caption = edgeCaption(node);
  if (!caption) return;
  const label = document.createElementNS(ns, "foreignObject");
  const height = edgeLabelHeight(node);
  label.setAttribute("x", String(end.x - 90));
  label.setAttribute("y", String(end.y - height - 12));
  label.setAttribute("width", "180");
  label.setAttribute("height", String(height));
  label.classList.add("tree-edge-label");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tree-edge-caption";
  button.setAttribute("aria-label", `${EDGE_LABELS[kind]}: ${caption}`);
  const heading = document.createElement("span");
  heading.className = "tree-edge-kind";
  heading.textContent = EDGE_LABELS[kind];
  const comment = document.createElement("span");
  comment.className = "tree-edge-comment";
  comment.textContent = caption;
  button.append(heading, comment);
  button.addEventListener("pointerdown", event => event.stopPropagation());
  button.addEventListener("click", event => event.stopPropagation());
  button.addEventListener("dblclick", event => {
    event.preventDefault();
    event.stopPropagation();
    onEdit(node, label);
  });
  label.append(button);
  group.append(label);
}
