// The bar at the top of every page: sidebar open and closed, all window sizes, light and dark, long names, and during the slide.
// Run: npx electron build/verify-topo.js [folder for screenshots]
'use strict';
const fs = require('fs'), path = require('path');
const { app, BrowserWindow, protocol, nativeTheme } = require('electron');
const saida = process.argv.slice(process.argv.findIndex((a) => a.endsWith('verify-topo.js')) + 1)[0];
protocol.registerSchemesAsPrivileged([{ scheme: 'drive', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
app.setPath('userData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'lateral-')));
let mal = 0; const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) mal++; };
const z = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let k = 0;
  protocol.handle('drive', () => new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="hsl(${(k += 37) % 360} 55% 55%)"/><circle cx="150" cy="150" r="80" fill="#fff8"/></svg>`, { headers: { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' } }));
  const LONGO = 'Family holiday photographs from the long summer trip 2026'; const itens = [...Array(4)].map((_, i) => ({ path: `/P/${i ? 'F' + i : LONGO}`, nome: i ? `F${i}` : LONGO, tipo: 'pasta', data: 0, dentro: 2 }));
  for (let i = 0; i < 300; i++) itens.push(i % 9 === 4 ? { path: `/P/${i}.pdf`, nome: `${i}.pdf`, tipo: 'arquivo', data: 17e11 - i * 2e8, bytes: 5, v: '1' } : { path: `/P/${i}.jpg`, nome: `${i}.jpg`, tipo: i % 7 ? 'foto' : 'video', data: 17e11 - i * 2e8, bytes: 5, v: '1' });
  const w = new BrowserWindow({ show: false, width: 940, height: 660, webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), contextIsolation: true, backgroundThrottling: false, offscreen: true } });
  const js = (c) => w.webContents.executeJavaScript(c, true);
  const shot = async (n) => { if (saida) { w.webContents.invalidate(); await z(60); fs.writeFileSync(path.join(saida, `topo-${n}.png`), (await w.webContents.capturePage()).toPNG()); } };
  const CL = `document.getElementById('btSidebar').click()`;
  w.webContents.setFrameRate(60);
  try {
    await w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    await js(`import('./app.js').then((M) => { api.__setResposta('listarPasta', { ok: true, data: ${JSON.stringify({ path: '/P', itens })} }); M.render({ status: 'montado', hasApi: true, user: { name: 'A' }, mounted: { letter: '/x' }, stats: { files: 1, dirs: 1, bytes: 5 }, activity: [], log: [], freeLetters: [], cifra: {}, apiKey: {}, platform: 'darwin', sync: { pastas: ['P','B','C','D','E','F','G'].map((n) => ({ chave: n, path: '/' + n, title: n, arquivos: 2 })) } }); }); 0`);
    await z(500); await js(`document.querySelector('.folders .tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`); await z(700);
    // everything in the bar that can be seen, and what is wrong with it
    const ver = () => js(`(() => {
      const q = (e) => e.getBoundingClientRect(), b = document.getElementById('topo'), B = q(b), s = q(document.getElementById('btSidebar')), fechada = document.body.classList.contains('sidebar-hidden'), mal = [];
      const v = [...b.children].filter((e) => q(e).width); if (v.length !== 1) return ['bars shown: ' + v.length];
      const es = [...v[0].children].flatMap((e) => e.matches('.volume-actions') ? [...e.children] : [e]).filter((e) => q(e).width);
      es.forEach((e, i) => { const r = q(e), n = e.id || e.className;
        if (Math.abs((r.top + r.bottom) / 2 - 30) > 1) mal.push(n + ' not level: ' + (r.top + r.bottom) / 2);
        if (r.left < B.left + 15 || r.right > innerWidth - 15) mal.push(n + ' outside');
        if (fechada && r.left < s.right + 8) mal.push(n + ' under the sidebar button');
        if (i && r.left < q(es[i - 1]).right + 3) mal.push(n + ' touches the one before'); });
      const h = v[0].querySelector('h1'); if (q(h).width < Math.min(90, h.scrollWidth) - 1) mal.push('title squeezed: ' + q(h).width);
      const t = v[0].querySelector('.volume-text'); if (q(t).height > 42) mal.push('text too tall: ' + q(t).height);
      if (B.top !== 0 || B.height !== 60) mal.push('bar ' + B.top + ' ' + B.height);
      const p = document.getElementById('scroll'); if (q(p).top !== 60) mal.push('page starts at ' + q(p).top); { const t = [...document.querySelectorAll('.tela')].find((e) => q(e).width), a = q(t).left - q(b).left, d = innerWidth - q(t).right; if (Math.abs(a - d) > 1 || (fechada && q(b).left !== 0)) mal.push('margins ' + a + ' and ' + d + ', bar from ' + q(b).left); } if (p.scrollWidth > p.clientWidth) mal.push('page scrolls sideways');
      return mal; })()`);
    const PAG = { drive: `document.querySelector('[data-tela=unidade]').click()`, importar: `document.querySelector('[data-tela=sync]').click()`, ajustes: `document.querySelector('[data-tela=opcoes]').click()`, pasta: `document.querySelector('[data-tela=unidade]').click(); document.querySelector('#pastasGrade .tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))` };
    const dentro = `document.querySelector('.itens .tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`;
    if (process.env.CASOS) {
    // the hard cases: a long name, one kind of file only, an upload running, the widest sidebar in the smallest window, signed out
    nativeTheme.themeSource = process.env.TEMA || 'dark';
    const topo1 = () => js(`(() => { const t = [...document.querySelectorAll('.tela')].find((e) => e.getBoundingClientRect().width), f = [...t.children].filter((e) => e.getBoundingClientRect().height)[0]; return Math.round(f.getBoundingClientRect().top - 60); })()`);
    w.setContentSize(960, 660); await z(150);
    for (const n of Object.keys(PAG)) { await js(`${PAG[n]}; 0`); await z(300); const t = await topo1(); ok(`${n}: ${t} under the line`, t >= 14 && t <= 24); }
    await js(`[...document.querySelectorAll('.itens .tile')].find((t) => t.textContent.includes('Family')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`); await z(350);
    for (const [larg, lat] of [[960, 200], [720, 200], [720, 288], [1440, 200]]) { w.setContentSize(larg, 660); await js(`document.body.style.setProperty('--sidebar-w', '${lat}px'); 0`); await z(200); const r = await ver(); ok(`long name ${larg}/${lat} ${r.join('; ')}`, !r.length); await shot(`long-${larg}-${lat}`); }
    await js(`document.body.style.setProperty('--sidebar-w', '200px'); 0`); w.setContentSize(960, 660);
    await js(`api.__setResposta('listarPasta', { ok: true, data: { path: '/P', itens: [{ path: '/P/a.jpg', nome: 'a.jpg', tipo: 'foto', data: 17e11, bytes: 196000, v: '1' }] } }); ${PAG.pasta}; 0`); await z(450);
    ok('one photo: heading and sort share a line', await js(`(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), h = q('.itens > h2'), o = q('#ordem'); return Math.abs(h.top + h.bottom - o.top - o.bottom) < 6; })()`)); await shot('one-photo'); ok('and the sort button can be pressed', await js(`(() => { const r = document.getElementById('ordem').getBoundingClientRect(); return document.elementFromPoint(r.left + 20, r.top + 16).id === 'ordem'; })()`));
    await js(`document.getElementById('pastaEnvio').classList.remove('oculto'); document.getElementById('pastaEnvioTexto').textContent = 'Uploading 3 files, 40%'; 0`); await z(200); await shot('one-photo-upload'); ok('the upload strip keeps its distance', await js(`(() => { const a = document.getElementById('pastaEnvio').getBoundingClientRect(), b = document.getElementById('vista').getBoundingClientRect(); return b.top - a.bottom >= 12 && a.top - 60 <= 22; })()`));
    await js(`import('./app.js').then((M) => { M.render({ status: 'desconectado', hasApi: true, stats: { files: 0, dirs: 0, bytes: 0 }, activity: [], log: [], freeLetters: [], cifra: {}, apiKey: {}, platform: 'darwin', sync: {} }); }); 0`); await z(500); await shot('signed-out');
    ok('signed out: no line, no title', await js(`[...document.getElementById('topo').children].every((e) => !e.getBoundingClientRect().width) && getComputedStyle(document.getElementById('topo'), '::after').display === 'none'`));
    throw null; }
    for (const tema of process.env.TEMA ? [process.env.TEMA] : ['dark', 'light']) { nativeTheme.themeSource = tema;
      for (const larg of [720, 960, 1440]) { w.setContentSize(larg, 660); await z(150);
        for (const [n, c] of [...Object.entries(PAG), ['dentro', dentro]]) { await js(`${c}; 0`); await z(260);
          for (const lado of ['open', 'closed']) { const r = await ver(); ok(`${tema} ${larg} ${n} ${lado} ${r.join('; ')}`, !r.length); if (tema === 'dark' || larg === 960) await shot(`${tema}-${larg}-${n}-${lado}`); await js(`${CL}; 0`); await z(480); } } } }
    if (process.env.TEMA === 'light') throw null;
    // home, from everywhere
    w.setContentSize(960, 660); const casa = () => js(`document.getElementById('telaUnidade').getBoundingClientRect().width > 0 && document.querySelector('[data-tela=unidade]').classList.contains('ativo')`);
    for (const n of ['importar', 'ajustes', 'pasta', 'dentro']) { await js(`${n === 'dentro' ? PAG.pasta : PAG[n]}; 0`); await z(350); if (n === 'dentro') { await js(`${dentro}; 0`); await z(350); } const fora = !await casa();
      await js(`[...document.querySelectorAll('.casa')].find((e) => e.getBoundingClientRect().width).click(); 0`); await z(300); ok('home from ' + n, fora && await casa()); }
    await js(`${PAG.ajustes}; 0`); await z(200); w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'H', modifiers: ['meta', 'shift'] }); await z(300); ok('home with the keyboard', await casa());
    await js(`${PAG.pasta}; 0`); await z(350); await js(`document.getElementById('btNovaAqui').click(); 0`); await z(300); ok('new folder asks for a name', await js(`!!document.querySelector('dialog[open]')`)); await shot('new-folder'); await js(`document.querySelector('dialog[open]').close(); 0`); await z(200);
    // full screen: no window buttons, so nothing is kept free for them
    await js(`document.body.classList.add('tela-cheia'); 0`); w.setContentSize(1512, 945); await z(300);
    for (const n of Object.keys(PAG)) { await js(`${PAG[n]}; ${CL}; 0`); await z(560); const r = await ver(); ok(`full screen ${n} ${r.join('; ')}`, !r.length && await js(`document.getElementById('btSidebar').getBoundingClientRect().left === 26`)); await shot(`full-${n}`); await js(`${CL}; 0`); await z(480); }
    await js(`document.body.classList.remove('tela-cheia'); 0`); w.setContentSize(960, 660); await z(300);
    // the slide itself, frame by frame, both ways: nothing may run into the sidebar or its button
    nativeTheme.themeSource = 'dark'; w.setContentSize(960, 660); await z(150);
    for (const n of ['drive', 'pasta']) { await js(`${PAG[n]}; 0`); await z(400);
      for (const d of ['hide', 'show']) { const r = await js(`(async () => { ${CL}; const f = []; const t0 = performance.now(); while (performance.now() - t0 < 520) { await new Promise(requestAnimationFrame); const q = (e) => e.getBoundingClientRect(), s = q(document.getElementById('btSidebar')), v = [...document.getElementById('topo').children].find((e) => q(e).width), l = q(document.getElementById('sidebar')); f.push([Math.round(performance.now() - t0), Math.round(q(v.children[0]).left - s.right), Math.round(q(v.children[0]).left - l.right)]); } return f; })()`);
        const pior = Math.min(...r.map((x) => x[1])), lado = Math.min(...r.map((x) => x[2])); ok(`${n} ${d}: ${r.length} frames, closest to the button ${pior}, to the sidebar ${lado}`, r.length > 15 && pior >= 0 && lado >= 0); if (pior < 0 || lado < 0) console.log(JSON.stringify(r.filter((x) => x[1] < 0 || x[2] < 0).slice(0, 12))); } }
    await js(`${PAG.pasta}; 0`); await z(300); await js(`${CL}; 0`); await z(90); await shot('slide-hide'); await z(450); await js(`${CL}; 0`); await z(90); await shot('slide-show'); await z(450);
    await js(`document.getElementById('scroll').scrollTop = 300; 0`); await z(150); await shot('scrolled');
  } catch (e) { if (e) mal++; if (e) console.log('FAILED', e); }
  console.log(mal ? mal + ' problem(s)' : 'ALL OK'); app.exit(mal ? 1 : 0);
});
