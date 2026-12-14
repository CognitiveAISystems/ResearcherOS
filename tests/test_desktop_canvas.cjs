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
const source = fs.readFileSync(path.join(desktop, 'main.cjs'), 'utf8');
const handlers = source.slice(source.indexOf('const canvasPath'), source.indexOf("ipcMain.handle('researchos:choose-directory'"));
new Function('app', 'ipcMain', 'fs', 'path', handlers)(app, ipcMain, fs, path);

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
  await first("canvas.organizer.groups.push({projectId:'demo', nodes:['a','b']}); canvas.commitCanvas('group','demo')");
  const second = await launch();
  assert.deepEqual(await second('canvas.organizer.groups'), [{ projectId: 'demo', nodes: ['a', 'b'] }]);
  await second("canvas.organizer.groups = []; canvas.commitCanvas('ungroup','demo')");
  const third = await launch();
  assert.deepEqual(await third('canvas.organizer.groups'), []);
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
