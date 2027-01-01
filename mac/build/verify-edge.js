// The sidebar's edge with real mouse events: the highlight, resizing, hiding and showing again in one drag.
// Run: npx electron build/verify-edge.js [folder for screenshots]
'use strict';
const fs = require('fs'), path = require('path');
const { app, BrowserWindow, protocol } = require('electron');
const saida = process.argv.slice(process.argv.findIndex((a) => a.endsWith('verify-edge.js')) + 1)[0];
protocol.registerSchemesAsPrivileged([{ scheme: 'drive', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
app.setPath('userData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'lateral-')));
let mal = 0; const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) mal++; };
const z = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let k = 0;
  protocol.handle('drive', () => new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="hsl(${(k += 37) % 360} 55% 55%)"/><circle cx="150" cy="150" r="80" fill="#fff8"/></svg>`, { headers: { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' } }));
  const itens = [...Array(4)].map((_, i) => ({ path: `/P/F${i}`, nome: `F${i}`, tipo: 'pasta', data: 0, dentro: 2 }));
  for (let i = 0; i < 300; i++) itens.push(i % 9 === 4 ? { path: `/P/${i}.pdf`, nome: `${i}.pdf`, tipo: 'arquivo', data: 17e11 - i * 2e8, bytes: 5, v: '1' } : { path: `/P/${i}.jpg`, nome: `${i}.jpg`, tipo: i % 7 ? 'foto' : 'video', data: 17e11 - i * 2e8, bytes: 5, v: '1' });
  const w = new BrowserWindow({ show: false, width: 940, height: 660, webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), contextIsolation: true, backgroundThrottling: false, offscreen: true } });
  const js = (c) => w.webContents.executeJavaScript(c, true);
  const shot = async (n) => { if (saida) { w.webContents.invalidate(); await z(60); fs.writeFileSync(path.join(saida, `sidebar-${n}.png`), (await w.webContents.capturePage()).toPNG()); } };
  const CL = `document.getElementById('btSidebar').click()`;
  w.webContents.setFrameRate(60);
  try {
    await w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    await js(`import('./app.js').then((M) => { api.__setResposta('listarPasta', { ok: true, data: ${JSON.stringify({ path: '/P', itens })} }); M.render({ status: 'montado', hasApi: true, user: { name: 'A' }, mounted: { letter: '/x' }, stats: { files: 1, dirs: 1, bytes: 5 }, activity: [], log: [], freeLetters: [], cifra: {}, apiKey: {}, platform: 'darwin', sync: { pastas: ['P','B','C','D','E','F','G'].map((n) => ({ chave: n, path: '/' + n, title: n, arquivos: 2 })) } }); }); 0`);
    await z(500); await js(`document.querySelector('.folders .tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`); await z(700);
    // the edge, with real mouse events: highlight, hide and show again in one drag, width kept
    w.setContentSize(1280, 660); await z(200); await js(`document.querySelector('[data-vista=grade]').click(); 0`); await z(600);
    const m = (type, x, held) => w.webContents.sendInputEvent({ type, x: Math.round(x), y: 400, button: 'left', clickCount: 1, modifiers: held ? ['leftButtonDown'] : [] });
    const ve = () => js(`(() => { const r = document.getElementById('sidebar').getBoundingClientRect(), b = document.body.classList; return { right: Math.round(r.right), w: Math.round(r.width), hidden: b.contains('sidebar-hidden'), held: b.contains('resizing'), fold: b.contains('dobra'), line: Number(getComputedStyle(document.getElementById('resizer'), '::after').opacity), cursor: getComputedStyle(document.getElementById('scroll')).cursor, saved: JSON.parse(localStorage.getItem('lateral') || '{}') }; })()`);
    const vai = async (de, ate) => { for (let i = 1; i <= 12; i++) { m('mouseMove', de + (ate - de) * i / 12, true); await z(12); } await z(520); return ve(); };
    m('mouseMove', 700); await z(300); let v = await ve(); ok('no line at rest', v.line === 0);
    const borda = v.right; m('mouseMove', borda); await z(400); v = await ve(); ok('soft line under the mouse: ' + v.line, v.line > 0.5 && v.line < 0.7); await shot('edge-hover');
    m('mouseDown', borda, true); v = await vai(borda, borda + 60); ok('follows the mouse, clear line: ' + JSON.stringify(v), v.right === borda + 60 && v.line === 1 && v.held); await shot('edge-held');
    v = await vai(borda + 60, -40); ok('outside the window: hidden, still held: ' + JSON.stringify(v), v.hidden && v.held && v.right <= 0);
    v = await vai(-40, 110); ok('at the line it stays hidden', v.hidden); v = await vai(110, 240); ok('back inside: shown, under the mouse: ' + JSON.stringify(v), !v.hidden && v.held && v.right === 240 && !v.fold);
    v = await vai(240, 20); ok('hides again', v.hidden); m('mouseMove', 240, true); await z(90); await shot('edge-returning'); ok('nothing moves when the slide ends', await js(`(() => { const e = document.querySelector('.capa'), b = document.body.classList, x = () => { document.getAnimations().forEach((a) => a.id === 'lateral' && a.finish()); const r = e.getBoundingClientRect(); return [r.left, r.width, r.top].join(); }; b.add('desliza'); const a = x(); b.remove('desliza'); const c = x(); return a === c; })()`)); m('mouseMove', 30, true); m('mouseMove', 230, true); v = await vai(230, 236); ok('quick there and back ends right: ' + JSON.stringify(v), !v.hidden && v.right === 236);
    m('mouseUp', 236); await z(80); v = await ve(); ok('letting go ends it and saves', !v.held && v.cursor !== 'col-resize' && v.saved.aberta && v.saved.largura === 230);
    m('mouseDown', 236, true); await vai(236, -60); m('mouseUp', -60); await z(100); v = await ve(); ok('let go outside: hidden, old width kept: ' + JSON.stringify(v.saved), v.hidden && !v.held && v.saved.largura === 230 && !v.saved.aberta);
    await js(`${CL}; 0`); await z(550); v = await ve(); ok('opens as wide as before', v.w === 230);
    m('mouseMove', 236); m('mouseDown', 236, true); v = await vai(236, 900); ok('stops at the widest: ' + v.w, v.w === 340 && v.saved.largura === 230); m('mouseUp', 900); await z(60);
    w.setContentSize(740, 660); await z(300); v = await ve(); ok('a small window limits it: ' + v.w, v.w === 296); await js(`document.getElementById('resizer').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); 0`); v = await ve(); ok('and the arrow key starts from there', v.w === 286);
    ok('nothing left over from it', await js(`!document.querySelector('.dobra, .resizing, .salto, .desliza') && document.getAnimations().filter((a) => a.id === 'lateral').length === 0`));
  } catch (e) { mal++; console.log('FAILED', e); }
  console.log(mal ? mal + ' problem(s)' : 'ALL OK'); app.exit(mal ? 1 : 0);
});
