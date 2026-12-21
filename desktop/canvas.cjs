const fs = require('node:fs');
const path = require('node:path');

function read(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(data?.groups)) return null;
    return { data, time: fs.statSync(file).mtimeMs };
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Cannot load canvas', file, error.code || error.name);
    return null;
  }
}

function write(file, data) {
  const temp = file + '.' + process.pid + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(temp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(temp, file);
    return true;
  } catch (error) {
    console.error('Cannot save canvas', file, error.code || error.name);
    return false;
  }
}

exports.registerCanvas = (app, ipcMain) => {
  const name = 'canvas-organizer.v1.json';
  const profile = path.join(app.getPath('userData'), name);
  const backup = path.join(app.getPath('home'), '.researcheros', name);
  // Keep the action history in the Electron profile only.
  const layout = ({ groups, offsets }) => ({ groups, offsets });

  ipcMain.on('researchos:load-canvas', event => {
    const local = read(profile);
    const saved = read(backup);
    if (!local && !saved) {
      event.returnValue = null;
      return;
    }
    const data = local?.data || {};
    if (local && saved && JSON.stringify(layout(data)) === JSON.stringify(layout(saved.data))) {
      event.returnValue = JSON.stringify(data);
      return;
    }
    if (saved && (!local || saved.time > local.time)) {
      Object.assign(data, layout(saved.data));
      write(profile, data);
    } else if (!saved || local.time > saved.time) {
      write(backup, layout(data));
    }
    event.returnValue = JSON.stringify(data);
  });

  ipcMain.on('researchos:save-canvas', (event, raw) => {
    let success = false;
    try {
      const data = JSON.parse(raw);
      if (!Array.isArray(data?.groups)) throw new TypeError();
      const local = write(profile, data);
      const saved = write(backup, layout(data));
      success = local || saved;
    } catch (error) {
      console.error('Invalid canvas', error.name);
    }
    event.returnValue = success;
  });
};
