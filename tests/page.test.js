// The real page and server in Chromium, with every outside service faked.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');

const ATTACK = '<img src=x onerror="window.PWNED=1">';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let server, origin, browser, context, page, errors, radarTiles;

before(async () => {
  server = spawn(process.env.PYTHON || 'python3', [path.join(__dirname, 'fake_server.py')], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise((resolve, reject) => {
    let out = '';
    server.stdout.on('data', d => { const m = /^(\d+)$/m.exec(out += d); if (m) resolve(m[1]); });
    server.on('exit', () => reject(new Error('server did not start')));
  });
  origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.kill(); });

async function open({ storage = {}, bypassCSP = false } = {}) {
  context = await browser.newContext({ bypassCSP });
  await context.addInitScript(s => {
    if (!sessionStorage.seeded) { sessionStorage.seeded = 1; Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); }
  }, storage);
  await context.route(url => url.origin !== origin, route => {
    const url = route.request().url();
    const json = body => route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
    if (url.includes('alerts.json')) return json([{ issue_time: '2026-01-01 00:00', message: ATTACK }]);
    if (url.includes('hamdb')) return json({ hamdb: { callsign: { call: 'W1AW', fname: ATTACK, name: 'Club', lat: '41.7', lon: '-72.7', grid: 'FN31' }, messages: { status: 'OK' } } });
    if (url.includes('weather-maps')) return json({ host: 'https://tilecache.rainviewer.com', radar: { past: [{ time: 1, path: '/v2/radar/1' }] } });
    if (url.includes('tilecache')) radarTiles.push(url);
    if (route.request().resourceType() === 'image') return route.fulfill({ contentType: 'image/png', body: PIXEL });
    return route.abort();
  });
  page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.goto(origin);
  await page.waitForFunction(() => _dxCanvas.length > 0 && document.querySelector('.alert-row'));
}
beforeEach(() => { errors = []; radarTiles = []; });
afterEach(async () => { await context?.close(); });

for (const bypassCSP of [false, true]) {
  test(`outside text never runs as code (${bypassCSP ? 'escaping alone' : 'with CSP'})`, async () => {
    await open({ bypassCSP });
    await page.evaluate(() => {
      const layer = _dxCanvas.find(e => e.spot.dx.includes('<')).group.getLayers()[0];
      layer.fire('click', { originalEvent: new MouseEvent('click') });
    });
    assert.match(await page.textContent('.dx-label-call'), /^<img/);
    await page.hover('.alert-row');
    await page.fill('#cs-lookup-in', 'W1AW');
    await page.click('#cs-lookup-btn');
    await page.waitForSelector('#cs-status.found');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.PWNED), undefined);
    assert.deepEqual(errors, []);
  });
}

test('every view opens without errors', async () => {
  await open();
  for (const view of ['aurora', 'solar', 'weather', 'grid']) {
    await page.click(`.msel-btn[data-map=${view}]`);
    await page.waitForTimeout(150);
  }
  assert.match(await page.textContent('#app-version'), /^v\d/);
  assert.deepEqual(errors, []);
});

test('greyline redraws when the sun position updates', async () => {
  await open();
  await page.evaluate(() => { const c = document.getElementById('chk-greyline'); if (!c.checked) c.click(); });
  assert.ok(await page.evaluate(() => {
    const c = _gridGreyCanvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    updateGreyline();
    return ctx.getImageData(0, 0, c.width, c.height).data.some(v => v);
  }));
});

test('an invalid home grid neither breaks startup nor gets saved', async () => {
  await open({ storage: { hfw_grid: 'ABCD' } });
  assert.deepEqual(errors, []);
  assert.ok(await page.evaluate(() => _greySun !== null));
  const save = async grid => {
    await page.click('#settings-btn');
    await page.fill('#s-grid', grid);
    await page.click('#sp-close-btn');
    return page.evaluate(() => localStorage.getItem('hfw_grid'));
  };
  assert.equal(await save('dn17ab'), 'DN17AB');
  assert.equal(await save('ZZ99'), 'DN17AB');
  assert.match(await page.textContent('#hfw-toast'), /ZZ99/);
  assert.equal(await save(''), '');
});

test('log contacts with odd grids still load', async () => {
  await open();
  const locs = await page.evaluate(() => [
    { CALL: 'G4ABC', GRIDSQUARE: 'ABCD' }, { CALL: 'W1AW', GRIDSQUARE: 'FN31pr21' }, { CALL: 'W1AW', GRIDSQUARE: 'FN31' },
  ].map(logQsoLatLon));
  assert.deepEqual(locs[0], [52, -1]);
  assert.ok(Math.abs(locs[1][0] - 41.73) < 0.05);
  assert.deepEqual(locs[2], [41.5, -73]);
});

