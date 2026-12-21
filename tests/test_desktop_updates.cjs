const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createUpdater, selectRelease } = require('../desktop/updates.cjs');

const names = [
  ['darwin', 'arm64', 'ResearcherOS-0.10.0-arm64.dmg'],
  ['darwin', 'x64', 'ResearcherOS-0.10.0-x64.dmg'],
  ['win32', 'x64', 'ResearcherOS.Setup.0.10.0.exe'],
  ['linux', 'x64', 'ResearcherOS-0.10.0.AppImage'],
];
const digest = 'sha256:' + createHash('sha256').update('good').digest('hex');
const release = {
  tag_name: 'v0.10.0', body: 'Notes',
  assets: names.map(([, , name]) => ({ name, size: 4, digest })),
};

test('stable releases, numeric versions and supported architectures', () => {
  for (const [platform, arch, name] of names) {
    assert.equal(selectRelease(release, '0.9.9', platform, arch).name, name);
  }
  assert.equal(selectRelease(release, '0.10.0'), null);
  assert.equal(selectRelease(release, '0.11.0'), null);
  assert.equal(selectRelease(release, '0.10.0-beta.1', 'linux', 'x64').version, '0.10.0');
  assert.ok(selectRelease(release, '0.9.9', 'linux', 'arm64').unavailable);
  assert.ok(selectRelease({ ...release, assets: [] }, '0.9.9', 'win32', 'x64').unavailable);
  assert.throws(() => selectRelease({ ...release, prerelease: true }, '0.9.9'));
});

test('retry, verify before reveal, protect existing files and quit only on request', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ros-update-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const events = [];
  let offline = true, body = 'oops';
  const update = createUpdater({
    app: { getVersion: () => '0.9.9', getPath: () => dir, quit: () => events.push('quit') },
    shell: { showItemInFolder: file => events.push(file) },
    request: async url => {
      if (offline) throw new Error('offline');
      return url.endsWith('/latest') ? Response.json(release) : new Response(body);
    },
  });
  assert.equal((await update('check')).error, 'check');
  offline = false;
  assert.equal((await update('check')).notes, 'Notes');
  assert.equal((await update('download')).error, 'download');
  await update('quit');
  assert.deepEqual(events, []);
  assert.deepEqual(await fs.readdir(dir), []);
  const existing = path.join(dir, selectRelease(release, '0.9.9', process.platform, process.arch).name);
  await fs.writeFile(existing, 'original');
  body = 'good';
  const result = await update('download');
  assert.equal(await fs.readFile(existing, 'utf8'), 'original');
  assert.deepEqual(events, [path.join(dir, result.name)]);
  assert.equal(await fs.readFile(events[0], 'utf8'), 'good');
  await update('show');
  await update('quit');
  assert.deepEqual(events, [events[0], events[0], 'quit']);
});

test('beta-test stays on channel and picks the highest numeric build across pages', async () => {
  const beta = version => ({
    ...release, tag_name: 'v' + version, prerelease: true,
    assets: release.assets.map(asset => ({ ...asset, name: asset.name.replace('0.10.0', version) })),
  });
  const latest = beta('0.10.0-beta-test.10');
  let current = '0.10.0-beta-test.2';
  for (const [platform, arch, name] of names) {
    assert.equal(selectRelease(latest, current, platform, arch).name, name.replace('0.10.0', latest.tag_name.slice(1)));
  }
  const updater = createUpdater({
    app: { getVersion: () => current },
    request: async url => {
      if (url.endsWith('page=1')) return Response.json([
        release, { ...beta('1.0.0-beta-test.1'), draft: true }, beta('2.0.0-rc.1'),
        beta('0.10.0-beta-test.3'),
      ], { headers: { link: '<next>; rel="next"' } });
      assert.ok(url.endsWith('page=2'));
      return Response.json([latest, beta('0.9.9-beta-test.99')]);
    },
  });
  assert.equal((await updater('check')).version, '0.10.0-beta-test.10');
  current = '0.10.0-beta-test.10';
  assert.deepEqual(await updater('check'), { current: true });
});
