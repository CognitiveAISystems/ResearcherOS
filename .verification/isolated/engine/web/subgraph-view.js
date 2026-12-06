/** Project scientific nodes into the selected nested subgraph context. */
export function subgraphView(projectId, positions, nodeSizes, groups, context = null, bounds = null) {
  if (!groups.length) return {positions, nodeSizes, edges: null};
  const byGroup = new Map(groups.map(group => [group.id, group]));
  const owner = new Map();
  for (const group of groups) for (const member of group.members) owner.set(member, group.id);
  const representative = id => {
    let current = id;
    const seen = new Set();
    while (owner.has(current) && !seen.has(current)) {
      seen.add(current);
      const parent = owner.get(current);
      if (parent === context) return current;
      current = parent;
    }
    return context === null ? current : null;
  };
  const projected = {}, sizes = {...nodeSizes};
  const membersByRep = new Map();
  for (const [id, pos] of Object.entries(positions)) {
    const rep = representative(id);
    if (!rep) continue;
    if (!membersByRep.has(rep)) membersByRep.set(rep, []);
    membersByRep.get(rep).push(pos);
    if (rep === id) projected[id] = pos;
  }
  for (const [id, members] of membersByRep) {
    const group = byGroup.get(id);
    if (!group || !members.length) continue;
    const x = members.reduce((sum, item) => sum + item.x, 0) / members.length;
    const y = members.reduce((sum, item) => sum + item.y, 0) / members.length;
    const node = {id, project_id:projectId, parent_id:null, node_type:'sub', title:group.title, members:group.members};
    projected[id] = {x, y, node};
    sizes[id] = {w:300, h:84, round:'10px'};
  }
  // A collapsed container must not cover an unrelated visible node.
  for (const [id, pos] of Object.entries(projected)) {
    if (!byGroup.has(id)) continue;
    const own = sizes[id];
    for (let pass = 0; pass < Object.keys(projected).length * 2; pass++) {
      let collision = false;
      for (const [otherId, other] of Object.entries(projected)) {
        if (otherId === id) continue;
        const otherSize = sizes[otherId] || {w:300,h:130};
        if (Math.abs(pos.y - other.y) >= (own.h + otherSize.h) / 2 + 23 ||
            Math.abs(pos.x - other.x) >= (own.w + otherSize.w) / 2 + 44) continue;
        const distance = (own.w + otherSize.w) / 2 + 44;
        const choices = [other.x - distance, other.x + distance]
          .filter(x => !bounds || (x - own.w / 2 >= bounds.x + 4 && x + own.w / 2 <= bounds.x + bounds.width - 4))
          .sort((a,b) => Math.abs(a - pos.x) - Math.abs(b - pos.x));
        if (!choices.length) continue;
        pos.x = choices[0]; collision = true;
      }
      if (!collision) break;
    }
  }
  const edges = [], seen = new Set();
  for (const [id, pos] of Object.entries(positions)) {
    if (!pos.node.parent_id) continue;
    const from = representative(pos.node.parent_id), to = representative(id);
    if (!from || !to || from === to || !projected[from] || !projected[to]) continue;
    const key = `${from}\0${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({from, to, node: to === id ? pos.node : projected[to].node});
  }
  return {positions:projected, nodeSizes:sizes, edges};
}
