// Choosing files, the menus, Download, Delete, Move, Rename and the waiting dots, on the real page with a pretend engine.
// Run: npx electron build/verify-select.js [folder for screenshots]
'use strict';
const fs = require('fs'), path = require('path');
const { app, BrowserWindow, nativeTheme, protocol } = require('electron');
const saida = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));
const fonte = fs.readFileSync(path.join(__dirname, 'verify-controls.js'), 'utf8');
const texto = (n) => eval(fonte.match(new RegExp('const ' + n + ' = (`[^]*?`);'))[1]);
const PASSOS = `(async () => {
  const $ = (id) => document.getElementById(id), w = (ms = 40) => new Promise((r) => setTimeout(r, ms)), falhas = []; let n = 0;
  const ok = (nome, v) => { n++; window.__passo = nome; if (!v) falhas.push(nome); };
  const pede = async (nome, acao, canal, conf) => { api.__limparChamadas(); await acao(); let c; for (let i = 0; i < 50 && !c; i++) { await w(); c = api.__chamadas().find((x) => x.canal === canal); } n++; if (!c || (conf && !conf(c.args))) falhas.push(nome + ': ' + JSON.stringify(api.__chamadas())); await w(60); };
  const pecas = () => [...$('itens').querySelectorAll('[data-p]')], sel = () => pecas().filter((b) => b.classList.contains('sel')).length;
  const peca = (nome) => pecas().find((b) => b.dataset.p === '/Camera/' + nome);
  const clica = (e, o = {}) => e.dispatchEvent(new MouseEvent('click', { bubbles: true, ...o })), dir = (e) => e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 420, clientY: 320 }));
  const duas = (e) => { clica(e); clica(e); e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); };
  const menu = () => [...$('menuPasta').querySelectorAll('button')].map((b) => b.dataset.acao).join(' '), item = (a) => $('menuPasta').querySelector('[data-acao=' + a + ']').click();
  const tecla = (key, o = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
  const responde = async (sim) => { await w(80); $(sim ? 'pergSim' : 'pergNao').click(); await w(80); };
  const visivel = (id) => !!$(id) && !$(id).classList.contains('oculto');
  api.__setResposta('listarPasta', { ok: true, data: { path: '/Camera', itens: ITENS } });
  api.__setResposta('baixarItens', { ok: true, data: { novos: 3, bytes: 9 } }); api.__setResposta('apagarItens', { ok: true, data: { apagados: 2, lixo: ['c1:5', 'c1:6'] } }); api.__setResposta('moverItens', { ok: true, data: { movidos: 1 } });
  api.__setResposta('listarDestinos', { ok: true, data: ['/Camera', '/Camera/Trip', '/Music', '/Work'] });
  ok('opening screen is gone', !visivel('inicio')); M.render({ ...S, activity: [] });
  document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await w(120);
  ok('nothing chosen at first', sel() === 0 && !visivel('barraSel') && $('btSelecionar').textContent === 'Select');
  $('btSelecionar').click(); ok('Select shows the bar', visivel('barraSel') && $('selTexto').textContent === 'Select items' && $('selBaixar').disabled && $('btSelecionar').textContent === 'Done');
  clica(peca('IMG_1.jpg')); clica(peca('IMG_2.jpg')); ok('clicks choose', sel() === 2 && $('selTexto').textContent === '2 selected' && /MB/.test($('selTam').textContent) && !$('visor').open);
  clica(peca('IMG_2.jpg')); ok('second click lets go', sel() === 1);
  $('selTudo').click(); ok('Select all', sel() === ITENS.length && $('selTudo').textContent === 'Select none'); $('selTudo').click(); ok('Select none', sel() === 0 && visivel('barraSel'));
  $('btSelecionar').click(); ok('Done leaves', !visivel('barraSel'));
  clica(peca('IMG_3.jpg').querySelector('.tique')); ok('the tick on a picture chooses it', sel() === 1 && visivel('barraSel'));
  const ordem = pecas().map((b) => b.dataset.p), i0 = ordem.indexOf('/Camera/IMG_3.jpg'); clica(pecas()[Math.max(0, i0 - 4)], { shiftKey: true }); ok('Shift takes the row between: ' + sel(), sel() === Math.min(i0, 4) + 1);
  tecla('Escape'); ok('Esc lets go', sel() === 0 && !visivel('barraSel'));
  clica(peca('IMG_4.jpg'), { metaKey: true }); ok('Command-click chooses', sel() === 1); tecla('a', { metaKey: true }); ok('Command-A', sel() === ITENS.length); tecla('Escape');
  clica(peca('Trip').querySelector('.tique')); ok('folders can be chosen', sel() === 1); tecla('Escape');
  // frame drawn with the mouse
  const r1 = pecas()[1].getBoundingClientRect(), r3 = pecas()[3].getBoundingClientRect(), pt = (t, x, y, alvo) => (alvo || window).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, button: 0 }));
  pt('pointerdown', r1.left - 6, r1.bottom + 4, $('itens')); pt('pointermove', r3.left + 20, r3.top + 20); ok('drawn frame takes what it touches: ' + sel(), sel() >= 2 && !!document.querySelector('.laco')); pt('pointerup', 0, 0); ok('frame goes away', !document.querySelector('.laco') && sel() >= 2);
  pt('pointerdown', r1.left - 6, r1.bottom + 4, $('itens')); pt('pointerup', 0, 0); ok('click on empty space lets go', sel() === 0);
  // bar
  clica(peca('IMG_1.jpg'), { metaKey: true }); clica(peca('Bill.pdf'), { metaKey: true });
  await pede('Download', () => $('selBaixar').click(), 'baixarItens', (a) => a[0].length === 2 && a[0].includes('/Camera/Bill.pdf')); ok('download lets go and says so', sel() === 0 && /Downloading 3 files/.test($('toast').textContent));
  clica(peca('IMG_1.jpg'), { metaKey: true }); clica(peca('IMG_2.jpg'), { metaKey: true });
  await pede('Delete', () => $('selApagar').click(), 'apagarItens', (a) => a[0].length === 2); await w(80); ok('no question, it goes to the Bin', !$('dlgPergunta').open && sel() === 0 && /2 items moved to the Bin/.test($('toast').textContent));
  await pede('Undo', () => $('toast').querySelector('button').click(), 'voltarDoLixo', (a) => a[0].join() === 'c1:5,c1:6'); ok('and says so', $('toast').textContent === 'Put back.');
  clica(peca('Trip'), { metaKey: true });
  await pede('Move', async () => { $('selMover').click(); await w(120); ok('not into itself or where it is', [...$('destinos').children].map((b) => b.textContent).join() === 'Music,Work,New folder'); $('destinos').children[1].click(); }, 'moverItens', (a) => a[0][0] === '/Camera/Trip' && a[1] === '/Work');
  // menus
  dir(peca('IMG_5.jpg')); ok('file menu: ' + menu(), menu() === 'eye download finder select selectall rename move copy copy trash');
  await pede('menu Download', () => item('download'), 'baixarItens', (a) => a[0][0] === '/Camera/IMG_5.jpg');
  dir(peca('IMG_5.jpg')); await pede('menu Rename', async () => { item('rename'); await w(80); ok('the ending is kept apart', $('pergEntrada').value === 'IMG_5'); $('pergEntrada').value = 'Beach'; await responde(true); }, 'renomearItem', (a) => a[0] === '/Camera/IMG_5.jpg' && a[1] === 'Beach.jpg');
  dir(peca('IMG_5.jpg')); await pede('menu Delete', async () => { item('trash'); }, 'apagarItens', (a) => a[0].length === 1);
  dir(peca('Trip')); ok('folder menu: ' + menu(), menu() === 'eye download finder select selectall rename move copy copy trash'); await pede('menu Open folder', () => item('eye'), 'listarPasta', (a) => a[0] === '/Camera/Trip');
  $('btVoltar').click(); await w(80); if (!pecas().length) { document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await w(120); }
  clica(peca('IMG_1.jpg'), { metaKey: true }); clica(peca('IMG_2.jpg'), { metaKey: true }); dir(peca('IMG_1.jpg')); ok('menu for two: ' + menu(), menu() === 'download selectall move copy copy trash' && $('menuPasta').textContent.includes('2 items')); $('menuPasta').hidePopover(); tecla('Escape');
  dir($('itens')); ok('empty space menu: ' + menu(), menu() === 'upload newfolder selectall download sync finder');
  await pede('Sync inside a folder', () => $('btSincAqui').click(), 'sincronizarPastas'); await w(80); ok('sync answers and stays in the folder', visivel('telaPasta') && !$('btSincAqui').classList.contains('girando') && $('toast').textContent.length > 5);
  await pede('New folder here', async () => { item('newfolder'); await w(80); $('pergEntrada').value = 'Beach'; await responde(true); }, 'novaPastaEm', (a) => a[0] === '/Camera' && a[1] === 'Beach');
  $('btPastaMais').click(); await pede('Download this folder', () => item('download'), 'baixarItens', (a) => a[0][0] === '/Camera');
  clica(peca('IMG_1.jpg'), { metaKey: true }); await pede('Delete key', async () => { tecla('Backspace', { metaKey: true }); }, 'apagarItens');
  // list view
  document.querySelector('[data-vista=lista]').click(); await w(); clica(peca('IMG_1.jpg').querySelector('.tique')); clica(peca('Trip')); ok('choosing in the list', sel() === 2); window.__foto = 'lista';
  tecla('Escape'); document.querySelector('[data-vista=grade]').click();
  // as in Finder: a click selects, a double-click opens, and the keys
  { const nomes = () => pecas().filter((b) => b.classList.contains('sel')).map((b) => b.dataset.p.slice(8)).join(), so = (n) => nomes() === n; tecla('Escape');
    clica(peca('IMG_1.jpg')); ok('one click selects, opens nothing', so('IMG_1.jpg') && !$('visor').open && $('btSelecionar').textContent === 'Select' && !visivel('barraSel')); await w(400); ok('then the bar comes', visivel('barraSel') && $('selTexto').textContent === '1 selected');
    clica(peca('IMG_2.jpg')); ok('another click moves the selection', so('IMG_2.jpg')); clica(peca('IMG_1.jpg'), { metaKey: true }); ok('Command adds', sel() === 2); clica(peca('IMG_2.jpg')); ok('a plain click is back to one', so('IMG_2.jpg'));
    const l = pecas(); clica(l[2]); clica(l[5], { shiftKey: true }); ok('Shift takes the range', sel() === 4); clica(l[3], { shiftKey: true }); ok('and a shorter one', sel() === 2);
    clica(peca('Trip')); ok('a folder is only selected', so('Trip')); await pede('double-click opens the folder', () => duas(peca('Trip')), 'listarPasta', (a) => a[0] === '/Camera/Trip'); await w(80); $('btVoltar').click(); await w(150);
    tecla('Escape'); tecla('ArrowRight'); ok('an arrow starts at the first', so(pecas()[0].dataset.p.slice(8))); clica(peca('IMG_1.jpg')); const i = pecas().indexOf(peca('IMG_1.jpg')); tecla('ArrowRight'); ok('right goes one on', pecas()[i + 1].classList.contains('sel') && sel() === 1); tecla('ArrowLeft'); ok('left goes back', so('IMG_1.jpg'));
    const x = peca('IMG_1.jpg').getBoundingClientRect(); tecla('ArrowDown'); const y = pecas().find((b) => b.classList.contains('sel')).getBoundingClientRect(); ok('down goes one line down', y.top > x.top && Math.abs(y.left - x.left) < x.width); tecla('ArrowUp'); ok('and up again', so('IMG_1.jpg')); tecla('ArrowRight', { shiftKey: true }); ok('Shift and an arrow add', sel() === 2);
    clica(peca('Trip')); 'IMG_2'.split('').forEach((c) => tecla(c)); ok('typing finds a name: ' + nomes(), nomes().startsWith('IMG_2'));
    clica(peca('IMG_1.jpg')); tecla(' '); await w(60); ok('Space looks', $('visor').open); $('visor').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); await w(300); ok('Space again closes', !$('visor').open && so('IMG_1.jpg'));
    tecla('o', { metaKey: true }); await w(60); ok('Command-O opens', $('visor').open); $('btFecharFoto').click(); await w(80); tecla('Enter'); await w(80); ok('Return renames', $('dlgPergunta').open && $('pergEntrada').value === 'IMG_1'); $('pergNao').click(); await w(80);
    tecla('Backspace'); await w(60); ok('Backspace alone deletes nothing', !$('dlgPergunta').open); api.__limparChamadas(); tecla('Backspace', { metaKey: true }); await w(80); ok('Command-Delete moves to the Bin', api.__chamadas().some((c) => c.canal === 'apagarItens')); await w(80); tecla('Escape'); ok('Esc lets go', sel() === 0 && !visivel('barraSel'));
    $('btSelecionar').click(); clica(peca('IMG_1.jpg')); clica(peca('IMG_2.jpg')); ok('with Select, clicks add', sel() === 2); duas(peca('IMG_2.jpg')); ok('and never open', !$('visor').open); $('btSelecionar').click(); clica(peca('IMG_1.jpg').querySelector('.tique')); clica(peca('IMG_2.jpg')); ok('after a tick, clicks add', sel() === 2); tecla('Escape');
    $('btVoltar').click(); await w(100); const t = document.querySelectorAll('#pastasGrade .tile'); clica(t[0]); ok('drive page: one click selects', t[0].classList.contains('sel') && visivel('telaUnidade')); tecla('ArrowRight'); ok('arrow on the drive page', t[1].classList.contains('sel') && !t[0].classList.contains('sel')); tecla('w'); ok('typing on the drive page', document.querySelector('#pastasGrade .tile.sel').title === 'Work');
    tecla('Escape'); ok('Esc on the drive page', !document.querySelector('#pastasGrade .sel')); clica(t[0]); await pede('Command-Down opens', () => tecla('ArrowDown', { metaKey: true }), 'listarPasta', (a) => a[0] === '/Camera'); await w(120); }
  // viewer
  duas(peca('IMG_1.jpg')); await w(120); ok('viewer', $('visor').open); await pede('viewer Download', () => $('btFotoBaixar').click(), 'baixarItens', (a) => a[0][0] === '/Camera/IMG_1.jpg'); ok('message shows above the picture', $('visor').contains($('toast')));
  await pede('viewer Delete', async () => { $('btFotoApagar').click(); }, 'apagarItens'); ok('viewer waits with dots', !!$('palco').querySelector('.dots')); $('btFecharFoto').click(); await w(300); ok('message returns', !$('visor').contains($('toast')));
  // waiting
  api.__setResposta('baixarItens', () => new Promise((r) => setTimeout(() => r({ ok: true, data: { novos: 1 } }), 700)));
  clica(peca('IMG_1.jpg')); $('selBaixar').click(); await w(300); ok('a slow button shows dots', !!$('selBaixar').querySelector('.dots i') && $('selBaixar').disabled); await w(700); ok('then its name again', !$('selBaixar').querySelector('.dots'));
  M.render({ ...S, activity: [{ id: 'bx:1', type: 'salvando', name: 'Camera/a.jpg', done: 5, total: 10, cancelavel: true }, { id: 'bx:resto', type: 'salvando', name: '4 more files', done: 0, total: 10, conta: 4, cancelavel: true }] });
  ok('download line in the folder', visivel('pastaBaixa') && /Downloading 5 files/.test($('pastaBaixaTexto').textContent)); M.render({ ...S, activity: [] }); ok('finished message', $('toast').textContent.startsWith('Download finished.') && !visivel('pastaBaixa')); await pede('Show', () => $('toast').querySelector('button').click(), 'mostrarBaixado');
  { const bx = (d) => [{ id: 'bx:1', type: 'salvando', name: 'Camera/a.jpg', done: d, total: 10e6, cancelavel: true }], up = (daqui) => [{ id: 'a', type: 'enviando', name: 'IMG_9.jpg', done: 4e6, total: 1e7, daqui, cancelavel: true }, { id: 'env:2', type: 'enviando', name: 'Camera/b.jpg', done: 0, total: 3e6, daqui, cancelavel: true }];
    const bt = (q, k) => document.querySelector('[data-' + q + '="' + k + '"]'), txt = () => $('pastaEnvioTexto').textContent;
    M.render({ ...S, activity: up(true) }); ok('pause and cancel sit on the bar', visivel('pastaEnvio') && bt('pausa', 'envio').getAttribute('aria-label') === 'Pause uploads'); await pede('Pause', () => bt('pausa', 'envio').click(), 'pausarTransferencias', (a) => a[0] === 'envio' && a[1] === true);
    M.render({ ...S, pausa: { envio: true }, activity: up(true) }); ok('says it is paused', txt().startsWith('Upload paused, 2 files, ') && !!bt('pausa', 'envio').querySelector('.s-play') && $('pastaEnvio').classList.contains('parado')); await pede('Resume', () => bt('pausa', 'envio').click(), 'pausarTransferencias', (a) => a[1] === false);
    await pede('Cancel at once for files added here', () => bt('cancela', 'envio').click(), 'cancelarTudo', (a) => a[0] === 'envio'); M.render({ ...S, activity: [] }); ok('says cancelled, not finished', $('toast').textContent === 'Upload cancelled.');
    M.render({ ...S, activity: up(false) }); await pede('Cancel asks first for files from Finder', async () => { bt('cancela', 'envio').click(); await w(60); ok('the question can be refused', $('pergNao').textContent === 'Keep going'); await responde(true); }, 'cancelarTudo'); M.render({ ...S, activity: [] });
    { const f = (n, d) => Array.from({ length: n }, (_, i) => ({ id: 'env:' + i, type: 'enviando', name: 'x' + i, done: i ? 0 : d, total: 1e6, daqui: true, cancelavel: true })), cheio = () => Number($('pastaEnvioBarra').style.transform.slice(7, -1)); M.render({ ...S, activity: f(4, 5e5) }); const a = cheio(); M.render({ ...S, activity: f(3, 0) }); const c = cheio(); M.render({ ...S, activity: f(1, 5e5) }); ok('the bar only moves forward: ' + [a, c, cheio()], a === .125 && c === .25 && cheio() === .875); M.render({ ...S, activity: [] }); }
    M.render({ ...S, activity: bx(5e6) }); await pede('Pause a download', () => bt('pausa', 'baixa').click(), 'pausarTransferencias', (a) => a[0] === 'baixa' && a[1] === true); await pede('Cancel a download', () => bt('cancela', 'baixa').click(), 'cancelarTudo', (a) => a[0] === 'baixa'); M.render({ ...S, activity: [] }); ok('download cancelled', $('toast').textContent === 'Download cancelled.');
    M.render({ ...S, activity: [...up(true), ...bx(2e6)] }); document.querySelector('.envio-ver').click(); await w(400); ok('the text opens Transfers', visivel('acoesTransf') && $('btPausarTudo').textContent === 'Pause');
    await pede('Pause both', () => $('btPausarTudo').click(), 'pausarTransferencias', (a) => a[1] === true); M.render({ ...S, pausa: { envio: true, baixa: true }, activity: [...up(true), ...bx(2e6)] }); ok('rows say paused', $('btPausarTudo').textContent === 'Resume' && document.querySelector('.transfer small').textContent.startsWith('Paused, ')); await pede('Cancel all asks over 20 MB', async () => { $('btCancelarTudo').click(); await responde(true); }, 'cancelarTudo'); M.render({ ...S, activity: [] });
    document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await w(300); }
  api.__setResposta('listarPasta', { ok: true, data: { path: '/Music', itens: [] } }); $('btVoltar').click(); await w(80);
  M.render({ ...S, sync: { ...S.sync, pastasAgora: true } }); document.querySelectorAll('.tile')[4].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await w(120); ok('empty while looking: dots', visivel('pastaEspera') && !visivel('pastaVazia')); M.render(S); ok('then empty', !visivel('pastaEspera') && visivel('pastaVazia') && !visivel('btSelecionar'));
  $('btVoltar').click(); await w(80);
  // imported chats: look and download only
  api.__setResposta('listarPasta', { ok: true, data: { path: '/Telegram', itens: ITENS } }); M.render({ ...S, sync: { ...S.sync, ultimo: 1 }, stats: S.stats });
  const tg = [...document.querySelectorAll('.tile')].find((t) => t.textContent.includes('Imported') || t.textContent.includes('Telegram'));
  if (tg) { tg.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await w(120); dir(pecas()[1]); ok('imported menu: ' + menu(), menu() === 'eye download finder select selectall copy copy'); $('menuPasta').hidePopover(); clica(pecas()[1], { metaKey: true }); ok('no Delete for imported', !visivel('selApagar') && !visivel('selMover')); tecla('Escape'); $('btVoltar').click(); await w(80); }
  // drive page
  M.render({ ...S, activity: [] }); dir(document.querySelector('.tile-box')); ok('folder tile menu: ' + menu(), menu() === 'eye upload download finder rename trash');
  await pede('Remove from drive', async () => { item('trash'); await responde(true); }, 'tirarPasta', (a) => a[0] === '/Camera');
  M.render({ ...S, mounted: null }); dir(document.querySelector('.tile-box')); await pede('download while disconnected', () => { ok('disconnected menu: ' + menu(), menu() === 'eye upload download trash'); item('download'); }, 'baixarItens'); M.render({ ...S, activity: [] });
  let solta; api.__setResposta('conversas', () => new Promise((r) => { solta = r; })); document.querySelector('.nav[data-tela=sync]').click(); await w(100); ok('chat list waits with dots', !!$('listaConv').querySelector('.dots')); solta({ ok: true, data: [] }); await w(80);
  document.querySelector('.nav[data-tela=unidade]').click();
  return { falhas, n };
})()`;
protocol.registerSchemesAsPrivileged([{ scheme: 'drive', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
app.whenReady().then(async () => {
  let atraso = 0;
  const cor = (u) => { let h = 0; for (const c of u) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  protocol.handle('drive', async (r) => { if (atraso) await new Promise((f) => setTimeout(f, atraso)); return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="hsl(${cor(r.url)} 55% 58%)"/><circle cx="290" cy="90" r="38" fill="#fff" opacity=".6"/></svg>`, { headers: { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' } }); });
  const w = new BrowserWindow({ width: 1080, height: 760, show: false, webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), sandbox: false, backgroundThrottling: false } });
  const js = (c) => w.webContents.executeJavaScript(c); let erros = [];
  w.webContents.on('console-message', (e) => { if (e.level === 'error') erros.push(e.message); });
  await w.loadFile(path.join(__dirname, '../renderer/index.html')); await js(texto('PREP')); await js(texto('PREP_ITENS'));
  const r = await js(PASSOS).catch(async (e) => ({ n: 0, falhas: [`stopped after "${await js('window.__passo')}": ${e.message}`] }));
  if (saida) {
    fs.mkdirSync(saida, { recursive: true });
    const foto = async (n) => { await new Promise((f) => setTimeout(f, 650)); w.webContents.invalidate(); await new Promise((f) => setTimeout(f, 120)); fs.writeFileSync(path.join(saida, n + '.png'), (await w.webContents.capturePage()).toPNG()); };
    const abre = `api.__setResposta('listarPasta', { ok: true, data: { path: '/Camera', itens: ITENS } }); M.render({ ...S, activity: [] }); document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await new Promise((r) => setTimeout(r, 200));`;
    const cmd = `(n) => document.querySelectorAll('#itens [data-p]')[n].dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }))`;
    for (const tema of ['light', 'dark']) {
      nativeTheme.themeSource = tema;
      atraso = 0; await js(`(async () => { ${abre} [0, 1, 3, 6].forEach(${cmd}); 0 })()`); await foto(tema + '-1-selected');
      await js(`document.querySelectorAll('#itens [data-p]')[3].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 520, clientY: 330 })); 0`); await foto(tema + '-2-menu'); await js(`document.getElementById('menuPasta').hidePopover(); document.querySelector('[data-vista=lista]').click(); 0`); await foto(tema + '-3-list');
      await js(`document.querySelector('[data-vista=grade]').click(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 0`);
      await js(`document.querySelectorAll('#itens [data-p]')[2].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`); await foto(tema + '-4-viewer'); await js(`document.getElementById('btFecharFoto').click(); 0`);
      const vai = `[{ id: 'a', type: 'enviando', name: 'Camera/IMG_20261231_185052.jpg', done: 4e6, total: 1e7, daqui: true, cancelavel: true }, { id: 'env:2', type: 'enviando', name: 'Camera/VID_2.mp4', done: 0, total: 3e7, daqui: true, cancelavel: true }, { id: 'bx:1', type: 'salvando', name: 'Camera/a.jpg', done: 6e6, total: 1e7, cancelavel: true }]`;
      await js(`M.render({ ...S, pausa: { envio: false, baixa: true }, activity: ${vai} }); 0`); await foto(tema + '-6-bars'); await js(`document.querySelector('.envio-ver').click(); 0`); await foto(tema + '-7-transfers'); await js(`M.render({ ...S, activity: [] }); document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`); await new Promise((f) => setTimeout(f, 400));
      atraso = 4000; await js(`(async () => { document.getElementById('btVoltar').click(); window.ITENS = ITENS.map((i) => ({ ...i, v: i.v + 'x' })); ${abre} 0 })()`); await foto(tema + '-5-loading'); await js(`document.getElementById('btVoltar').click(); 0`); atraso = 0;
    }
    const sobra = await js('document.scrollingElement.scrollWidth - innerWidth'); if (sobra > 0) r.falhas.push('sideways scrolling ' + sobra);
  }
  for (const f of r.falhas) console.log('FAILED', f); for (const e of erros) console.log('CONSOLE', e);
  console.log(r.falhas.length || erros.length ? `${r.falhas.length + erros.length} problem(s), ${r.n} checks` : `ALL OK (${r.n} checks)`); app.exit(r.falhas.length ? 1 : 0);
});
