const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const url = 'data:text/javascript;base64,' + Buffer.from(fs.readFileSync('web/subgraph-view.js', 'utf8')).toString('base64');

test('nested groups project edges to visible representatives without duplicates', async () => {
  const {subgraphView} = await import(url);
  const positions = Object.fromEntries([
    ['a', null], ['b', 'a'], ['c', 'a'], ['d', 'c']
  ].map(([id,parent_id], i) => [id, {x:i*100, y:i*100, node:{id,parent_id,node_type:'cause'}}]));
  const groups = [{id:'sg-inner', title:'Inner', members:['b','c']},
    {id:'sg-outer', title:'Outer', members:['sg-inner','d']}];
  const root = subgraphView('p', positions, {}, groups);
  assert.deepEqual(Object.keys(root.positions).sort(), ['a','sg-outer']);
  assert.deepEqual(root.edges.map(edge => [edge.from,edge.to]), [['a','sg-outer']]);
  const outer = subgraphView('p', positions, {}, groups, 'sg-outer');
  assert.deepEqual(Object.keys(outer.positions).sort(), ['d','sg-inner']);
  assert.deepEqual(outer.edges.map(edge => [edge.from,edge.to]), [['sg-inner','d']]);
  const inner = subgraphView('p', positions, {}, groups, 'sg-inner');
  assert.deepEqual(Object.keys(inner.positions).sort(), ['b','c']);
  assert.equal(inner.edges.length, 0);
});

test('a collapsed group does not cover an unrelated node', async () => {
  const {subgraphView} = await import(url);
  const positions = {
    a:{x:400,y:200,node:{id:'a',node_type:'cause'}},
    b:{x:420,y:200,node:{id:'b',node_type:'cause'}},
    c:{x:450,y:200,node:{id:'c',node_type:'problem'}},
  };
  const sizes = {a:{w:300,h:84},b:{w:300,h:84},c:{w:300,h:84}};
  const view = subgraphView('p', positions, sizes, [{id:'sg-g',title:'G',members:['a','b']}], null,
    {x:0,y:0,width:1000,height:700});
  assert.ok(Math.abs(view.positions['sg-g'].x - view.positions.c.x) >= 344);
  assert.equal(positions.a.x, 400);
});
