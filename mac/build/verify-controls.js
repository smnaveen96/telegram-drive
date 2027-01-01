// Clicks every control of the real page (with a pretend engine) and checks what it asks the app to do.
// Also fails on sideways scrolling, clipped text and script errors.
// Run: npx electron build/verify-controls.js [folder for screenshots]
'use strict';
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, nativeTheme, protocol } = require('electron');
const saida = process.argv[2] && !process.argv[2].startsWith('-') && !process.argv[2].endsWith('.js') ? process.argv[2] : process.argv[3];

const PREP = `(async () => {
  window.M = await import('./app.js');
  window.S = { status: 'montado', hasApi: true, variante: 'personal', versao: '0.11.3', user: { name: 'Asha Rao' }, qr: null, platform: 'darwin',
    mounted: { letter: '/x', mode: 'nfs', path: '/x' }, stats: { bytes: 48211000000, files: 1284, dirs: 6 }, freeLetters: [], letter: 'T',
    miniaturas: { ligado: true, feitos: 900, total: 1284, rodando: true }, previas: { bytes: 212000000, limite: 1e9, arquivos: 900 },
    cifra: { existe: false, ligado: false, desbloqueada: false, precisaSenha: false }, apiKey: { source: 'user', apiId: '1234567', temEmbutida: true }, winfsp: true, channel: { title: 'Tele2Drive' }, log: ['[7:01:55 PM] Signed in', '[7:01:56 PM] Volume mounted'],
    activity: [
      { id: 1, type: 'enviando', name: 'Camera/VID_20261228_184210.mp4', done: 61e6, total: 148e6, cancelavel: true },
      { id: 'rc:b', type: 'enviando', name: 'Camera/IMG_20261228_184533.jpg', done: 0, total: 4.2e6, cancelavel: true },
      { id: 'falha:3', type: 'falhou', name: 'Work/Scan.pdf', done: 0, total: 9e6, error: 'The connection dropped. Copy the file again.', descartavel: true }],
    sync: { rodando: false, ultimo: Date.now() - 6e5, marcadas: 1, auto: true, modo: 'intervalo', intervaloMin: 15, horario: '03:00',
      pastas: [ ['Camera', 812], ['Family videos', 64], ['Work', 230], ['Phone backup December 2026', 178], ['Music', 0] ].map(([n, a]) => ({ chave: n, path: '/' + n, title: n, off: false, apagado: false, arquivos: a })).concat([{ chave: 'old', path: '/Old photos', title: 'Old photos', off: true, apagado: false, arquivos: 0 }]) } };
  window.api.__setEstado(S);
  window.api.__setResposta('opcoes', { ok: true, data: { autoMount: true, autoStart: false, cacheSizeGB: 5, driveName: 'Tele2Drive', miniaturas: true, modoEnvio: 'cache', cachePreviasMB: 1024, pastaCache: '/Users/asha/Library/Application Support/tele2drive/dados', pastaCachePadrao: false } });
  window.api.__setResposta('conversas', { ok: true, data: ['Saved Messages', 'Holiday group', 'Design references', 'A very long channel name that keeps going so the row has to shorten it politely before the edge', 'Recipes', 'Office', 'School', 'Invoices'].map((t, i) => ({ key: 'k' + i, title: t, kind: i === 0 ? 'salvas' : i % 2 ? 'grupo' : 'canal', ref: { type: 'channel', id: i }, on: i === 2, criador: i === 7 })).concat([{ key: 'p', title: 'Drive test', kind: 'canal', criador: true, pasta: 'dentro', ref: { type: 'channel', id: 99 } }]) });
  M.render(S);
})()`;

