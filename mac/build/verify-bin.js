// The Bin page: choosing, Put back, Delete now, Empty Bin, menus, keys, all window sizes and theme colours, and how well the sidebar reads.
// Run: npx electron build/verify-bin.js [folder for screenshots]
'use strict';
const fs = require('fs'), path = require('path');
const { app, BrowserWindow, protocol, nativeTheme } = require('electron');
const saida = process.argv.slice(process.argv.findIndex((a) => a.endsWith('verify-bin.js')) + 1)[0];
protocol.registerSchemesAsPrivileged([{ scheme: 'drive', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
app.setPath('userData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'lixo-')));
let mal = 0, n = 0; const ok = (t, v) => { n++; if (!v) { mal++; console.log('FAIL', t); } };
const z = (ms) => new Promise((r) => setTimeout(r, ms));
const NOMES = ['IMG-20261231-WA0030.jpg', 'Goa trip', 'VID_2026_sunset.mp4', 'House agreement final signed copy.pdf', 'Passport scan.jpg', 'Viagem', 'Voice note.m4a'];
const itens = [...Array(23)].map((_, i) => { const nome = i < 7 ? NOMES[i] : `IMG_${4000 + i}.jpg`, tipo = /\./.test(nome) ? (/mp4/.test(nome) ? 'video' : /jpg/.test(nome) ? 'foto' : 'arquivo') : 'pasta'; return { id: `c1:${i}`, tipo, nome, de: i === 5 ? '' : i % 2 ? 'Camera' : 'Camera/Trips', n: tipo === 'pasta' ? 12 : 1, bytes: 2.4e6 + i, at: 1, dias: Math.max(0, 30 - Math.floor(i * 1.5)), v: 'a' }; });
const ESTADO = { status: 'montado', hasApi: true, user: { name: 'A' }, mounted: { letter: '/x' }, stats: { files: 1, dirs: 1, bytes: 5 }, activity: [], log: [], freeLetters: [], cifra: {}, apiKey: {}, platform: 'darwin', lixo: { n: 23, bytes: 9, m: 1 }, sync: { pastas: [{ chave: 'a', path: '/Camera', title: 'Camera', arquivos: 2 }, { chave: 'b', path: '/Viagem', title: 'Viagem', off: true, lixo: true }] } };
app.whenReady().then(async () => {
  let k = 0;
  protocol.handle('drive', (r) => { ok('pictures are asked from the Bin', /^\/bin%3Ac1%3A/i.test(new URL(r.url).pathname)); return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="hsl(${(k += 37) % 360} 45% 50%)"/><circle cx="110" cy="190" r="90" fill="#fff5"/></svg>`, { headers: { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' } }); });
  const w = new BrowserWindow({ show: false, width: 960, height: 660, webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), contextIsolation: true, backgroundThrottling: false, offscreen: true } });
  w.webContents.setFrameRate(60); w.webContents.on('console-message', (e) => { if (e.level === 'error') ok('console: ' + e.message, false); });
  const js = (c) => w.webContents.executeJavaScript(c, true);
  const shot = async (t) => { if (saida) { w.webContents.invalidate(); await z(80); fs.writeFileSync(path.join(saida, `bin-${t}.png`), (await w.webContents.capturePage()).toPNG()); } };
  try {
    nativeTheme.themeSource = 'dark';
    await w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    await js(`import('./app.js').then((M) => { window.M = M; window.S = ${JSON.stringify(ESTADO)}; api.__setResposta('listarLixo', { ok: true, data: ${JSON.stringify(itens)} }); for (const c of ['voltarDoLixo', 'apagarDoLixo', 'esvaziarLixo']) api.__setResposta(c, { ok: true, data: { voltaram: 1 } }); M.render(S); }); 0`); await z(400);
    ok('a folder in the Bin is not under "Not in the drive"', await js(`document.getElementById('blocoFora').classList.contains('oculto')`)); await shot('drive-dark');
    await js(`document.querySelector('[data-tela=lixo]').click(); 0`); await z(500); await shot('dark');
    const r = await js(`(async () => {
      const $ = (i) => document.getElementById(i), w = (m = 60) => new Promise((r) => setTimeout(r, m)), f = []; let n = 0; const ok = (t, v) => { n++; if (!v) f.push(t); };
      const ps = () => [...$('lixoItens').children], sel = () => ps().filter((b) => b.classList.contains('sel')).length, vis = (i) => !$(i).classList.contains('oculto');
      const cl = (e, o = {}) => e.dispatchEvent(new MouseEvent('click', { bubbles: true, ...o })), tecla = (key, o = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
      const pede = async (t, acao, canal, conf) => { api.__limparChamadas(); await acao(); await w(120); const c = api.__chamadas().find((x) => x.canal === canal); ok(t + ' ' + JSON.stringify(api.__chamadas()), c && (!conf || conf(c.args))); };
      ok('all there', ps().length === 23 && /^23 items, /.test($('lixoInfo').textContent)); ok('days', /30 days left/.test(ps()[0].textContent) && /Today/i.test(ps()[22].textContent)); ok('soon in red', ps()[22].querySelector('small').className === 'perto'); ok('folder', /12 files, 29 days left/.test(ps()[1].textContent));
      cl(ps()[0]); ok('one', sel() === 1 && vis('barraLixo')); cl(ps()[3], { shiftKey: true }); ok('range', sel() === 4); cl(ps()[1]); ok('with several, a click takes one away', sel() === 3); tecla('Escape'); ok('esc', !sel() && !vis('barraLixo'));
      cl(ps()[4].querySelector('.tique')); ok('tick', sel() === 1); tecla('a', { metaKey: true }); ok('all', sel() === 23 && $('lixoTudo').textContent === 'Select none'); $('lixoTudo').click(); ok('none', !sel());
      cl(ps()[0]); await pede('put back', () => $('lixoVoltar').click(), 'voltarDoLixo', (a) => a[0].join() === 'c1:0'); ok('says where: ' + $('toast').textContent, /is back in “Trips”/.test($('toast').textContent)); ok('lets go', !sel());
      cl(ps()[0]); api.__limparChamadas(); $('lixoApagar').click(); await w(); ok('Delete now asks', $('dlgPergunta').open); $('pergNao').click(); await w(120); ok('No means no', !api.__chamadas().some((c) => c.canal === 'apagarDoLixo'));
      await pede('delete now', async () => { $('lixoApagar').click(); await w(); $('pergSim').click(); }, 'apagarDoLixo', (a) => a[0].join() === 'c1:0');
      await pede('empty', async () => { $('btEsvaziar').click(); await w(); ok('asks: ' + $('pergTitulo').textContent, $('dlgPergunta').open && /All 23/.test($('pergTexto').textContent)); $('pergSim').click(); }, 'esvaziarLixo');
      ps()[2].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 400, clientY: 300 })); ok('menu', $('menuPasta').textContent === 'Put backDelete now…'); await pede('menu put back', () => $('menuPasta').querySelector('button').click(), 'voltarDoLixo', (a) => a[0].join() === 'c1:2');
      tecla('ArrowDown'); ok('arrows', sel() === 1); await pede('command-delete puts back', () => tecla('Backspace', { metaKey: true }), 'voltarDoLixo');
      cl(ps()[1]); document.querySelector('[data-tela=opcoes]').click(); await w(); ok('the bar stays behind', !vis('barraLixo')); document.querySelector('[data-tela=lixo]').click(); await w(300); ok('back again, nothing chosen', !sel() && ps().length === 23);
      api.__setResposta('listarLixo', { ok: true, data: ${JSON.stringify(itens.slice(0, 5))} }); M.render({ ...S, lixo: { n: 5, m: 2 } }); await w(200); ok('follows the phone', ps().length === 5);
      return { f, n };
    })()`); n += r.n; r.f.forEach((t) => ok(t, false));
    await js(`api.__setResposta('listarLixo', { ok: true, data: [] }); M.render({ ...S, lixo: { n: 0, m: 3 } }); 0`); await z(4000); await shot('empty');
    ok('empty', await js(`!document.getElementById('lixoVazio').classList.contains('oculto') && document.getElementById('btEsvaziar').classList.contains('oculto')`));
    await js(`api.__setResposta('listarLixo', { ok: true, data: ${JSON.stringify(itens)} }); M.render({ ...S, lixo: { n: 23, m: 4 } }); 0`); await z(300);
    const medidas = () => js(`(() => { const m = [], s = document.getElementById('scroll'), q = (e) => e.getBoundingClientRect(); if (s.scrollWidth > s.clientWidth) m.push('sideways'); const b = q(document.getElementById('barraLixo')); if (b.width && (b.left < 0 || b.right > innerWidth)) m.push('bar outside'); for (const x of document.querySelectorAll('#barraLixo .btn, #topoLixo .btn')) { const r = q(x); if (r.width && (r.right > innerWidth - 12 || x.scrollWidth > x.clientWidth + 1)) m.push(x.id + ' cut'); } return m; })()`);
    for (const t of ['dark', 'light']) { nativeTheme.themeSource = t; for (const l of [720, 960, 1440]) { w.setContentSize(l, 660); await js(`document.querySelectorAll('#lixoItens .foto')[1].click(); 0`); await z(350); const m = await medidas(); ok(`${t} ${l}: ${m}`, !m.length); await shot(`${t}-${l}-chosen`); await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 0`); await z(60); } }
    // how well the chosen page reads in the sidebar, for every colour: measured on the picture itself
    w.setContentSize(960, 660); await js(`document.querySelector('[data-tela=unidade]').click(); 0`);
    for (const t of ['dark', 'light']) { nativeTheme.themeSource = t; for (const c of ['azul', 'roxo', 'rosa', 'vermelho', 'laranja', 'verde', 'mar', 'grafite']) {
      await js(`document.documentElement.dataset.cor = '${c}'; 0`); await z(450); w.webContents.invalidate(); await z(60);
      const img = await w.webContents.capturePage(), e = img.getSize().width / 960, q = await js(`(() => { const r = document.querySelector('.nav.ativo').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`), a = q.map((v) => Math.round(v * e));
      const B = img.crop({ x: a[0], y: a[1], width: a[2], height: a[3] }), d = B.toBitmap(), W = B.getSize().width, H = B.getSize().height;
      const lum = (i) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(d[i + 2]) + .7152 * f(d[i + 1]) + .0722 * f(d[i]); };
      // behind the window lies the Mac's own blur: here it is see-through, so lay it on a plain ground
      const fundo = lum((Math.round(H / 2) * W + W - Math.round(20 * e)) * 4); let ex = fundo; for (let y = 4; y < H - 4; y++) for (let x = Math.round(38 * e); x < Math.round(80 * e); x++) { const v = lum((y * W + x) * 4); if (t === 'dark' ? v > ex : v < ex) ex = v; }
      const k = (Math.max(ex, fundo) + .05) / (Math.min(ex, fundo) + .05); ok(`${t} ${c}: text ${k.toFixed(1)}`, k >= 7); console.log(t, c, k.toFixed(1)); if (c === 'rosa' || c === 'azul') await shot(`nav-${t}-${c}`);
    } }
  } catch (e) { mal++; console.log('FAIL', e); }
  console.log(mal ? `${mal} problem(s)` : `ALL OK (${n} checks)`); app.exit(mal ? 1 : 0);
});
