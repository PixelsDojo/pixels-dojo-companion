// Takes the zoom screenshots: node extension-tests/shoot.js <outDir>
// Serves the repo root on a local port, opens the fake map at 3 zooms (plus
// the minimum-size case) with the bubble open, saves a PNG per zoom, and
// measures Pixin and the bubble so the numbers can be checked, not only seen.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(__dirname, 'shots'));
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://localhost:${port}/extension-tests/zoom-test.html?zoom=1`);
  await page.click('#px-companion-toggle');              // first click shows Pixin + bubble
  await page.waitForSelector('#px-float-sprite.px-float-visible');
  await page.waitForTimeout(1500);
  const rows = [];
  for (const z of [0.6, 1, 1.6, 0.25]) {
    await page.evaluate(z => window.setZoom(z), z);
    await page.waitForTimeout(900);                       // let the smoothing settle
    const m = await page.evaluate(() => {
      const s = document.getElementById('px-float-sprite').getBoundingClientRect();
      const p = document.getElementById('px-companion-panel').getBoundingClientRect();
      const font = getComputedStyle(document.querySelector('#px-companion-panel')).fontSize;
      return { spriteW: s.width, spriteH: s.height, spriteCx: s.left + s.width / 2, spriteTop: s.top,
               panelW: p.width, panelBottom: p.bottom, font, cx: innerWidth / 2 };
    });
    rows.push({ zoom: z, pixinHeight: +m.spriteH.toFixed(1), distanceRight: +(m.spriteCx - m.cx).toFixed(1),
                bubbleWidth: +m.panelW.toFixed(1), gapBubbleToHead: +(m.spriteTop - m.panelBottom).toFixed(1), font: m.font });
    await page.screenshot({ path: path.join(out, `zoom-${String(z).replace('.', '_')}.png`) });
  }
  // Smoothness: sample Pixin's height every frame while the zoom jumps 0.6 -> 1.6.
  await page.evaluate(() => window.setZoom(0.6)); await page.waitForTimeout(900);
  const samples = await page.evaluate(() => new Promise(res => {
    const el = document.getElementById('px-float-sprite'), h = [];
    window.setZoom(1.6);
    (function f() { h.push(el.getBoundingClientRect().height); h.length < 30 ? requestAnimationFrame(f) : res(h); })();
  }));
  const steps = samples.slice(1).map((v, i) => Math.abs(v - samples[i]));
  console.log(JSON.stringify({ rows, maxStepPx: +Math.max(...steps).toFixed(1), first: samples[0], last: samples[samples.length - 1], errors }, null, 1));
  await browser.close(); server.close();
})();
