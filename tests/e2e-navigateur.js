/* Test de bout en bout de creer.html (Playwright). Prérequis : node gen-bench-images.js, puis un serveur statique à la racine du site
   (python3 -m http.server 8765). Usage : node e2e-navigateur.js */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const D = path.join(__dirname, 'data') + '/';
const OUT = path.join(__dirname, 'captures') + '/';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:8765/';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.|Failed to load resource/.test(m.text())) errs.push('CONSOLE ' + m.text()); });

  async function settle() {
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector('#busy').classList.contains('on'), null, { timeout: 60000 });
    await page.waitForTimeout(900);
  }
  async function snap(name) { await page.screenshot({ path: OUT + name + '.png' }); }
  async function info() {
    return page.evaluate(() => ({
      road: document.querySelector('#stRoad').textContent, houses: document.querySelector('#stHouses').textContent,
      trees: document.querySelector('#stTrees').textContent,
      alert: document.querySelector('#alert').hidden ? '' : document.querySelector('#alert').textContent.slice(0, 110),
      note: document.querySelector('#toolsNote').textContent.slice(0, 100),
      status: document.querySelector('#status').textContent.slice(0, 60)
    }));
  }

  await page.goto(BASE + 'creer.html');
  await settle();
  console.log('sample', JSON.stringify(await info()));
  await snap('01_sample');

  const results = {};
  for (const f of ['g03_panel_png.png', 'd01_dark.png', 'a01_apple.png', 'o01_osm.png', 'g08_mobile.png', 'g13_browser.jpg', 'g16_wide_panel_retina.jpg', 'x01_satellite.jpg', 'g15_zoom15.jpg', 'r02_retro_panel.jpg']) {
    await page.setInputFiles('#file', D + f);
    await settle();
    results[f] = await info();
    console.log(f, JSON.stringify(results[f]));
    await snap('up_' + f.replace(/\W/g, '_'));
  }

  // ----- recadrage manuel sur la capture avec barre de navigateur
  await page.setInputFiles('#file', D + 'g13_browser.jpg');
  await settle();
  await page.click('#cropBtn');
  await page.waitForSelector('#cropDlg[open]');
  await page.waitForTimeout(300);
  await snap('cr_1_open');
  const box = await page.evaluate(() => { const r = document.querySelector('#cropRect').getBoundingClientRect(), c = document.querySelector('#cropC').getBoundingClientRect(); return { r: [r.x, r.y, r.width, r.height], c: [c.x, c.y, c.width, c.height] }; });
  console.log('crop box', JSON.stringify(box));
  // déplace le cadre vers le bas, puis le réduit par le coin bas-droit
  const rx = box.r[0] + box.r[2] / 2, ry = box.r[1] + box.r[3] / 2;
  await page.mouse.move(rx, ry); await page.mouse.down(); await page.mouse.move(rx + 10, ry + 60, { steps: 5 }); await page.mouse.up();
  const hb = await page.evaluate(() => { const b = document.querySelector('#cropRect .br').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await page.mouse.move(hb[0], hb[1]); await page.mouse.down(); await page.mouse.move(hb[0] - 80, hb[1] - 53, { steps: 5 }); await page.mouse.up();
  await snap('cr_2_dragged');
  const after = await page.evaluate(() => { const r = document.querySelector('#cropRect').getBoundingClientRect(); return { w: r.width, h: r.height, ratio: r.width / r.height }; });
  console.log('crop after drag', JSON.stringify(after));
  await page.click('#cropAuto'); await page.waitForTimeout(200);
  console.log('auto note:', await page.textContent('#cropNote'));
  await page.click('#cropRot'); await page.waitForTimeout(200); await snap('cr_3_rot');
  await page.click('#cropRot'); await page.click('#cropRot'); await page.click('#cropRot');
  await page.click('#cropFull');
  await page.click('#cropOk'); await settle();
  console.log('after crop', JSON.stringify(await info()));
  await snap('cr_4_done');

  // ----- pinceau
  await page.setInputFiles('#file', D + 'g05_dense_jpg80.jpg'); await settle();
  const before = await info();
  await page.click('#brushBtn');
  await page.waitForTimeout(300);
  await snap('br_1_open');
  const cb = await page.evaluate(() => { const r = document.querySelector('#compare').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  // une grosse route imaginaire diagonale
  await page.click('#brushPick .pk[data-c="1"]');
  await page.fill('#brushSize', '22'); await page.dispatchEvent('#brushSize', 'input');
  await page.mouse.move(cb[0] + cb[2] * 0.1, cb[1] + cb[3] * 0.12);
  await page.mouse.down();
  await page.mouse.move(cb[0] + cb[2] * 0.9, cb[1] + cb[3] * 0.85, { steps: 25 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  await snap('br_2_stroke');
  await settle();
  const painted = await info();
  console.log('brush before', JSON.stringify(before.road), 'after', JSON.stringify(painted.road));
  console.log('undo enabled:', await page.evaluate(() => !document.querySelector('#brushUndo').disabled));
  await snap('br_3_regen');
  await page.click('#brushUndo'); await settle();
  console.log('after undo road', (await info()).road);
  await page.click('#brushDone'); await page.waitForTimeout(1600);
  await snap('br_4_done');

  // ----- pipette toujours là
  await page.click('#fix summary');
  await page.click('#pick .pk[data-k="road"]');
  await page.mouse.click(cb[0] + cb[2] * 0.5, cb[1] + cb[3] * 0.5);
  await settle();
  console.log('pipette ok', JSON.stringify(await info()));
  await snap('pip_1');

  // ----- les autres pages lisent bien le tapis
  for (const p of ['index.html', 'visualiser.html', 'paiement.html']) {
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(p + ' PAGEERROR ' + e.message));
    pg.on('console', m => { if (m.type() === 'error' && !/fonts\.|Failed to load resource|WebGL|GPU|swiftshader/i.test(m.text())) errs.push(p + ' CONSOLE ' + m.text()); });
    await pg.goto(BASE + p); await pg.waitForTimeout(3500);
    await pg.screenshot({ path: OUT + 'page_' + p.replace('.html', '') + '.png' });
    await pg.close();
  }

  // ----- mobile
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await mob.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const mp = await mob.newPage();
  mp.on('pageerror', e => errs.push('MOBILE PAGEERROR ' + e.message));
  await mp.goto(BASE + 'creer.html'); await mp.waitForTimeout(4000);
  await mp.setInputFiles('#file', D + 'g03_panel_png.png'); await mp.waitForTimeout(5000);
  await mp.click('#brushBtn'); await mp.waitForTimeout(400);
  await mp.screenshot({ path: OUT + 'mob_1_brush.png', fullPage: false });
  await mp.click('#cropBtn'); await mp.waitForTimeout(600);
  await mp.screenshot({ path: OUT + 'mob_2_crop.png' });

  console.log('ERRORS:', errs.length ? '\n' + errs.join('\n') : 'none');
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
