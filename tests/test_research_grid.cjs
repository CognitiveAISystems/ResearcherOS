const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('web/research-grid.js', 'utf8');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');

test('columns and rows grow independently and shrink when content shrinks', async () => {
  const { researchGrid } = await import(moduleUrl);
  const grid = researchGrid([
    [{width: 2100, height: 300}, {width: 300, height: 1200}],
    [{width: 300, height: 300}, {width: 1100, height: 300}],
  ]);
  assert.deepEqual(grid.columns, [2300, 1300]);
  assert.deepEqual(grid.heights, [1400, 700]);
  assert.deepEqual(grid.x, [0, 2300, 3600]);
  assert.deepEqual(grid.y, [0, 1400, 2100]);
  const smaller = researchGrid([[{width: 200, height: 200}]]);
  assert.deepEqual(smaller.columns, [1000]);
  assert.deepEqual(smaller.heights, [700]);
});

test('empty grid has finite prefix sums', async () => {
  const { researchGrid } = await import(moduleUrl);
  assert.deepEqual(researchGrid([]), {columns: [], heights: [], x: [0], y: [0]});
});

test('navigation skips hidden cells and preserves the logical column between rows', async () => {
  const { gridNeighbor } = await import(moduleUrl);
  const cells = [
    {projectId:'a', row:0, column:0}, {projectId:'b', row:0, column:1},
    {projectId:'c', row:0, column:2}, {projectId:'d', row:2, column:0},
    {projectId:'e', row:2, column:1}, {projectId:'f', row:3, column:2},
  ];
  assert.equal(gridNeighbor(cells, 'a', 'right', new Set(['b'])), 'c');
  assert.equal(gridNeighbor(cells, 'b', 'down'), 'e');
  assert.equal(gridNeighbor(cells, 'c', 'down'), 'e');
  assert.equal(gridNeighbor(cells, 'a', 'left'), null);
  assert.equal(gridNeighbor(cells, 'a', 'up'), null);
  assert.equal(gridNeighbor(cells, 'b', 'down', new Set(['d', 'e'])), 'f');
});

test('automatic mode follows visible cards with focus hysteresis', async () => {
  const { inferGridMode, fullyVisibleTree } = await import(moduleUrl);
  const row = {width:1000, height:700};
  const cards = [{x:100,y:100,width:300,height:84}];
  assert.equal(inferGridMode({x:0,y:0,width:500,height:400}, cards, [], row), 'researcher');
  assert.equal(inferGridMode({x:200,y:0,width:500,height:400}, cards, [], row, true), 'researcher');
  assert.equal(inferGridMode({x:200,y:0,width:500,height:400}, cards, [], row, false), 'teamlead');
  assert.equal(inferGridMode({x:0,y:0,width:500,height:400}, cards, [{x:0,y:0,width:10,height:10}], row), 'teamlead');
  assert.equal(inferGridMode({x:0,y:0,width:4000,height:3000}, cards, [{x:500,y:0,width:10,height:10}], row), 'chief');
  assert.equal(fullyVisibleTree({x:0,y:0,width:500,height:400}, [{id:'a',cards}, {id:'b',cards:[{x:800,y:0,width:30,height:30}]}]), 'a');
  assert.equal(fullyVisibleTree({x:0,y:0,width:1000,height:400}, [{id:'a',cards}, {id:'b',cards:[{x:800,y:0,width:30,height:30}]}]), null);
});