const PREP_ITENS = `window.ITENS = [{ path: '/Camera/Trip', nome: 'Trip', tipo: 'pasta', data: 0, dentro: 12 }]
  .concat([...Array(20)].map((_, i) => ({ nome: 'IMG_' + i + '.jpg', tipo: 'foto', data: Date.UTC(2026, i < 10 ? 11 : 10, 5 + i % 10, 12), bytes: 3e6 + i })))
  .concat([...Array(4)].map((_, i) => ({ nome: 'VID_' + i + '.mp4', tipo: 'video', data: Date.UTC(2026, 10, 3, i), bytes: 8e7 + i })))
  .concat([{ nome: 'Bill.pdf', tipo: 'arquivo', data: Date.UTC(2026, 10, 2), bytes: 2e5 }, { nome: 'Notes for the trip to the mountains.docx', tipo: 'arquivo', data: Date.UTC(2026, 10, 1), bytes: 4e4 }])
  .map((i) => ({ path: '/Camera/' + i.nome, v: '1', ...i })); 0`;
const CLICKS = `(async () => {
  const $ = (id) => document.getElementById(id), w = (ms = 40) => new Promise((r) => setTimeout(r, ms));
  const falhas = []; let n = 0;
  const pede = async (nome, acao, canal, conf) => {
    api.__limparChamadas(); await acao();
    // a hidden window delivers a sheet's close event late, so wait for the call itself (up to 2 s)
    let c; for (let i = 0; i < 50 && !c; i++) { await w(); c = api.__chamadas().find((x) => x.canal === canal); } n++;
    if (!c || (conf && !conf(c.args))) falhas.push(nome + ': ' + JSON.stringify(api.__chamadas()));
  };
  const ok = (nome, v) => { n++; window.__passo = nome; if (!v) falhas.push(nome); };
  const tela = async (t) => { document.querySelector('.nav[data-tela=' + t + ']').click(); await w(80); };
  const muda = (id, v) => { const e = $(id); if (e.type === 'checkbox') e.click(); else { e.value = v; e.dispatchEvent(new Event('change')); } };
  const responde = async (sim) => { await w(); $(sim ? 'pergSim' : 'pergNao').click(); await w(); };

  // drive
  await pede('open in Finder', () => $('btAbrir').click(), 'abrirUnidade');
  // a folder opens inside the app
  api.__setResposta('listarPasta', { ok: true, data: { path: '/Camera', itens: ITENS } });
  await pede('open folder', () => document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 'listarPasta', (a) => a[0] === '/Camera'); await w(200);
  const visivel = () => [...document.querySelectorAll('.tela')].filter((t) => !t.classList.contains('oculto')).map((t) => t.id).join();
  ok('folder shows in the app', visivel() === 'telaPasta' && $('pastaNome').textContent === 'Camera' && document.querySelector('.nav[data-tela=unidade]').classList.contains('ativo'));
  const nomes = () => [...document.querySelectorAll('#itens .foto')].map((b) => b.title);
  ok('months: ' + [...document.querySelectorAll('#itens h2')].map((h) => h.textContent), document.querySelectorAll('#itens h2').length === 2);
  ok('newest first', nomes()[0] === 'IMG_9.jpg'); ok('subfolder', $('itens').querySelector('.tile b').textContent === 'Trip');
  ok('counts', $('tipos').textContent.replace(/\\s/g, '') === 'All26Photos20Videos4Files2');
  document.querySelector('[data-tipo=video]').click(); ok('videos only', nomes().length === 4 && !$('itens').querySelector('.tile'));
  document.querySelector('[data-tipo=arquivo]').click(); await pede('a file opens in its app', () => document.querySelector('#itens .foto').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 'abrirArquivo', (a) => a[1] === false);
  document.querySelector('[data-tipo=tudo]').click(); muda('ordem', 'nome'); ok('by name: ' + nomes()[1], nomes()[0] === 'Bill.pdf' && nomes()[1] === 'IMG_0.jpg' && nomes()[3] === 'IMG_2.jpg' && !$('itens').querySelector('h2'));
  muda('ordem', 'maior'); ok('largest first', nomes()[0].startsWith('VID_'));
  document.querySelector('[data-vista=lista]').click(); ok('list view', document.querySelectorAll('.lista .row').length === 27 && JSON.parse(localStorage.getItem('galeria')).vista === 'lista'); document.querySelector('[data-vista=grade]').click(); muda('ordem', 'novos');
  document.querySelector('[data-tipo=foto]').click(); document.querySelector('#itens .foto').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await w(100); ok('viewer opens', $('visor').open && $('fotoConta').textContent === '1 of 20' && $('btAnterior').disabled);
  $('btProxima').click(); ok('next photo', $('fotoConta').textContent === '2 of 20'); $('visor').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })); ok('arrow keys', $('fotoConta').textContent === '1 of 20');
  await pede('show in Finder', () => $('btFotoFinder').click(), 'abrirArquivo', (a) => a[1] === true && a[0] === '/Camera/IMG_9.jpg');
  api.__setResposta('listarPasta', { ok: true, data: { path: '/Camera', itens: ITENS.concat([{ path: '/Camera/NEW.jpg', nome: 'NEW.jpg', tipo: 'foto', data: Date.UTC(2027, 0, 1), bytes: 1, v: 'n' }]) } });
  M.render({ ...S, stats: { ...S.stats, files: 1285 } }); await w(150); ok('a new photo appears while a picture is open', nomes()[0] === 'NEW.jpg' && $('fotoConta').textContent === '2 of 21' && $('visor').open);
  $('btFecharFoto').click(); await w(300); ok('viewer closed', !$('visor').open && !$('palco').childElementCount);
  await pede('folder in Finder', () => { $('btPastaMais').click(); document.querySelector('#menuPasta [data-acao=finder]').click(); }, 'abrirPasta', (a) => a[0] === '/Camera');
  $('btVoltar').click(); await w(); ok('back to the drive', visivel() === 'telaUnidade');
  document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await w(80); document.querySelector('.nav[data-tela=unidade]').click(); await w(); ok('Drive leads out of a folder', visivel() === 'telaUnidade');
  api.__setResposta('listarPasta', { ok: true, data: { path: '/Camera', itens: ITENS } }); M.render(S);
  await pede('new folder', async () => { $('btNovaPasta').click(); await w(); $('pergEntrada').value = 'Trips'; await responde(true); }, 'novaPasta', (a) => a[0] === 'Trips');
  api.__limparChamadas(); $('btDesmontar').click(); await w(); ok('disconnect always asks', $('dlgPergunta').open && !api.__chamadas().length);
  await responde(false); await w(300); ok('cancelled disconnect does nothing', !api.__chamadas().some((c) => c.canal === 'desmontar'));
  M.render({ ...S, activity: [] }); $('btDesmontar').click(); await w(); ok('asks with nothing uploading too', $('dlgPergunta').open); await responde(false); await w(300); M.render(S);
  // sidebar
  const lado = () => $('sidebar').getBoundingClientRect(), rz = $('resizer'); rz.setPointerCapture = () => {};
  const pt = (t, x, buttons) => rz.dispatchEvent(new PointerEvent(t, { clientX: x, button: 0, buttons, bubbles: true }));
  const arrasta = async (x, solta = true) => { pt('pointerdown', lado().right, 1); pt('pointermove', x, 1); if (solta) pt('pointerup', x, 0); await w(500); };
  const livre = () => !document.body.classList.contains('resizing') && getComputedStyle($('scroll')).cursor !== 'col-resize';
  // folder menu, rename, sync, photo
  document.querySelector('.more').click(); await w(); ok('three dots open the menu', $('menuPasta').matches(':popover-open'));
  await pede('rename', async () => { document.querySelector('#menuPasta [data-acao=rename]').click(); await w(); ok('waits for uploads', !$('dlgPergunta').open); M.render({ ...S, activity: [] });
    document.querySelector('.tile-box').dispatchEvent(new MouseEvent('contextmenu', { clientX: 400, clientY: 300, bubbles: true })); document.querySelector('#menuPasta [data-acao=rename]').click(); await w();
    ok('starts from the current name', $('pergEntrada').value === 'Camera'); $('pergEntrada').value = 'Phone camera'; await responde(true); }, 'renomearPasta', (a) => a[0] === '/Camera' && a[1] === 'Phone camera');
  api.__setResposta('sincronizarPastas', { ok: true, data: { novos: 3, arquivos: 3 } });
  {
    const puxa = async (alvo) => { api.__limparChamadas(); const p = (t, x, el) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, screenX: x, screenY: x })); p('pointerdown', 100, alvo); p('pointermove', 102, window); p('pointermove', 120, window); p('pointermove', 140, window); p('pointerup', 140, window); await w(60); return api.__chamadas().filter((c) => c.canal === 'moverJanela').map((c) => c.args[0]); };
    const r = await puxa($('telaUnidade')); ok('empty space moves the window', r.length === 2 && r[0] === true && r[1] === false);
    ok('the sidebar moves it', (await puxa($('sidebar'))).length === 2); ok('the top moves it', (await puxa($('topo'))).length === 2); ok('a menu button in the sidebar does not', (await puxa(document.querySelector('.nav'))).length === 0);
    ok('a button does not', (await puxa($('btNovaPasta'))).length === 0); ok('a folder does not', (await puxa(document.querySelector('.tile'))).length === 0);
    await pede('Check for Updates in the top menu', () => api.__pedeAtualizacao(), 'verificarAtualizacao', (a) => a[0] === true); document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  }
  await pede('sync now', () => $('btSincPastas').click(), 'sincronizarPastas'); await w(); ok('says what arrived', $('toast').textContent === '3 new files added.');
  M.render({ ...S, user: { name: 'Asha Rao', foto: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' } }); ok('real photo', !!$('avatar').querySelector('img')); M.render(S); ok('letter without a photo', $('avatar').textContent === 'A');
  const larg = () => document.querySelector('#menu .pill').getBoundingClientRect().width - document.querySelector('.nav').getBoundingClientRect().width;
  await arrasta(266); ok('highlight follows a wider sidebar: ' + larg(), Math.abs(larg()) < 1); ok('drag makes the sidebar wider: ' + lado().width, lado().width === 260);
  await arrasta(900); ok('sidebar has a widest size', lado().width === 340);
  await arrasta(150); ok('sidebar has a narrowest size', lado().width === 160);
  await arrasta(40, false); pt('pointerup', 40, 0); await w(); ok('resize pointer goes away when let go', livre()); ok('dragging far left hides it', document.body.classList.contains('sidebar-hidden') && $('sidebar').inert);
  ok('choice is remembered', JSON.parse(localStorage.getItem('lateral')).aberta === false);
  $('btSidebar').click(); await w(500); ok('button shows it again', lado().left === 6 && !$('sidebar').inert);
  dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true, ctrlKey: true })); await w(); ok('shortcut hides it', document.body.classList.contains('sidebar-hidden')); $('btSidebar').click();
  rz.dispatchEvent(new Event('dblclick')); await w(500); ok('double-click resets the width', lado().width === 200);
  pt('pointerdown', lado().right, 1); ok('resize pointer during a drag', !livre()); pt('pointermove', 230, 0); ok('released outside the window', livre());
  pt('pointerdown', lado().right, 1); dispatchEvent(new Event('blur')); ok('switching app ends a drag', livre());
  rz.dispatchEvent(new Event('dblclick')); await w(500);
  const lad = document.querySelector('.tile'); M.render({ ...S, sync: { ...S.sync, pastas: S.sync.pastas.map((p) => ({ ...p, arquivos: p.arquivos + 1 })) } });
  ok('folder tile survives an update', lad.isConnected && lad.querySelector('small').textContent === '813 files'); M.render(S);
  await pede('disconnect', async () => { $('btDesmontar').click(); await responde(true); }, 'desmontar');
  const tr = document.querySelectorAll('.transfer');
  ok('progress bar moves', /0\\.41/.test(tr[0].querySelector('i').style.transform));
  const antes = tr[0].querySelector('.btn'); M.render({ ...S, activity: S.activity.map((a) => ({ ...a, done: a.done + 1e6 })) });
  ok('cancel button survives an update', antes.isConnected);
  M.render(S);
  await pede('cancel transfer', async () => { antes.click(); await responde(true); }, 'cancelarTransferencia', (a) => a[0] === 1);
  await pede('dismiss failure', () => tr[2].querySelector('.btn').click(), 'descartarFalha');
  const fora = document.querySelectorAll('#listaFora .btn');
  await pede('forget folder', async () => { fora[0].click(); await responde(true); }, 'esquecerPasta');
  await pede('bring folder back', () => fora[1].click(), 'reativarPasta');
  M.render({ ...S, mounted: null });
  await pede('connect', () => $('btMontar').click(), 'montar');
  ok('folders still open while disconnected', !document.querySelector('.tile').disabled && !document.querySelector('.more').disabled && !$('btNovaPasta').disabled);
  M.render(S);

  // import
  await tela('sync');
  const linhas = () => document.querySelectorAll('#listaConv .row').length, filtra = async (f) => { document.querySelector('[data-filtro=' + f + ']').click(); await w(); };
  ok('starts with what you created', linhas() === 3 && document.querySelector('#listaConv .row').textContent.includes('In your drive') && !document.querySelector('#listaConv .row').querySelector('.check') && document.querySelector('[data-filtro=meus]').classList.contains('ativo'));
  $('filtroConv').value = 'holi'; $('filtroConv').dispatchEvent(new Event('input')); ok('offers all chats', linhas() === 0 && !!document.querySelector('#listaConv .btn'));
  document.querySelector('#listaConv .btn').click(); ok('looks in all chats', linhas() === 1); $('filtroConv').value = ''; $('filtroConv').dispatchEvent(new Event('input'));
  await filtra('grupos'); ok('groups only: ' + linhas(), linhas() === 4); await filtra('canais'); ok('channels only: ' + linhas(), linhas() === 4);
  await filtra('todos'); ok('chats listed', linhas() === 9); ok('filter is remembered', localStorage.getItem('filtro') === 'todos');
  ok('no import bar before a choice', $('barraEscolha').classList.contains('oculto'));
  await pede('check now', () => $('btSincronizar').click(), 'sincronizar');
  await pede('interval', () => muda('syncFreq', '60'), 'salvarSync', (a) => a[0].intervaloMin === 60 && a[0].auto === true && a[0].modo === 'intervalo');
  await pede('daily', () => muda('syncFreq', 'horario'), 'salvarSync', (a) => a[0].modo === 'horario' && a[0].horario === '03:00');
  ok('time shown', !$('syncHorario').classList.contains('oculto'));
  await pede('time', () => muda('syncHorario', '21:30'), 'salvarSync', (a) => a[0].horario === '21:30');
  await pede('only when asked', () => muda('syncFreq', 'off'), 'salvarSync', (a) => a[0].auto === false);
  $('filtroConv').value = 'holi'; $('filtroConv').dispatchEvent(new Event('input'));
  ok('search', document.querySelectorAll('#listaConv .row').length === 1);
  api.__limparChamadas(); document.querySelector('#listaConv .check').click(); await w();
  ok('ticking alone sends nothing', api.__chamadas().length === 0 && !$('barraEscolha').classList.contains('oculto'));
  $('btDesfazerConv').click(); ok('cancel choice', $('barraEscolha').classList.contains('oculto') && !document.querySelector('#listaConv .check').checked);
  document.querySelector('#listaConv .check').click();
  await pede('import', () => $('btSalvarConv').click(), 'sincronizar');
  ok('drive folders are never sent for import', api.__chamadas().every((c) => c.canal !== 'salvarSync' || c.args[0].conversas.length === 8));
  ok('import saved the choice', api.__chamadas().some((c) => c.canal === 'salvarSync' && c.args[0].conversas.filter((x) => x.on).length === 2));
  document.querySelector('#listaConv .check').click();
  await pede('stop importing', () => $('btSalvarConv').click(), 'salvarSync', (a) => a[0].conversas.filter((x) => x.on).length === 1);
  ok('stopping does not import', !api.__chamadas().some((c) => c.canal === 'sincronizar'));
  $('filtroConv').value = ''; $('filtroConv').dispatchEvent(new Event('input'));

  ok('account is in Settings', !$('sidebar').textContent.includes('Asha') && $('telaOpcoes').textContent.includes('Asha Rao'));
  // settings: one change saves exactly one thing
  await tela('opcoes');
  const so = (k, v) => (a) => Object.keys(a[0]).length === 1 && a[0][k] === v;
  await pede('auto connect', () => muda('optAutoMount'), 'salvarOpcoes', so('autoMount', false));
  await pede('open at login', () => muda('optAutoStart'), 'salvarOpcoes', so('autoStart', true));
  await pede('previews', () => muda('optMiniaturas'), 'salvarOpcoes', so('miniaturas', false));
  await pede('upload mode', () => muda('optModo', 'direto'), 'salvarOpcoes', so('modoEnvio', 'direto'));
  await pede('upload space', () => muda('optCache', '20'), 'salvarOpcoes', so('cacheSizeGB', 20));
  await pede('preview size', () => muda('optPrevias', '512'), 'salvarOpcoes', so('cachePreviasMB', 512));
  await pede('clear previews', () => $('btLimparPrevias').click(), 'limparPrevias');
  api.__setResposta('escolherPastaCache', { ok: true, data: '/Volumes/X/Tele2Drive-cache' });
  await pede('change location', () => $('btPastaCache').click(), 'salvarOpcoes', so('pastaCache', '/Volumes/X/Tele2Drive-cache'));
  api.__setResposta('escolherPastaCache', { ok: true, data: null });
  api.__limparChamadas(); $('btPastaCache').click(); await w(); ok('cancelled picker saves nothing', !api.__chamadas().some((c) => c.canal === 'salvarOpcoes'));
  await pede('reset location', () => $('btPastaPadrao').click(), 'salvarOpcoes', so('pastaCache', ''));
  $('btCifraNova').click(); $('cifraSenha1').value = 'abc'; api.__limparChamadas(); $('btCifraLigar').click(); await w();
  ok('short password refused in the sheet', !api.__chamadas().length && $('dlgCifraNova').open && !$('dlgCifraNova').querySelector('.error').classList.contains('oculto'));
  $('cifraSenha1').value = $('cifraSenha2').value = 'test-only-1';
  await pede('turn on encryption', () => $('btCifraLigar').click(), 'cifraLigar'); await w(1200); ok('sheet closed and cleared', !$('dlgCifraNova').open && !$('cifraSenha1').value);
  M.render({ ...S, cifra: { existe: true, precisaSenha: true } });
  $('btCifraAbrir').click(); $('cifraSenhaDesbloq').value = 'x'; await pede('unlock', () => $('btCifraDesbloq').click(), 'cifraDesbloquear');
  M.render({ ...S, cifra: { existe: true, desbloqueada: true, ligado: true } });
  await pede('encrypt new uploads off', () => muda('optCifrar'), 'cifraDesligar');
  $('btCifraMudar').click(); $('cifraAtual').value = 'a'; $('cifraNova1').value = $('cifraNova2').value = 'test-only-2';
  await pede('change password', () => $('btCifraTrocar').click(), 'cifraTrocar');
  M.render(S);
  await pede('other computers', () => $('btBuscar').click(), 'buscarMudancas');
  await pede('back up', () => $('btBackup').click(), 'backup');
  await pede('data folder', () => $('btDados').click(), 'abrirDados');
  await pede('updates', () => $('btChecarAtualizacao').click(), 'verificarAtualizacao', (a) => a[0] === true);
  $('btLog').click(); ok('log opens', $('dlgLog').open && $('log').textContent.includes('Signed in')); $('dlgLog').close();
  await pede('built-in key', async () => { $('btLimparChave').click(); await responde(true); }, 'limparChaveApi');
  document.querySelector('.cor[data-cor=verde]').click(); ok('theme colour changes and is remembered', getComputedStyle(document.querySelector('#menu .pill')).backgroundColor === 'rgb(28, 125, 67)' && localStorage.getItem('cor') === 'verde' && document.querySelector('.cor[data-cor=verde]').getAttribute('aria-checked') === 'true'); document.querySelector('.cor[data-cor=azul]').click();
  $('btMudarChave').click(); await pede('guided key', () => $('btGuiaChave').click(), 'guiaChave'); await w(300);
  $('btMudarChave').click(); $('apiId').value = '1'; $('apiHash').value = 'x';
  await pede('change key', () => $('btSalvarChave').click(), 'salvarChaveApi');
  api.__limparChamadas(); $('btSair').click(); await responde(false); ok('cancelled sign out does nothing', !api.__chamadas().some((c) => c.canal === 'sair'));
  await pede('sign out', async () => { $('btSair').click(); await responde(true); }, 'sair');

  // sign in by phone
  const fora2 = { ...S, status: 'desconectado', user: null, mounted: null, activity: [] };
  M.render(fora2); document.querySelector('.aba[data-aba=tel]').click();
  ok('phone starts at +91', $('tel').value === '+91 ');
  api.__limparChamadas(); $('btCodigo').click(); await w(); ok('incomplete number refused', !api.__chamadas().some((c) => c.canal === 'enviarCodigo'));
  $('tel').value = '+91 98765 43210'; await pede('send code', () => $('btCodigo').click(), 'enviarCodigo');
  M.render({ ...fora2, status: 'aguardando-codigo' }); await pede('enter code', () => $('btEntrar').click(), 'entrar');
  M.render({ ...fora2, status: 'aguardando-senha' }); await pede('two-step password', () => $('btSenha').click(), 'senha');
  M.render({ ...fora2, status: 'reconectando' }); await pede('other account', () => $('btOutraConta').click(), 'pararReconexao');
  document.querySelector('.aba[data-aba=qr]').click();
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  return { n, falhas };
})()`;

