const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('web/tree-overview.js', 'utf8');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
test('overview preserves the camera viewport rather than selecting a tree', async () => {
  const {overviewGeometry} = await import(moduleUrl);
  const geometry = overviewGeometry({x:0,y:0,width:1000,height:500}, {x:-200,y:-100,scale:2,viewportSize:()=>({width:800,height:400})});
  assert.equal(geometry.scale, .228);
  assert.ok(Math.abs(geometry.viewport.width - 91.2) < .001);
  assert.ok(Math.abs(geometry.viewport.height - 45.6) < .001);
  assert.ok(Math.abs(geometry.viewport.x - (geometry.x + 22.8)) < .001);
  assert.ok(Math.abs(geometry.viewport.y - (geometry.y + 11.4)) < .001);
});
test('overview remains finite for an empty canvas', async () => {
  const {overviewGeometry} = await import(moduleUrl);
  const g=overviewGeometry({width:0,height:0}, {x:0,y:0,scale:1,viewportSize:()=>({width:500,height:300})});
  assert.ok(Number.isFinite(g.scale));
  assert.ok(Number.isFinite(g.viewport.width));
});
