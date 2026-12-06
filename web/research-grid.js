/** Calculate independent column widths and row heights for tree content. */
export function researchGrid(rows) {
  const columnCount = Math.max(0, ...rows.map(row => row.length));
  const columns = Array(columnCount).fill(1000);
  const heights = Array(rows.length).fill(700);
  const rounded = value => Math.ceil((value + 120) / 100) * 100;
  rows.forEach((row, r) => row.forEach((content, c) => {
    if (!content) return;
    columns[c] = Math.max(columns[c], rounded(content.width));
    heights[r] = Math.max(heights[r], rounded(content.height));
  }));
  const offsets = sizes => {
    const result = [0];
    for (const size of sizes) result.push(result.at(-1) + size);
    return result;
  };
  return { columns, heights, x: offsets(columns), y: offsets(heights) };
}

/** Resolve a visible adjacent tree without diagonal jumps. */
export function gridNeighbor(regions, activeId, direction, hiddenIds = new Set()) {
  const active = regions.find(region => region.projectId === activeId);
  if (!active) return null;
  const visible = regions.filter(region => !hiddenIds.has(region.projectId));
  if (direction === 'left' || direction === 'right') {
    const same = visible.filter(region => region.row === active.row &&
      (direction === 'left' ? region.column < active.column : region.column > active.column));
    same.sort((a, b) => direction === 'left' ? b.column - a.column : a.column - b.column);
    return same[0]?.projectId ?? null;
  }
  if (direction !== 'up' && direction !== 'down') return null;
  const rows = [...new Set(visible.map(region => region.row))]
    .filter(row => direction === 'up' ? row < active.row : row > active.row)
    .sort((a, b) => direction === 'up' ? b - a : a - b);
  if (!rows.length) return null;
  const candidates = visible.filter(region => region.row === rows[0]).sort((a, b) => a.column - b.column);
  return (candidates.find(region => region.column === active.column) || candidates.at(-1))?.projectId ?? null;
}

export function inferGridMode(viewport, activeCards, otherCards, row, wasFocus = false) {
  const intersects = card => card.x < viewport.x + viewport.width && card.x + card.width > viewport.x &&
    card.y < viewport.y + viewport.height && card.y + card.height > viewport.y;
  const contained = card => card.x >= viewport.x && card.y >= viewport.y &&
    card.x + card.width <= viewport.x + viewport.width && card.y + card.height <= viewport.y + viewport.height;
  const otherFullyVisible = otherCards.some(contained);
  if (activeCards.length && !otherFullyVisible &&
      (activeCards.every(contained) || (wasFocus && activeCards.some(intersects)))) return 'researcher';
  if (row && viewport.width <= row.width * 3.2 && viewport.height <= row.height * 2.8) return 'teamlead';
  return 'chief';
}

export function fullyVisibleTree(viewport, groups) {
  const contains = card => card.x >= viewport.x && card.y >= viewport.y &&
    card.x + card.width <= viewport.x + viewport.width && card.y + card.height <= viewport.y + viewport.height;
  const showing = groups.filter(group => group.cards.some(contains));
  return showing.length === 1 && showing[0].cards.every(contains) ? showing[0].id : null;
}
