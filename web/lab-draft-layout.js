// treeLayout from ResearchOS.html with a data adapter for beta.
export function layoutDraftTree(p, extra, { NODES, cell, cardHeight }, side = "right") {
 const gx=()=>0,gy=()=>0,cw=()=>cell.width,rh=()=>cell.height;
 const nodes=NODES.filter(n=>n.l===p.l&&n.t===p.t&&(n.sg||null)===(p.sg||null)&&n.id!==extra.id);
 const all=[...nodes,extra],ox=gx(p.t),oy=gy(p.l),gap=44,margin=40;
 const height=cardHeight;
 const ids=new Map(all.map(n=>[n.id,n]));
 function depth(n){let d=0,seen=new Set([n.id]);while(ids.has(n.par)&&!seen.has(n.par)){n=ids.get(n.par);seen.add(n.id);d++}return d}
 const target=depth(p)+1,positions=new Map();
 const pos=n=>positions.get(n.id)||{x:n.x-ox,y:n.y-oy};
 const children=new Map();
 for(const n of all){if(!ids.has(n.par)||n.par===n.id)continue;if(!children.has(n.par))children.set(n.par,[]);children.get(n.par).push(n);}
 for(const g of children.values())g.sort((a,b)=>side&&a.id===extra.id?(side==='left'?-1:1):side&&b.id===extra.id?(side==='left'?1:-1):a.x-b.x);
 const seen=new Set();
 function branch(n){
  seen.add(n.id);const parts=(children.get(n.id)||[]).filter(c=>!seen.has(c.id)).map(branch);
  let cursor=0;const members=[];
  for(const part of parts){const offset=cursor-part.left;for(const m of part.members)members.push({n:m.n,x:m.x+offset});part.rootX=offset;cursor+=part.right-part.left+gap;}
  const center=parts.length?(parts[0].rootX+parts[parts.length-1].rootX)/2:0;
  for(const m of members)m.x-=center;
  members.push({n,x:0});
  return {members,left:Math.min(...members.map(m=>m.x-150)),right:Math.max(...members.map(m=>m.x+150))};
 }
 const roots=all.filter(n=>!ids.has(n.par)||n.par===n.id).sort((a,b)=>a.x-b.x);
 let right=-Infinity;
 function place(root){const b=branch(root),center=Math.max(root.x-ox+150,right+gap-b.left);for(const m of b.members)positions.set(m.n.id,{x:center+m.x-150,y:m.n.y-oy});right=center+b.right;}
 for(const root of roots)if(!seen.has(root.id))place(root);
 for(const n of all)if(!seen.has(n.id))place(n);
 const prev=all.filter(n=>depth(n)===target-1);
 let bottom=Math.max(...prev.map(n=>pos(n).y+height(n)));
 const depths=[...new Set(all.map(depth).filter(d=>d>=target))].sort((a,b)=>a-b);
 for(const d of depths){
  const row=all.filter(n=>depth(n)===d),old=row.filter(n=>n.id!==extra.id);
  const y=Math.max(bottom+88,old.length?Math.min(...old.map(n=>n.y-oy)):0);
  row.forEach(n=>{positions.get(n.id).y=y;});bottom=y+Math.max(...row.map(height));
 }
 let w=cw(p.t),h=rh(p.l);all.forEach(n=>{const q=pos(n);w=Math.max(w,q.x+300+margin);h=Math.max(h,q.y+height(n)+105)});
 return {positions,w,h};
}
