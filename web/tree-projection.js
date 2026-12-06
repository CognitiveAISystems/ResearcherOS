/** Preserve every scientific node and its parent without mutating stored records. */
export function projectTreeNodes(nodes) {
  return nodes.map(node => ({ ...node }));
}
