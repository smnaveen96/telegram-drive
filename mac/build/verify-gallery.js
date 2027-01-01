// The real gallery engine with files from a folder standing in for Telegram: small pictures, full photos, HEIC, video with jumps.
// Run: npx electron build/verify-gallery.js <folder with a.jpg b.heic c.mp4> [screenshot folder]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { app, BrowserWindow, protocol } = require('electron');
const { Galeria, podeAbrir } = require('../src/galeria');
const arg = process.argv.slice(process.argv.findIndex((a) => a.endsWith('verify-gallery.js')) + 1);
protocol.registerSchemesAsPrivileged([{ scheme: 'drive', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);
app.whenReady().then(async () => {
  const dir = arg[0], nos = new Map([['/', { path: '/', type: 'dir' }], ['/Pasta #1 ü', { path: '/Pasta #1 ü', type: 'dir' }]]);
  fs.readdirSync(dir).forEach((f, i) => { const size = fs.statSync(path.join(dir, f)).size, meio = Math.floor(size / 2); nos.set('/Pasta #1 ü/' + f, { path: '/Pasta #1 ü/' + f, type: 'file', size, mtime: Date.now() - i * 40 * 864e5, parts: [{ msgId: i * 2 + 1, f, de: 0, size: meio }, { msgId: i * 2 + 2, f, de: meio, size: size - meio }] }); });
  const index = { get: (p) => nos.get(p), list: (p) => [...nos.values()].filter((n) => n.path !== p && path.dirname(n.path) === p) };
  let lidos = 0;
  const tg = { miniatura: async () => null, async *readRange(part, a, b) { const h = await fs.promises.open(path.join(dir, part.f)); try { for (let o = a; o <= b; o += 262144) { const n = Math.min(262144, b - o + 1), k = Buffer.alloc(n); await h.read(k, 0, n, part.de + o); lidos += n; yield k; } } finally { await h.close(); } } };
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 't2d-')), g = new Galeria({ index: () => index, tg: () => tg, dir: () => path.join(cache, 'minis'), tmp: path.join(cache, 'tmp') });
  protocol.handle('drive', (r) => g.atender(r));
  let mal = 0; const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) mal++; };
  const w = new BrowserWindow({ show: false, width: 1000, height: 1300, backgroundColor: '#e8ebf2', webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), contextIsolation: true, backgroundThrottling: false } });
  const erros = []; w.webContents.on('console-message', (e) => { if (e.level === 'error') erros.push(e.message); });
  const js = (c) => w.webContents.executeJavaScript(c, true), z = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (n) => { if (arg[1]) { w.webContents.invalidate(); await z(150); fs.writeFileSync(path.join(arg[1], n + '.png'), (await w.webContents.capturePage()).toPNG()); } };
  try {
    const a = nos.get([...nos.keys()].find((k) => k.endsWith('.mp4'))), u = `drive://arquivo/${encodeURIComponent(a.path)}`, certo = fs.readFileSync(path.join(dir, path.basename(a.path))), meio = a.parts[0].size;
    const r = await g.atender(new Request(u, { headers: { range: `bytes=${meio - 10}-${meio + 9}` } }));
    ok('range across two parts', r.status === 206 && Buffer.from(await r.arrayBuffer()).equals(certo.subarray(meio - 10, meio + 10)) && r.headers.get('content-range') === `bytes ${meio - 10}-${meio + 9}/${a.size}`);
    ok('last bytes', Buffer.from(await (await g.atender(new Request(u, { headers: { range: 'bytes=-5' } }))).arrayBuffer()).equals(certo.subarray(-5)));
    ok('whole file', Buffer.from(await (await g.atender(new Request(u))).arrayBuffer()).equals(certo));
    for (const p of ['/nope.jpg', '/../../etc/passwd', '/Pasta #1 ü']) ok('refused: ' + p, (await g.atender(new Request(`drive://arquivo/${encodeURIComponent(p)}`))).status === 404);
    ok('programs never open with a click', !podeAbrir('/a/x.app') && !podeAbrir('/a/x.command') && !podeAbrir('/a/x.html') && podeAbrir('/a/x.PDF'));
    const lista = g.listar('/Pasta #1 ü');
    await w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    await js(`localStorage.clear(); import('./app.js').then((M) => { api.__setResposta('listarPasta', { ok: true, data: ${JSON.stringify(lista)} }); M.render({ status: 'montado', hasApi: true, user: { name: 'A' }, mounted: { letter: '/x' }, stats: { files: 1, bytes: 1, dirs: 1 }, activity: [], log: [], sync: { pastas: [{ path: '/Pasta #1 ü', arquivos: 3 }] } }); document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }); 0`);
    await z(3500);
    ok('chosen kind and view are marked', await js(`[...document.querySelectorAll('#tipos .pill, #vista .pill')].every((p) => p.classList.contains('pronto'))`));
    ok('every small picture shows', await js(`document.querySelectorAll('.capa:not(.papel)').length === document.querySelectorAll('.capa.pronta').length && document.querySelectorAll('.capa.pronta').length > 2`)); await shot('gallery');
    ok('small pictures are kept', fs.readdirSync(path.join(cache, 'minis')).length >= 2 && !fs.readdirSync(path.join(cache, 'tmp')).length);
    console.log('    ' + await js(`[...document.querySelectorAll('.capa')].map((c) => c.parentNode.title + ' ' + c.className + ' ' + (c.firstChild.currentSrc || c.firstChild.tagName).slice(0, 14)).join('; ')`), fs.readdirSync(path.join(cache, 'minis')).length);
    const abre = (e) => js(`[...document.querySelectorAll('.foto')].find((b) => b.title.endsWith('${e}')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`);
    await abre('.heic'); await z(2500); ok('HEIC photo in full', await js(`(() => { const i = document.querySelector('.grande'); return i.naturalWidth > 900 && !document.querySelector('.palco').classList.contains('carregando') && !document.querySelector('.pequena'); })()`)); await shot('viewer');
    await js(`document.getElementById('btFecharFoto').click(); 0`); await z(300);
    lidos = 0; await abre('.mp4'); await z(1800); ok('video plays', await js(`(() => { const v = document.querySelector('.palco video'); return v && v.currentTime > 0.3 && !v.error; })()`)); await shot('video');
    ok('video can jump', await js(`new Promise((k) => { const v = document.querySelector('.palco video'); v.onseeked = () => k(Math.abs(v.currentTime - v.duration * .8) < .6); v.currentTime = v.duration * .8; setTimeout(() => k(false), 4000); })`));
    await js(`document.getElementById('btFecharFoto').click(); 0`); await z(400); const antes = lidos; await z(700); ok('closing stops the download', lidos === antes);
  } catch (e) { mal++; console.log('FAILED', e); }
  if (erros.length) { mal++; console.log('PAGE ERRORS', [...new Set(erros)].join('\n')); }
  fs.rmSync(cache, { recursive: true, force: true }); console.log(mal ? `${mal} problem(s)` : 'ALL OK'); app.exit(mal ? 1 : 0);
});
