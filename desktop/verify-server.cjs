// Verify the packaged server without reading or changing the user's workspace.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

function get(url, token) {
  return new Promise((resolve, reject) => {
    const headers = token ? { Cookie: `researcheros_local_session=${token}` } : {};
    const request = http.get(url, { headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      response.on('error', reject);
    });
    request.setTimeout(5000, () => request.destroy(new Error(`Timed out: ${url}`)));
    request.on('error', reject);
  });
}

async function verify(executable) {
  const internal = path.join(path.dirname(path.resolve(executable)), '_internal');
  const style = path.join(internal, 'koi', 'paper', 'templates', 'neurips_2025.sty');
  if (!fs.statSync(style, { throwIfNoEntry: false })?.size) throw new Error(`Bundled NeurIPS style missing: ${style}`);
  const vadAsset = path.join(internal, 'faster_whisper', 'assets', 'silero_vad_v6.onnx');
  if (!fs.existsSync(vadAsset)) throw new Error(`Bundled speech asset missing: ${vadAsset}`);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'researchos-check-'));
  const child = spawn(path.resolve(executable), [], {
    cwd: data,
    env: { ...process.env, KOI_DATA_DIR: data },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let diagnostics = '';
  child.stderr.on('data', chunk => { diagnostics += chunk; });
  const exited = new Promise(resolve => child.once('close', resolve));
  let timer;
  try {
    const ready = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Server startup timed out')), 30000);
      child.once('error', reject);
      child.once('exit', code => reject(new Error(`Server exited: ${code}\n${diagnostics}`)));
      let buffer = '';
      child.stdout.on('data', chunk => {
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          try {
            const message = JSON.parse(line);
            if (typeof message.url === 'string' && message.url.startsWith('http://127.0.0.1:')) resolve(message);
          } catch { /* skip diagnostics */ }
        }
      });
    });
    clearTimeout(timer);
    const { url, session_token: token } = ready;
    for (const resource of ['', 'api/health', 'desktop-onboarding.js']) {
      const response = await get(new URL(resource, url));
      if (response.status !== 200) throw new Error(`Packaged resource ${resource}: HTTP ${response.status}\n${diagnostics}`);
      if (resource === 'api/health' && JSON.parse(response.body).status !== 'ok') throw new Error('API is unhealthy');
    }
    const denied = await get(new URL('api/voice/transcribe', url));
    if (denied.status !== 403) throw new Error(`Packaged server accepted unauthenticated API request: ${denied.status}`);
    const voiceRoute = await get(new URL('api/voice/transcribe', url), token);
    if (voiceRoute.status !== 405) throw new Error(`Packaged voice route: HTTP ${voiceRoute.status}`);
    console.log('Packaged server: UI, API, onboarding and voice OK');
  } finally {
    clearTimeout(timer);
    child.kill('SIGTERM');
    const killTimer = setTimeout(() => child.kill('SIGKILL'), 10000);
    await exited;
    clearTimeout(killTimer);
    fs.rmSync(data, { recursive: true, force: true });
  }
}
verify(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
