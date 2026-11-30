import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const executablePath = process.env.DRIVEX_BROWSER || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined);
const software = process.env.DRIVEX_HARDWARE !== '1';
const browser = await chromium.launch({
  executablePath,
  args: software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
});
const origin = 'http://localhost:4173';
const dist = resolve('dist');
const errors = new Set();
const metrics = {};
const shots = process.argv[2] || 'after';

async function prepare(page) {
  page.on('pageerror', error => errors.add(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.add(msg.text()); });
  page.on('response', response => { if (response.status() >= 400) errors.add(`${response.status()} ${response.url()}`); });
  // Fulfil local production files through Playwright when the sandbox blocks loopback sockets.
  await page.route(`${origin}/**`, async route => {
    const url = new URL(route.request().url());
    const path = resolve(dist, url.pathname === '/' ? 'index.html' : '.' + url.pathname);
    if (path.startsWith(dist + sep) && existsSync(path)) await route.fulfill({ path });
    else await route.fulfill({ status: 404, body: '' });
  });
}

const snap = (page, name) => page.screenshot({ path: `verification/${shots}-${name}.png` });
const getState = (page) => page.evaluate(() => window.driveXDiagnostics);
const waitFor = (page, callback) => page.waitForFunction(callback, undefined, { timeout: 25000 });

try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  await prepare(page);
  await page.goto(`${origin}/?diagnostics`);
  const profile = page.getByRole('complementary', { name: 'About the Creator' });
  await profile.waitFor();
  const links = await profile.getByRole('link').evaluateAll(anchors => anchors.map(a => [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]));
  assert.deepEqual(links, [
    ['mailto:asifsrk4517@gmail.com', null, null],
    ['https://www.instagram.com/asif_xrk/', '_blank', 'noopener noreferrer'],
    ['https://asif4517-git.github.io/', '_blank', 'noopener noreferrer'],
  ]);
  const portfolioPopup = page.waitForEvent('popup');
  await profile.getByRole('link', { name: 'About Me portfolio' }).click();
  const popup = await portfolioPopup;
  await popup.close();
  assert.equal(Math.round((await profile.boundingBox()).width), 238);
  await snap(page, 'menu');

  await page.getByRole('button', { name: 'Garage', exact: true }).click();
  assert.equal(await profile.count(), 0);
  await page.getByRole('button', { name: /Swift Sport/ }).click();
  await page.getByRole('button', { name: 'rear', exact: true }).click();
  await snap(page, 'garage');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Quality preset').selectOption('potato');
  await page.getByLabel('Driver name').fill('DriveX QA');
  await page.getByLabel('Road surface').selectOption('wet');
  await page.reload();
  assert.equal(await page.getByLabel('Quality preset').inputValue(), 'potato');
  assert.equal(await page.getByLabel('Driver name').inputValue(), 'DriveX QA');
  assert.equal(await page.getByLabel('Road surface').inputValue(), 'wet');
  await page.getByLabel('Road surface').selectOption('dry');
  await snap(page, 'settings');

  await page.getByRole('button', { name: 'Drive now', exact: true }).click();
  await waitFor(page, () => window.driveXDiagnostics?.engineOn && window.driveXDiagnostics?.contacts === 4);
  assert.equal(await profile.count(), 0);
  assert.ok(Math.abs((await getState(page)).rpm - 800) < 30);
  await page.keyboard.press('i');
  await waitFor(page, () => window.driveXDiagnostics?.rpm === 0);
  await page.keyboard.press('i');
  await waitFor(page, () => window.driveXDiagnostics?.engineOn && window.driveXDiagnostics?.audio === 'running');
  await page.keyboard.press('2');
  await page.keyboard.down('w');
  await waitFor(page, () => window.driveXDiagnostics?.speed > 18 && window.driveXDiagnostics?.gear > 1);
  await page.keyboard.up('w');
  const moving = await getState(page);
  assert.ok(moving.rpm > 1000);
  assert.ok(moving.wheelRpm > 400);
  await snap(page, 'driving');
  await page.keyboard.down('s');
  await waitFor(page, () => Math.abs(window.driveXDiagnostics?.speed) < 0.3);
  await page.keyboard.up('s');
  await page.keyboard.down('z');
  await waitFor(page, () => window.driveXDiagnostics?.gear === -1 && window.driveXDiagnostics?.speed < -1.5);
  await page.keyboard.up('z');
  await page.keyboard.press('r');
  await waitFor(page, () => window.driveXDiagnostics?.gear === 1 && Math.abs(window.driveXDiagnostics?.speed) < 0.25);
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowDown');
  await waitFor(page, () => window.driveXDiagnostics?.gear === 0);
  await page.keyboard.down('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.down('w');
  await waitFor(page, () => window.driveXDiagnostics?.rpm > 3100 && window.driveXDiagnostics?.gear === 1);
  assert.ok(Math.abs((await getState(page)).speed) < 0.2);
  await page.keyboard.up('Space');
  await waitFor(page, () => window.driveXDiagnostics?.speed > 3);
  await page.keyboard.up('w');
  await page.keyboard.press('c');
  await page.keyboard.press('c');
  await page.getByRole('button', { name: 'CAM: BONNET' }).waitFor();
  await snap(page, 'bonnet');
  await page.keyboard.press('c');
  await page.getByRole('button', { name: 'CAM: BUMPER' }).waitFor();
  await snap(page, 'bumper');
  await page.keyboard.press('c');
  await page.getByRole('button', { name: 'CAM: COCKPIT' }).waitFor();
  await snap(page, 'cockpit');
  await page.keyboard.press('h');
  await page.keyboard.press('l');
  await page.keyboard.press('Escape');
  await waitFor(page, () => window.driveXDiagnostics?.paused);
  await snap(page, 'pause');
  await page.locator('#pause-back').click();
  await profile.waitFor();

  await page.getByRole('button', { name: 'Open roads', exact: false }).click();
  await waitFor(page, () => window.driveXDiagnostics?.engineOn && window.driveXDiagnostics.position.z < -240);
  await snap(page, 'free-roam');
  metrics.tested = await page.evaluate(() => {
    const context = document.querySelector('.game-canvas').getContext('webgl2');
    const info = context.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER),
      width: innerWidth,
      height: innerHeight,
      devicePixelRatio,
    };
  });
  metrics.chromium = browser.version();
  const samples = await page.evaluate(() => new Promise(resolve => {
    const frames = [];
    let previous;
    function sample(now) {
      if (previous) frames.push(now - previous);
      previous = now;
      if (frames.length < 50) requestAnimationFrame(sample);
      else resolve(frames);
    }
    requestAnimationFrame(sample);
  }));
  const total = samples.reduce((sum, value) => sum + value, 0);
  metrics.potato = {
    fps: Math.round(samples.length / total * 100000) / 100,
    medianMs: [...samples].sort((a,b) => a - b)[25],
    p95Ms: [...samples].sort((a,b) => a - b)[47],
    ...Object.fromEntries(Object.entries(await getState(page)).filter(([key]) => ['drawCalls', 'triangles', 'geometries', 'textures', 'pixelRatio'].includes(key))),
  };
  await page.keyboard.press('Escape');
  await page.locator('#pause-back').click();
  await profile.waitFor();
  await page.setViewportSize({ width: 390, height: 840 });
  await profile.scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await snap(page, 'mobile-menu');
  console.log(JSON.stringify({ metrics, errors: [...errors] }, null, 2));
  writeFileSync('verification/browser-results.json', JSON.stringify({ metrics, errors: [...errors] }, null, 2));
  assert.deepEqual([...errors], []);
} finally {
  await browser.close();
}