const LAYOUT = `(() => {
  const r = [], vw = innerWidth;
  const s = document.getElementById('scroll'); if (s.scrollWidth > s.clientWidth) r.push('sideways scroll');
  for (const e of document.querySelectorAll('button, select, input, h1, h2, b, small, p')) {
    const b = e.getBoundingClientRect(); if (!b.width || !e.checkVisibility({ visibilityProperty: true })) continue;
    if (b.right > vw + 1 || b.left < -1) r.push('off window: ' + (e.id || e.textContent.slice(0, 30)));
    if (e.matches('button, select') && e.scrollWidth > e.clientWidth + 1) r.push('clipped: ' + (e.id || e.textContent.slice(0, 30)));
  }
  return r;
})()`;

// pretend pictures: a different sky for each name
protocol.registerSchemesAsPrivileged([{ scheme: 'drive', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);
const foto = (r) => { const h = [...r.url].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7), v = /VID/.test(r.url); return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="${v ? 640 : 480}" height="${v ? 360 : 640}"><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${h} 60% 70%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360} 55% 40%)"/></linearGradient><rect width="100%" height="100%" fill="url(#g)"/><circle cx="60%" cy="35%" r="60" fill="#fff" opacity=".7"/></svg>`, { headers: { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' } }); };
if (process.env.PARTE) app.setPath('userData', path.join(require('os').tmpdir(), 't2d-verify-' + process.env.PARTE));
app.commandLine.appendSwitch('force-prefers-reduced-motion'); // still pictures
app.whenReady().then(async () => {
  protocol.handle('drive', (r) => foto(r));
  const win = new BrowserWindow({ show: false, width: 940, height: 660, transparent: false, backgroundColor: '#8a93a8', webPreferences: { preload: path.join(__dirname, 'stub-preload.js'), contextIsolation: true, backgroundThrottling: false } });
  const erros = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') erros.push(e.message); });
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const pagina = path.join(__dirname, '..', 'renderer', 'index.html');
  let mal = 0;
  try {
    await win.loadFile(pagina); await js('localStorage.clear()'); await win.loadFile(pagina); await js(PREP); await js(PREP_ITENS);
    if (!Number(process.env.PARTE)) {
      const r = await js(CLICKS);
      console.log(`${r.n - r.falhas.length} of ${r.n} control checks passed`);
      r.falhas.forEach((f) => console.log('FAIL', f)); mal += r.falhas.length;
    }

    const cenas = {
      drive: `document.querySelector('.nav[data-tela=unidade]').click()`,
      'drive-empty': `document.querySelector('.nav[data-tela=unidade]').click(); M.render({ ...S, activity: [], stats: { files: 0, bytes: 0 }, sync: { pastas: [] } })`,
      folder: `api.__setResposta('listarPasta', { ok: true, data: { path: '/Camera', itens: ITENS } }); document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`,
      'folder-list': `localStorage.setItem('galeria', '{"vista":"lista"}'); api.__setResposta('listarPasta', { ok: true, data: { path: '/Camera', itens: ITENS } }); document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); setTimeout(() => document.querySelector('[data-vista=lista]').click(), 200)`,
      green: `document.querySelector('.cor[data-cor=verde]').click()`, purple: `document.querySelector('.cor[data-cor=roxo]').click(); document.querySelector('.nav[data-tela=opcoes]').click()`,
      'no-sidebar': `document.getElementById('btSidebar').click()`,
      import: `document.querySelector('.nav[data-tela=sync]').click(); setTimeout(() => document.querySelectorAll('.check')[1].click(), 100)`,
      'scrolled-no-sidebar': `document.getElementById('btSidebar').click(); document.querySelector('.nav[data-tela=opcoes]').click(); setTimeout(() => { scroll.scrollTop = 300; }, 100)`,
      settings: `document.querySelector('.nav[data-tela=opcoes]').click()`,
      'settings-end': `document.querySelector('.nav[data-tela=opcoes]').click(); setTimeout(() => { scroll.scrollTop = 9999; }, 100)`,
      sheet: `document.querySelector('.nav[data-tela=opcoes]').click(); document.getElementById('btCifraNova').click()`,
      signin: `M.render({ ...S, status: 'aguardando-qr', user: null })`,
      phone: `M.render({ ...S, status: 'desconectado', user: null }); document.querySelector('.aba[data-aba=tel]').click()`,
      key: `M.render({ ...S, status: 'desconectado', user: null, hasApi: false })`,
    };
    // PARTE=0..3 looks at one window size only, so the four can run side by side
    const tamanhos = [[940, 660, 'light'], [940, 660, 'dark'], [720, 520, 'light'], [1500, 950, 'light']];
    for (const [w, h, tema] of process.env.PARTE ? [tamanhos[process.env.PARTE]] : tamanhos) {
      nativeTheme.themeSource = tema; win.setContentSize(w, h);
      for (const [nome, c] of Object.entries(cenas)) {
        await win.loadFile(pagina); await js('localStorage.clear()'); await win.loadFile(pagina); await js(PREP); await js(PREP_ITENS); await js(`{ const scroll = document.getElementById('scroll'); ${c}; } 0`);
        await new Promise((ok) => setTimeout(ok, 380));
        const l = await js(LAYOUT); if (l.length) { mal += l.length; console.log(`LAYOUT ${nome} ${w} ${tema}:`, l.join('; ')); }
        win.webContents.invalidate(); await new Promise((ok) => setTimeout(ok, 120));
        if (saida) fs.writeFileSync(path.join(saida, `${nome}-${w}-${tema}.png`), (await win.webContents.capturePage()).toPNG());
      }
    }
  } catch (e) { mal++; console.log("FAILED after", await js("window.__passo").catch(() => ""), e.message, erros.join('\n')); }
  if (erros.length) { mal++; console.log('PAGE ERRORS', [...new Set(erros)].join('\n')); }
  console.log(mal ? `${mal} problem(s)` : 'ALL OK');
  app.exit(mal ? 1 : 0);
});
