const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const repo = 'CognitiveAISystems/ResearcherOS';

const betaVersion = /^\d+\.\d+\.\d+-beta-test\.[1-9]\d*$/;
const compare = (a, b) => a.localeCompare(b, 'en', { numeric: true });

function selectRelease(release, current, platform, arch) {
  const beta = betaVersion.test(current);
  const version = release.tag_name.slice(1);
  const valid = beta ? release.prerelease && betaVersion.test(version)
    : !release.prerelease && /^\d+\.\d+\.\d+$/.test(version);
  if (!release.tag_name.startsWith('v') || release.draft || !valid) {
    if (beta) return null;
    throw new Error('Invalid stable release');
  }
  const installed = beta ? current : current.split('-')[0];
  const order = compare(version, installed);
  if (order < 0 || (order === 0 && current === installed)) return null;

  let name;
  if (platform === 'darwin' && ['arm64', 'x64'].includes(arch)) name = `ResearcherOS-${version}-${arch}.dmg`;
  if (platform === 'win32' && arch === 'x64') name = `ResearcherOS.Setup.${version}.exe`;
  if (platform === 'linux' && arch === 'x64') name = `ResearcherOS-${version}.AppImage`;
  const asset = release.assets.find(item => item.name === name);
  if (!name || !asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) return { version, unavailable: true };
  return { version, notes: release.body || '', name, digest: asset.digest, size: asset.size };
}

async function download(update, directory, request) {
  const { version, name, digest, size } = update;
  const response = await request(`https://github.com/${repo}/releases/download/v${version}/${name}`,
    { signal: AbortSignal.timeout(15 * 60_000) });
  if (!response.ok) throw new Error('Download failed');
  const temp = await fs.mkdtemp(path.join(directory, '.researcheros-'));
  const partial = path.join(temp, 'download.part');
  try {
    const hash = createHash('sha256');
    let bytes = 0;
    await pipeline(response.body, async function* (source) {
      for await (const chunk of source) {
        bytes += chunk.length;
        if (bytes > size) throw new Error('Unexpected size');
        hash.update(chunk);
        yield chunk;
      }
    }, require('node:fs').createWriteStream(partial, { mode: 0o600 }));
    if (bytes !== size || 'sha256:' + hash.digest('hex') !== digest) throw new Error('Integrity check failed');
    const { name: stem, ext } = path.parse(name);
    for (let i = 0; ; i++) {
      const file = path.join(directory, i ? `${stem} (${i})${ext}` : name);
      try {
        await fs.copyFile(partial, file, fs.constants.COPYFILE_EXCL);
        return file;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

function createUpdater({ app, shell, request }) {
  let update, file, busy = false;
  return async action => {
    if (busy) return { error: 'busy' };
    busy = true;
    try {
      if (action === 'check') {
        update = file = null;
        const current = app.getVersion();
        const beta = betaVersion.test(current);
        const arch = app.runningUnderARM64Translation && process.platform === 'darwin' ? 'arm64' : process.arch;
        const signal = AbortSignal.timeout(15000);
        let latest;
        for (let page = 1; ; page++) {
          const endpoint = beta ? `?per_page=100&page=${page}` : '/latest';
          const response = await request(`https://api.github.com/repos/${repo}/releases${endpoint}`,
            { signal, headers: { 'User-Agent': 'ResearcherOS' } });
          if (!response.ok) throw new Error('Release check failed');
          const data = await response.json();
          for (const release of beta ? data : [data]) {
            const candidate = selectRelease(release, current, process.platform, arch);
            if (candidate && (!latest || compare(candidate.version, latest.version) > 0)) latest = candidate;
          }
          if (!beta || !response.headers.get('link')?.includes('rel="next"')) break;
        }
        update = latest;
        if (!update) return { current: true };
        if (update.unavailable) return { error: 'unavailable' };
        return { version: update.version, notes: update.notes };
      }
      if (action === 'download' && update?.name && !file) {
        file = await download(update, app.getPath('downloads'), request);
      }
      if (file && (action === 'download' || action === 'show')) {
        await fs.access(file);
        shell.showItemInFolder(file);
        return { name: path.basename(file), version: update.version, platform: process.platform };
      }
      if (file && action === 'quit') app.quit();
    } catch {
      file = null;
      return { error: action };
    } finally {
      busy = false;
    }
  };
}

module.exports = { createUpdater, selectRelease, download };
