const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('web/lab-canvas.js', 'utf8');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');

test('elastic project bounds and asymptotic resistance use viewport dimensions', async () => {
  const { projectPanThresholds, elasticProjectY } = await import(moduleUrl);
  const bounds = projectPanThresholds(0, 1000, 1000, true, true);
  assert.deepEqual(bounds, {min:300, max:700, limit:50, pull:200});
  assert.equal(elasticProjectY(400, bounds), 400);
  assert.ok(elasticProjectY(200, bounds) < 300);
  assert.ok(elasticProjectY(-100000, bounds) >= 250);
  assert.ok(elasticProjectY(100000, bounds) <= 750);
  assert.deepEqual(projectPanThresholds(0, 100, 1000, true, true),
    {min:50, max:50, limit:50, pull:200});
  assert.deepEqual(projectPanThresholds(0, 1000, 1000, false, false),
    {min:0, max:1000, limit:50, pull:200});
});

test('navigation follows the reference cubic-bezier curve', async () => {
  const { navigationEase } = await import(moduleUrl);
  assert.equal(navigationEase(0), 0);
  assert.equal(navigationEase(1), 1);
  assert.ok(Math.abs(navigationEase(.5) - .92217) < .0001);
  assert.ok(navigationEase(.25) < navigationEase(.75));
});