test('QRZ sync uses a key that was just typed', async () => {
  await open({ storage: { hfw_grid: 'DN17' } });
  await page.click('#settings-btn');
  await page.fill('#s-qrzkey', 'ABCD-1234');
  await page.click('#sp-qrz-sync-btn');
  await page.waitForFunction(() => /1 QSOs loaded/.test(document.getElementById('sp-qrz-status').textContent));
});

test('at most 50 spots show, newest first, and filters apply at once', async () => {
  await open();
  const state = () => page.evaluate(() => {
    const on = _dxCanvas.filter(e => window._map.hasLayer(e.group));
    return { on: on.length, stored: _dxCanvas.length, first: _dxCanvas[1].spot.dx };
  });
  assert.deepEqual(await state(), { on: 50, stored: 101, first: 'G4X99' });
  await page.selectOption('#dx-mode-filter', 'ssb');
  assert.equal((await state()).on, 0);
  await page.selectOption('#dx-mode-filter', 'cw');
  assert.equal((await state()).on, 50);
  await page.click('.dx-band-btn[data-band="20"]');
  assert.equal((await state()).on, 0);
  await page.evaluate(() => dxMergeSpots(Array.from({ length: 300 }, (_, i) => ({ de: 'W1AW', dx: 'F' + i, freq: '7010' }))));
  assert.deepEqual(await state(), { on: 50, stored: 200, first: 'F1' });
});

test('radar never asks for tiles past zoom 7', async () => {
  await open();
  await page.click('.msel-btn[data-map=weather]');
  await page.waitForFunction(() => _wxLayer);
  await page.evaluate(() => _wxMap.setView([48, -116], 11, { animate: false }));
  await page.waitForTimeout(500);
  const zooms = radarTiles.map(u => +u.split('/256/')[1].split('/')[0]);
  assert.equal(Math.max(...zooms), 7);
  assert.ok(await page.evaluate(() => _wxMap.hasLayer(_wxLayer) && _wxLayer.getContainer().querySelector('img')));
});

test('analytics open only with the owner key', async () => {
  await open();
  await page.click('#settings-btn');
  assert.ok(await page.isHidden('#an-body'));
  await page.fill('#s-adminkey', 'wrong é');
  await page.click('#an-load-btn');
  await page.waitForFunction(() => document.getElementById('an-status').textContent === 'Wrong key');
  assert.ok(await page.isHidden('#an-body'));
  await page.fill('#s-adminkey', 'test-admin-key');
  await page.click('#an-load-btn');
  await page.waitForSelector('#an-body', { state: 'visible' });
  assert.match(await page.textContent('#an-proxies'), /DX Cluster100%/);
});

test('an open dashboard reloads after an update and keeps its view', async () => {
  await open({ storage: { hfw_log: JSON.stringify([{ CALL: 'W1AW', GRIDSQUARE: 'FN31' }]), hfw_grid: 'DN17', hfw_owmkey: 'abc' } });
  await page.waitForFunction(() => _siteVersion);
  await page.click('label:has(#chk-greyline)');
  await page.selectOption('#dx-mode-filter', 'cw');
  await page.click('#log-live-btn');
  await page.click('.msel-btn[data-map=weather]');
  await page.waitForFunction(() => _wxLayer);
  await page.click('.wx-mode-btn[data-mode=clouds]');
  await page.evaluate(() => { window.OLD = true; });
  const stillOld = () => page.evaluate(() => { reloadIfUpdated(); return window.OLD === true; });

  assert.ok(await stillOld(), 'no update yet');
  await page.evaluate(() => noteSiteVersion('new'));
  assert.ok(await stillOld(), 'someone is using it');
  await page.click('#settings-btn');
  await page.evaluate(() => { _lastInput = 0; });
  assert.ok(await stillOld(), 'settings are open');
  await page.click('#sp-close-btn');

  await Promise.all([page.waitForEvent('load'), page.evaluate(() => { _lastInput = 0; setTimeout(reloadIfUpdated); })]);
  await page.waitForFunction(() => _wxLayer);
  assert.deepEqual(await page.evaluate(() => ({
    old: window.OLD, view: _activeMap, wx: _wxMode, wxBtn: document.querySelector('.wx-mode-btn.active').dataset.mode,
    grey: _gridGreyOn, dx: _dxActive, dxMode: document.getElementById('dx-mode-filter').value, log: _logActive,
  })), { old: undefined, view: 'weather', wx: 'clouds', wxBtn: 'clouds', grey: true, dx: true, dxMode: 'cw', log: true });

  // The same version never triggers a second reload
  await page.evaluate(() => { window.OLD = true; noteSiteVersion('first'); noteSiteVersion('new'); _lastInput = 0; });
  assert.ok(await stillOld());
  assert.deepEqual(errors, []);
});
