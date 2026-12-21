// Run: desktop/node_modules/.bin/electron tests/test_desktop_canvas.cjs
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ros-canvas-'));
app.setPath('userData', profile);
const desktop = path.join(__dirname, '../desktop');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ros-home-'));
const name = 'canvas-organizer.v1.json';
const file = path.join(profile, name);
const backup = path.join(home, '.researcheros', name);
const group = { id: 'g', title: 'Группа', projectId: 'demo', nodes: ['a','b'], offset: { x: 8, y: 12 } };
fs.writeFileSync(file, JSON.stringify({ groups: [group], history: [{ label: 'old' }] }));
require('../desktop/canvas.cjs').registerCanvas({ getPath: key => key === 'home' ? home : profile }, ipcMain);
ipcMain.on('researchos:language', event => { event.returnValue = { language: 'ru' }; });

async function launch() {
  const server = http.createServer((req, res) => {
    if (req.url === '/lab-organizer.js') {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(fs.readFileSync(path.join(__dirname, '../web/lab-organizer.js')));
    } else res.end('<html></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(desktop, 'preload.cjs') } });
  await win.loadURL('http://127.0.0.1:' + server.address().port);
  await win.webContents.executeJavaScript("import('/lab-organizer.js').then(m => { window.canvas = m })");
  return code => win.webContents.executeJavaScript(code);
}

app.whenReady().then(async () => {
  const first = await launch();
  assert.deepEqual(await first('canvas.organizer.groups'), [group]);
  assert.deepEqual(JSON.parse(fs.readFileSync(backup)), { groups: [group] });
  await first("canvas.organizer.groups[0].title = 'Новое имя'; canvas.commitCanvas('rename','demo')");
  group.title = 'Новое имя';
  const second = await launch();
  assert.deepEqual(await second('canvas.organizer.groups'), [group]);
  fs.unlinkSync(file);
  const reinstall = await launch();
  assert.deepEqual(await reinstall('canvas.organizer.groups'), [group]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).groups, [group]);
  await reinstall("canvas.organizer.groups = []; canvas.commitCanvas('ungroup','demo')");
  fs.writeFileSync(file, '{');
  const third = await launch();
  assert.deepEqual(await third('canvas.organizer.groups'), []);
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
