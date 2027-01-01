// Follows every picture and folder, frame by frame, while the sidebar opens and closes: nothing may jump, turn back or change rows.
// Run: npx electron build/verify-sidebar.js [folder for screenshots]
'use strict';
const fs = require('fs'), path = require('path');
const { app, BrowserWindow, protocol } = require('electron');
const saida = process.argv.slice(process.argv.findIndex((a) => a.endsWith('verify-sidebar.js')) + 1)[0];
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
  w.webContents.setFrameRate(60);
  const js = (c) => w.webContents.executeJavaScript(c, true);
  const shot = async (n) => { if (saida) { w.webContents.invalidate(); await z(60); fs.writeFileSync(path.join(saida, `sidebar-${n}.png`), (await w.webContents.capturePage()).toPNG()); } };
  // positions of everything on screen at the start, for each frame until all is still
  const seguir = (acao) => js(`new Promise((fim) => {
    const els = [...document.querySelectorAll('.capa, .itens .tile, #pastas .tile, #folders .tile, .folders .tile, .lista .row, #tipos, #vista, .volume-actions')].filter((e, i, l) => l.indexOf(e) === i && e.offsetParent && !e.closest('.lista .capa')).filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    const pos = () => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; });
    const fr = [pos()], t = [performance.now()]; const t0 = t[0]; const lt = []; const ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => lt.push(Math.round(e.duration)))); ob.observe({ entryTypes: ['longtask'] }); ${acao}; const custo = Math.round(performance.now() - t0);
    const passo = () => { fr.push(pos()); t.push(performance.now()); t.at(-1) - t0 < 900 ? requestAnimationFrame(passo) : acabar(); }; requestAnimationFrame(passo);
    const acabar = () => { let voltas = 0, salto = 0, percurso = 0;
      els.forEach((_, i) => [0, 1].forEach((c) => { const a = fr[0][i][c], b = fr.at(-1)[i][c], s = Math.sign(b - a); percurso = Math.max(percurso, Math.abs(b - a));
        for (let f = 1; f < fr.length; f++) { const d = fr[f][i][c] - fr[f - 1][i][c]; salto = Math.max(salto, Math.abs(d)); if (Math.abs(d) > 1.5 && Math.sign(d) !== s) voltas++; } }));
      const dt = t.slice(1).map((x, i) => x - t[i]); fim({ n: els.length, quadros: fr.length, voltas, salto: Math.round(salto), percurso: Math.round(percurso), lento: Math.round(Math.max(...dt)), quando: dt.indexOf(Math.max(...dt)), custo, tarefas: lt.join('+'), linhas: fr.at(-1).filter((p, i) => i && fr[0][i][1] === fr[0][i - 1][1] && Math.abs(p[1] - fr.at(-1)[i - 1][1]) > 8).length }); }; })`);
  const julgar = (n, r) => ok(`${n}: ${JSON.stringify(r)}`, r.n > 0 && !r.voltas && !r.linhas && r.salto <= Math.max(6, r.percurso * 0.4));
  const CL = `document.getElementById('btSidebar').click()`;
  try {
    for (const largura of process.env.LARGURA ? [Number(process.env.LARGURA)] : [940, 1280]) {
      w.setContentSize(largura, 660); await w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html')); await js('localStorage.clear()'); await w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
      await js(`import('./app.js').then((M) => { api.__setResposta('listarPasta', { ok: true, data: ${JSON.stringify({ path: '/P', itens })} }); M.render({ status: 'montado', hasApi: true, user: { name: 'A' }, mounted: { letter: '/x' }, stats: { files: 1, dirs: 1, bytes: 5 }, activity: [], log: [], freeLetters: [], cifra: {}, apiKey: {}, platform: 'darwin', sync: { pastas: ['P','B','C','D','E','F','G'].map((n) => ({ chave: n, path: '/' + n, title: n, arquivos: 2 })) } }); }); 0`);
      await z(700); julgar(`${largura} drive, hide`, await seguir(CL)); julgar(`${largura} drive, show`, await seguir(CL));
      await js(`document.querySelector('.folders .tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`); await z(1200);
      julgar(`${largura} pictures, hide`, await seguir(CL)); if (largura === 940) await shot('hidden'); julgar(`${largura} pictures, show`, await seguir(CL)); if (largura === 940) await shot('shown');
      await js(`document.getElementById('scroll').scrollTop = 1500; 0`); await z(500);
      const topo = `(() => { const e = [...document.querySelectorAll('.capa')].find((c) => c.getBoundingClientRect().top > 60); return e.parentNode.title; })()`; const antes = await js(topo);
      julgar(`${largura} scrolled, hide`, await seguir(CL)); ok('same picture stays at the top', antes === await js(topo)); julgar(`${largura} scrolled, show`, await seguir(CL)); ok('and again', antes === await js(topo));
      await js(`${CL}; 0`); await z(110); const meio = await seguir(CL); ok(`${largura} pressed again halfway: ${JSON.stringify(meio)}`, meio.salto <= 60 && !meio.linhas); await z(300);
      ok('nothing left over', await js(`document.getAnimations().filter((a) => a.animationName !== 'pontos').length === 0 && getComputedStyle(document.getElementById('inicio')).display === 'none' && !document.body.classList.contains('salto') && Math.round(document.getElementById('sidebar').getBoundingClientRect().left) === 6`));
      await js(`document.getElementById('scroll').scrollTop = 0; document.querySelector('[data-vista=lista]').click(); 0`); await z(500); julgar(`${largura} list, hide`, await seguir(CL)); julgar(`${largura} list, show`, await seguir(CL));
    }
  } catch (e) { mal++; console.log('FAILED', e); }
  console.log(mal ? mal + ' problem(s)' : 'ALL OK'); app.exit(mal ? 1 : 0);
});
