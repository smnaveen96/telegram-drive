// Drops real files on the real page, through the app's own bridge (preload.js), and checks what the app is asked to send.
// Run: npx electron build/verify-upload.js [folder for screenshots]
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const saida = process.argv[2] && !process.argv[2].endsWith('.js') ? process.argv[2] : process.argv[3];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soltar-')); app.setPath('userData', path.join(tmp, 'perfil'));
const foto = path.join(tmp, 'photo ü.jpg'), pasta = path.join(tmp, 'Holiday'); fs.writeFileSync(foto, 'x'); fs.mkdirSync(pasta);
const S = { status: 'montado', hasApi: true, variante: 'personal', versao: '1', user: { name: 'Asha' }, platform: 'darwin', mounted: { letter: '/x', path: '/x' }, stats: { bytes: 5e6, files: 3, dirs: 2 }, freeLetters: [], letter: 'T', cifra: {}, apiKey: {}, winfsp: true, log: [], activity: [],
  sync: { pastas: ['Camera', 'Work'].map((n) => ({ chave: n, path: '/' + n, title: n, arquivos: 2 })) } };
const pedidos = []; let mal = 0;
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) mal++; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const fonte = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  for (const [, c] of fonte.matchAll(/call\('(\w+)'\)/g)) ipcMain.handle(c, (_e, ...a) => {
    pedidos.push([c, ...a]);
    return { ok: true, data: c === 'estado' ? S : c === 'listarPasta' ? { path: a[0], itens: [{ path: a[0] + '/Trip', nome: 'Trip', tipo: 'pasta', data: 0, dentro: 1 }, { path: a[0] + '/b.pdf', nome: 'b.pdf', tipo: 'arquivo', data: 1e12, bytes: 5, v: '1' }] } : c === 'enviarArquivos' ? { novos: a[1].length, repetidos: 0, ilegiveis: 0 } : c === 'conversas' ? [] : {} };
  });
  const win = new BrowserWindow({ width: 940, height: 660, show: false, webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  const d = win.webContents.debugger; d.attach('1.3');
  const js = (c) => win.webContents.executeJavaScript(c);
  const pos = (s) => js(`(() => { const q = document.querySelector(${JSON.stringify(s)}).getBoundingClientRect(); return [q.left + q.width / 2, q.top + Math.min(q.height / 2, 200)]; })()`);
  const arrasto = async (tipo, [x, y], files) => d.sendCommand('Input.dispatchDragEvent', { type: tipo, x, y, data: { items: [], files, dragOperationsMask: 1 } });
  const foto1 = async (n) => { if (!saida) return; win.webContents.invalidate(); await espera(300); fs.writeFileSync(path.join(saida, `upload-${n}.png`), (await win.webContents.capturePage()).toPNG()); };
  const solta = async (onde, files) => { await arrasto('dragEnter', onde, files); await arrasto('dragOver', onde, files); await espera(60); await arrasto('drop', onde, files); await espera(250); };
  const envio = () => pedidos.filter((p) => p[0] === 'enviarArquivos').pop();
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html')); await espera(500);
  const visivel = (id) => js(`!!document.getElementById('${id}').offsetParent || document.getElementById('${id}').open === true`);
  let t = await pos('.tile');
  await arrasto('dragEnter', t, [foto]); await arrasto('dragOver', t, [foto]); await espera(80);
  ok('folder under the file is marked', await js(`document.querySelector('[data-pasta="/Camera"]').classList.contains('alvo') && document.getElementById('soltarTexto').textContent === 'Upload to “Camera”'`)); await foto1('over-folder');
  await arrasto('drop', t, [foto]); await espera(250);
  ok('dropped on a folder, real path arrives: ' + JSON.stringify(envio()), envio() && envio()[1] === '/Camera' && envio()[2][0] === foto);
  ok('mark is gone', await js(`!document.querySelector('.alvo') && document.getElementById('soltar').classList.contains('oculto')`));
  pedidos.length = 0; const vazio = [600, 560];
  await solta(vazio, [foto]); ok('loose file on the drive page asks for a folder', await visivel('dlgDestino') && !envio()); await foto1('choose');
  await js(`document.querySelectorAll('.destino')[1].click()`); await espera(400); ok('goes to the chosen folder', envio() && envio()[1] === '/Work' && envio()[2][0] === foto);
  pedidos.length = 0; await solta(vazio, [pasta]); ok('a whole folder keeps its name', envio() && envio()[1] === '/' && envio()[2][0] === pasta && !await visivel('dlgDestino'));
  pedidos.length = 0; await solta(vazio, [foto]); await js(`[...document.querySelectorAll('.destino')].pop().click()`); await espera(500); await js(`document.getElementById('pergEntrada').value = 'New one'; document.getElementById('pergSim').click()`); await espera(500); ok('into a new folder', envio() && envio()[1] === '/New one');
  pedidos.length = 0; await solta(vazio, [foto]); await js(`document.querySelector('#dlgDestino [data-fechar]').click()`); await espera(400); ok('cancel sends nothing', !envio());
  await js(`document.querySelector('.nav[data-tela=opcoes]').click()`); await espera(100); await solta(vazio, [foto]); ok('nothing on Settings, page stays', !envio() && !await visivel('dlgDestino') && (await js('location.href')).endsWith('index.html'));
  await js(`document.querySelector('.nav[data-tela=unidade]').click(); document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`); await espera(300); await foto1('folder');
  await solta([600, 560], [foto, pasta]); ok('inside a folder', envio() && envio()[1] === '/Camera' && envio()[2].length === 2);
  pedidos.length = 0; await solta(await pos('#itens .tile'), [foto]); ok('onto a subfolder', envio() && envio()[1] === '/Camera/Trip');
  pedidos.length = 0; await js(`document.getElementById('btEnviarAqui').click()`); await espera(100); ok('Upload button in a folder', pedidos.some((p) => p[0] === 'escolherArquivos' && p[1] === '/Camera'));
  const comEnvio = { ...S, activity: [{ id: 'a', type: 'enviando', name: 'x', done: 3e6, total: 1e7, daqui: true, cancelavel: true }, { id: 'env:resto', type: 'enviando', name: '41 more files', done: 0, total: 9e7, conta: 41, daqui: true, cancelavel: true }] };
  win.webContents.send('estado', comEnvio); await espera(400); ok('progress in the folder: ' + await js(`document.getElementById('pastaEnvioTexto').textContent`), await js(`document.getElementById('pastaEnvioTexto').textContent === 'Uploading 42 files, 97.0 MB left'`)); await foto1('progress');
  win.webContents.send('estado', S); await espera(200); ok('says when it is done', await js(`document.getElementById('toast').textContent === 'Upload finished.' && document.getElementById('pastaEnvio').classList.contains('oculto')`));
  await js(`document.getElementById('btVoltar').click()`); await espera(200); pedidos.length = 0; await js(`document.getElementById('btEnviar').click()`); await espera(300); await js(`document.querySelector('.destino').click()`); await espera(400); ok('Upload button on the drive page', pedidos.some((p) => p[0] === 'escolherArquivos' && p[1] === '/Camera'));
  nativeTheme.themeSource = 'dark'; await espera(3800); await foto1('drive-dark');
  console.log(mal ? mal + ' problem(s)' : 'ALL OK'); app.exit(mal ? 1 : 0);
}).catch((e) => { console.log('FAILED', e); app.exit(1); });
