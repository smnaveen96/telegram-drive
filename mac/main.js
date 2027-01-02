'use strict';
const { app, BrowserWindow, ipcMain, Tray, Menu, shell, safeStorage, nativeImage, net, dialog, Notification, protocol, powerSaveBlocker, screen, systemPreferences } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Engine } = require('./src/engine');
const { validarChave } = require('./src/telegram');
const { Galeria, podeAbrir } = require('./src/galeria');
const { abrirGuia } = require('./src/guia-chave');
const { spawn } = require('child_process');
const mac = process.platform === 'darwin';
const linux = process.platform === 'linux';
const pasta = mac || linux;
const { winfspInstalled } = require(mac ? './src/mount-mac' : linux ? './src/mount-linux' : './src/mount');
const atualizacao = require('./src/atualizacao');
const atualizarMac = require('./src/atualizar-mac');

// Pictures and videos of the drive, for the page only. Must be known before the app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: 'drive', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);

if (linux) {
  // Electron 45's Wayland backend fails to render with Vulkan enabled (black window).
  app.commandLine.appendSwitch('disable-features', 'Vulkan');
}

// The public build ships without an app key, so it keeps its own data folder: it can sit next
// to the personal build without sharing settings, login or index. This must run BEFORE the
// single-instance lock, because that lock is keyed on the userData path.
const VARIANTE = require('./package.json').variant;
if (VARIANTE === 'public') app.setPath('userData', app.getPath('userData') + '-public');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// Versão portátil: guarda tudo ao lado do .exe
const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
const dataDir = portableDir ? path.join(portableDir, 'Tele2Drive-dados') : path.join(app.getPath('userData'), 'dados');
fs.mkdirSync(dataDir, { recursive: true });
const configFile = path.join(dataDir, 'config.json');
const rcloneName = pasta ? 'rclone' : 'rclone.exe';
const rclonePath = app.isPackaged ? path.join(process.resourcesPath, 'vendor', rcloneName) : path.join(__dirname, 'vendor', rcloneName);
const iconPath = path.join(__dirname, 'assets', (mac || linux) ? 'icon.png' : 'icon.ico');
const winfspMsi = app.isPackaged ? path.join(process.resourcesPath, 'vendor', 'winfsp.msi') : path.join(__dirname, 'vendor', 'winfsp.msi');

// ---------- Config com segredos cifrados (safeStorage / DPAPI do Windows) ----------
// Login salvo à prova de falhas:
//  - segredos cifrados pelo Windows (DPAPI, só este usuário deste PC abre);
//  - se o DPAPI não estiver disponível, cifra com uma chave local (AES-256-GCM) em vez de texto puro;
//  - se a decifragem falhar uma vez, o valor original é mantido no arquivo (o login não se perde);
//  - cópia de segurança (config.json.bak) usada se o config.json corromper (ex.: queda de energia).
const SECRET_KEYS = ['apiHash', 'session', 'chaveCifra'];
const naoLidos = {}; // segredos que não consegui decifrar: preservados como estavam
// Registro em arquivo (dados\registro.log) — ajuda a entender problemas sem precisar de console.
const arqRegistro = path.join(dataDir, 'registro.log');
function registrar(line) {
  try {
    const st = fs.statSync(arqRegistro);
    if (st.size > 1024 * 1024) fs.renameSync(arqRegistro, arqRegistro + '.1');
  } catch {}
  try { fs.appendFileSync(arqRegistro, line + '\r\n'); } catch {}
}

function chaveLocal() {
  const p = path.join(dataDir, 'chave-local.bin');
  try { const k = fs.readFileSync(p); if (k.length === 32) return k; } catch {}
  const k = crypto.randomBytes(32);
  fs.writeFileSync(p, k);
  return k;
}
function cifrarSegredo(v) {
  if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(v).toString('base64');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', chaveLocal(), iv);
  const d = Buffer.concat([c.update(v, 'utf8'), c.final()]);
  return 'l1:' + Buffer.concat([iv, c.getAuthTag(), d]).toString('base64');
}
function decifrarSegredo(enc) {
  if (enc.startsWith('l1:')) {
    const b = Buffer.from(enc.slice(3), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', chaveLocal(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  }
  return safeStorage.decryptString(Buffer.from(enc, 'base64'));
}

function lerArquivoConfig() {
  for (const f of [configFile, configFile + '.bak']) {
    try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (f !== configFile) registrar('config.json unreadable: using the backup copy'); return j; }
    catch (e) { if (e.code !== 'ENOENT') registrar(`${path.basename(f)} unreadable: ${e.message}`); }
  }
  return {};
}

function loadConfig() {
  const raw = lerArquivoConfig();
  const cfg = { ...raw };
  registrar(`--- Starting v${app.getVersion()} (${app.isPackaged ? 'installed' : 'dev'}) data=${dataDir} encryption=${safeStorage.isEncryptionAvailable()}`);
  for (const k of SECRET_KEYS) {
    if (raw[k + 'Enc']) {
      try { cfg[k] = decifrarSegredo(raw[k + 'Enc']); registrar(`${k}: read (${cfg[k].length})`); }
      catch (e) { cfg[k] = ''; naoLidos[k] = raw[k + 'Enc']; registrar(`${k}: could NOT decrypt (kept in the file): ${e.message}`); }
      delete cfg[k + 'Enc'];
    } else if (raw[k]) registrar(`${k}: in plain text (will be encrypted)`);
  }
  return cfg;
}
function saveConfig(cfg) {
  const out = { ...cfg };
  for (const k of SECRET_KEYS) {
    if (out[k]) { out[k + 'Enc'] = cifrarSegredo(out[k]); delete naoLidos[k]; }
    else if (naoLidos[k]) out[k + 'Enc'] = naoLidos[k]; // não apaga o que não consegui ler
    delete out[k];
  }
  const txt = JSON.stringify(out, null, 2);
  const tmp = configFile + '.tmp';
  fs.writeFileSync(tmp, txt);
  fs.renameSync(tmp, configFile);
  try { fs.writeFileSync(configFile + '.bak', txt); } catch {}
  registrarPastaCache(cfg);
}

// Uninstall cleanup support: the NSIS uninstaller reads dados\pasta-cache.txt and only removes a
// custom cache folder that carries our marker file (so a stray path in config can't wipe a drive).
function registrarPastaCache(cfg) {
  try {
    const f = path.join(dataDir, 'pasta-cache.txt');
    const p = cfg && cfg.pastaCache ? String(cfg.pastaCache) : '';
    if (!p) { try { fs.rmSync(f, { force: true }); } catch {} return; }
    fs.mkdirSync(p, { recursive: true });
    const mk = path.join(p, '.tele2drive-cache');
    if (!fs.existsSync(mk)) fs.writeFileSync(mk, 'Tele2Drive cache folder\n');
    fs.writeFileSync(f, p); // no trailing newline: NSIS FileRead gets the whole path
  } catch { /* uninstall helper only; never break saving */ }
}

let win = null;
let tray = null;
let engine = null;
let galeria = null;
let quitting = false;
let config = {};

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

function createWindow() {
  win = new BrowserWindow({
    width: 960, height: 680, minWidth: 720, minHeight: 520,
    ...(mac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 23, y: 23 }, vibrancy: 'under-window', visualEffectState: 'followWindow' }
      : { backgroundColor: '#f5f5f7' }),
    title: 'Tele2Drive',
    icon: iconPath,
    autoHideMenuBar: true,
    show: !process.argv.includes('--oculto'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (process.env.TELEDISCO_SHOT && !app.isPackaged) { // dev only: save a screenshot and exit
    win.webContents.on('did-finish-load', () => setTimeout(async () => {
      if (process.env.TELEDISCO_SHOT_TAB) {
        await win.webContents.executeJavaScript(
          `(() => { const b = document.querySelector('.nav[data-tela="${process.env.TELEDISCO_SHOT_TAB}"]'); if (b) b.click(); })()`
        ).catch(() => {});
        await new Promise((r) => setTimeout(r, 700));
      }
      fs.writeFileSync(process.env.TELEDISCO_SHOT, (await win.webContents.capturePage()).toPNG());
      quitting = true; app.exit(0);
    }, 2500));
  }
  if (mac) {
    try {
      const num = Number((win.getMediaSourceId().match(/^window:(\d+)/) || [])[1]);
      require(app.isPackaged ? path.join(process.resourcesPath, 'vendor', 'dedos.node') : path.join(__dirname, 'vendor', 'dedos.node')).start((fase, dx, dy, w) => { if (!w || w === num) send('dedos', { fase, dx, dy }); });
    } catch (e) { registrar(`No trackpad swipe: ${e.message}`); }
  }
  win.on('focus', () => engine && engine.olharPastas());
  const cheia = () => send('telaCheia', win.isFullScreen());   // macOS hides the window buttons there
  win.on('enter-full-screen', cheia); win.on('leave-full-screen', cheia); win.webContents.on('did-finish-load', cheia);
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!config.trayHintShown && tray) {
      if (process.platform === 'win32' && tray.displayBalloon) {
        tray.displayBalloon({ title: 'Tele2Drive', content: 'Still running here in the tray. The drive stays mounted.', iconType: 'info' });
      } else if (Notification.isSupported()) {
        new Notification({ title: 'Tele2Drive', body: mac ? 'Still running in the menu bar. Your drive stays connected.' : 'Still running here in the tray. The drive stays mounted.', icon: iconPath }).show();
      }
      config.trayHintShown = true; saveConfig(config);
    }
  });
}

/**
 * Opens a folder of the drive in the file manager.
 * On the Mac this must NOT use shell.openPath: it blocks the main process while macOS inspects the
 * folder, and that folder is served by this very process, so both would wait for each other forever.
 */
function abrirNaUnidade(caminho) {
  if (!mac) return shell.openPath(caminho).then((erro) => { if (erro) throw new Error(erro); return true; });
  return new Promise((ok, falha) => {
    const p = spawn('/usr/bin/open', ['-a', 'Finder', caminho], { stdio: 'ignore' });
    p.on('error', falha);
    p.on('exit', (c) => (c ? falha(new Error('Finder could not open this folder.')) : ok(true)));
  });
}

// Dragging an empty place in the page moves the window. The page only says when: the mouse is read here, because
// the page works out its position from the window, which is moving.
let pegou = null;
ipcMain.on('moverJanela', (_e, comeco) => {
  if (!win || win.isDestroyed() || win.isFullScreen()) { pegou = null; return; }
  const m = screen.getCursorScreenPoint();
  if (comeco) { const [x, y] = win.getPosition(); pegou = { x: x - m.x, y: y - m.y }; } else if (pegou) win.setPosition(Math.round(pegou.x + m.x), Math.round(pegou.y + m.y));
});

// A double click at the top does what System Settings says it does for every window.
ipcMain.on('duploNoTopo', () => {
  if (!win || win.isDestroyed() || win.isFullScreen()) return;
  const faz = mac ? systemPreferences.getUserDefault('AppleActionOnDoubleClick', 'string') : '';
  if (faz === 'None') return;
  if (faz === 'Minimize') win.minimize(); else if (win.isMaximized()) win.unmaximize(); else win.maximize();
});

function pedirAtualizacao() { if (!win || win.isDestroyed()) return; win.show(); win.focus(); send('pedirAtualizacao'); }

/** The menu at the top of the screen. The name is written out: app.name is the lower-case one the saved login belongs to. */
function criarMenu() {
  if (!mac) return;
  const nome = 'Tele2Drive';
  app.setAboutPanelOptions({ applicationName: nome, applicationVersion: app.getVersion(), version: '' });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: nome, submenu: [
      { role: 'about', label: `About ${nome}` },
      { label: 'Check for Updates…', click: pedirAtualizacao },
      { type: 'separator' }, { role: 'services' },
      { type: 'separator' }, { role: 'hide', label: `Hide ${nome}` }, { role: 'hideOthers' }, { role: 'unhide' },
      { type: 'separator' }, { role: 'quit', label: `Quit ${nome}` },
    ] },
    { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]));
}

function updateTray(state) {
  if (!tray) return;
  const m = state && state.mounted;
  tray.setToolTip(m ? (pasta ? `Tele2Drive — ${m.path || m.letter}` : `Tele2Drive — drive ${m.letter}: mounted`) : 'Tele2Drive');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Tele2Drive', click: () => { win.show(); win.focus(); } },
    m ? { label: mac ? 'Open drive in Finder' : pasta ? 'Open Tele2Drive folder' : `Open drive ${m.letter}:`, click: () => abrirNaUnidade(pasta ? (m.path || m.letter) : `${m.letter}:\\`).catch((e) => engine.log('Could not open the drive:', e.message)) } : { label: mac ? 'Connect drive' : 'Mount drive', enabled: state && state.status === 'conectado', click: () => doMount().catch(() => {}) },
    m ? { label: mac ? 'Disconnect drive' : 'Unmount', click: () => engine.unmount() } : { type: 'separator' },
    { type: 'separator' },
    { label: 'Check for Updates…', click: pedirAtualizacao },
    { label: 'Quit', click: () => quitApp() },
  ]));
}

// ---------- WinFsp (vem junto no app): sem ele a unidade fica limitada a arquivos de 50 MB ----------
let instalandoWinfsp = null;
function instalarWinfsp() {
  if (winfspInstalled()) return Promise.resolve(true);
  if (!fs.existsSync(winfspMsi)) return Promise.resolve(false);
  if (instalandoWinfsp) return instalandoWinfsp;
  engine.log('Installing WinFsp (drive component). Confirm the Windows prompt...');
  instalandoWinfsp = new Promise((resolve) => {
    const p = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'msiexec.exe'), ['/i', winfspMsi, '/passive', '/norestart'], { windowsHide: false });
    p.on('error', () => resolve(-1));
    p.on('exit', (code) => resolve(code));
  }).then((code) => {
    const ok = winfspInstalled();
    engine.log(ok ? 'WinFsp installed: the drive has no size limit.' : `WinFsp was not installed (code ${code}). The drive will run in limited mode.`);
    instalandoWinfsp = null;
    engine._emit();
    return ok;
  });
  return instalandoWinfsp;
}

let montando = null;
function doMount(letter) {
  // One mount at a time: the tray, the UI button and the automatic mount can ask together.
  if (montando) return montando;
  montando = _doMount(letter).finally(() => { montando = null; });
  return montando;
}

async function _doMount(letter) {
  if (engine.mounter.letter) return engine.state();
  if (pasta) {
    try { return await engine.mount(letter); }
    catch (e) { engine.log('Error mounting:', e.message); throw e; }
  }
  // primeira montagem sem WinFsp: instala sozinho (uma vez; depois só pelo botão)
  if (!winfspInstalled() && !config.winfspPerguntado) {
    config.winfspPerguntado = true; saveConfig(config);
    await instalarWinfsp();
  }
  try { return await engine.mount(letter); }
  catch (e) { engine.log('Error mounting:', e.message); throw e; }
}

// No boot, rclone can take longer than the old 30 s timeout to come up. Retry a few times
// before giving up, and tell the user (tray balloon) instead of failing silently.
const AUTO_MOUNT_TENTATIVAS = 3;
async function autoMount() {
  for (let i = 1; i <= AUTO_MOUNT_TENTATIVAS; i++) {
    if (config.autoMount === false || engine.mounter.letter || engine.status === 'desconectado') return;
    try {
      await doMount();
      await engine.refreshLetters();
      return;
    } catch (e) {
      if (i === AUTO_MOUNT_TENTATIVAS) {
        engine.log(`Automatic mount failed after ${i} attempts: ${e.message}`);
        if (tray && tray.displayBalloon) {
          tray.displayBalloon({ title: 'Tele2Drive', content: pasta ? 'Could not mount the Tele2Drive folder. Open Tele2Drive and click Mount.' : `Could not mount drive ${config.letter || 'T'}:. Open Tele2Drive and click Mount.`, iconType: 'warning' });
        }
        return;
      }
      const espera = i === 1 ? 5 : 15;
      engine.log(`Mount attempt ${i} failed (${e.message}). Retrying in ${espera}s...`);
      await new Promise((r) => setTimeout(r, espera * 1000));
    }
  }
}

async function quitApp() {
  const baixando = engine && engine.baixas.total() > 0;
  const enviando = engine && engine.server && [...engine.server.active.values()].some((a) => a.type === 'enviando' || a.type === 'recebendo') || (engine && engine.envios.total() > 0);
  if (baixando && !enviando) {
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Wait', 'Quit anyway'], defaultId: 0, cancelId: 0, message: 'Files are still downloading.', detail: 'If you quit now, the files that are not finished are not saved.' });
    if (r.response === 0) return;
  }
  const busy = enviando;
  if (busy) {
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Wait', 'Quit anyway'], defaultId: 0, cancelId: 0, title: 'Upload in progress', message: 'Files are still uploading to Telegram.', detail: 'If you quit now, those uploads stop. Keep the originals and check them next time you open Tele2Drive.' });
    if (r.response === 0) return;
  }
  quitting = true;
  try { await engine.shutdown(); } catch {}
  app.quit();
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.dimzfrantic.tele2drive');
  config = loadConfig();
  registrarPastaCache(config);
  engine = new Engine({
    dataDir, rclonePath, config,
    saveConfig: (c) => { config = c; saveConfig(c); },
    log: (line) => { console.log(line); registrar(line); },
    onState: (s) => { send('estado', s); updateTray(s); },
  });
  galeria = new Galeria({ index: () => engine.index, tg: () => engine.tg, dir: () => engine._pastaMinis(), tmp: path.join(app.getPath('temp'), 'tele2drive-fotos'), lixo: () => engine.lixeira });
  protocol.handle('drive', (r) => galeria.atender(r));
  // depois de qualquer login (QR, telefone ou reconexão) monta a unidade sozinho
  engine.onLoggedIn = () => { if (config.autoMount !== false) autoMount(); };
  criarMenu();
  createWindow();
  const trayIcon = pasta ? nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')) : nativeImage.createFromPath(iconPath);
  if (mac) trayIcon.setTemplateImage(true); // one colour, follows the menu bar
  tray = new Tray(trayIcon);
  tray.on('click', () => { win.show(); win.focus(); });
  updateTray(engine.state());
  engine.refreshLetters();

  if (app.isPackaged) setTimeout(() => { for (const f of ['antiga.app', 'novo']) if (!atualizando) fs.rm(path.join(dataDir, 'atualizacao', f), { recursive: true, force: true }, () => {}); }, 60e3);   // left over from an update

  // reconecta sozinho e monta se estava configurado
  try {
    await engine.resume();
  } catch (e) { engine.log('Did not reconnect:', e.message); }
  engine.refreshLetters();
});

app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
// Mac: closing the window only hides it, so a click on the Dock icon has to bring it back.
app.on('activate', () => { if (win && !win.isDestroyed()) { win.show(); win.focus(); } });
app.on('before-quit', (e) => { if (!quitting) { e.preventDefault(); quitApp(); } });

// ---------- IPC (só invoke; o renderer não tem Node) ----------
const wrap = (fn) => async (_e, ...args) => {
  try { return { ok: true, data: await fn(...args) }; }
  catch (e) { const m = traduz(e); if (engine) engine.log('Error:', m); return { ok: false, error: m }; }
};
function traduz(e) {
  const m = e.errorMessage || e.message || String(e);
  const map = {
    PHONE_NUMBER_INVALID: 'Invalid phone number. Include the country code, e.g. +1 555 000 0000',
    PHONE_CODE_INVALID: 'Wrong code.',
    PHONE_CODE_EXPIRED: 'The code expired. Request another one.',
    PASSWORD_HASH_INVALID: 'Wrong two-step verification password.',
    API_ID_INVALID: 'This Telegram app key is not valid. Check the api_id and api_hash in Options.',
    FLOOD_WAIT: 'Too many attempts. Wait a few minutes.',
    PHONE_NUMBER_BANNED: 'This number is banned by Telegram.',
  };
  for (const k of Object.keys(map)) if (m.includes(k)) return map[k];
  return m;
}

ipcMain.handle('estado', wrap(async () => ({ ...(await engine.state()), variante: VARIANTE || 'personal', versao: app.getVersion() })));
ipcMain.handle('enviarCodigo', wrap((phone) => engine.sendCode(phone)));
ipcMain.handle('entrar', wrap((code) => engine.signIn(code)));
ipcMain.handle('senha', wrap((pw) => engine.checkPassword(pw)));
ipcMain.handle('qrIniciar', wrap(() => { engine.startQr().catch((e) => send('erro', traduz(e))); return true; }));
ipcMain.handle('qrCancelar', wrap(() => engine.cancelQr()));
ipcMain.handle('pararReconexao', wrap(() => engine.pararReconexao()));
ipcMain.handle('limparPrevias', wrap(() => engine.limparPrevias()));
ipcMain.handle('cancelarTransferencia', wrap((id) => engine.cancelarTransferencia(id)));
ipcMain.handle('pausarTransferencias', wrap((qual, sim) => { const r = engine.pausar(qual, sim); if (!sim) acordado(); return r; }));
ipcMain.handle('cancelarTudo', wrap((qual) => engine.cancelarTudo(qual)));
ipcMain.handle('descartarFalha', wrap((id) => engine.descartarFalha(id)));
ipcMain.handle('montar', wrap((letter) => doMount(letter)));
ipcMain.handle('desmontar', wrap(() => engine.unmount()));
ipcMain.handle('instalarWinfsp', wrap(async () => {
  const ok = await instalarWinfsp();
  if (!ok) throw new Error('WinFsp was not installed. Try again and click "Yes" when Windows asks for permission.');
  // estava no modo limitado: remonta no modo completo
  if (engine.mounter.letter && engine.mounter.mode !== 'rclone') { const L = engine.mounter.letter; await engine.unmount(); await doMount(L); }
  return true;
}));
ipcMain.handle('abrirUnidade', wrap(() => {
  if (!engine.mounter.letter) throw new Error('Connect the drive first.');
  return abrirNaUnidade(pasta ? (engine.mounter.mountPoint || engine.mounter.letter) : `${engine.mounter.letter}:\\`);
}));
// Opens one folder of the drive. The path comes from the page, so only real folders of the index are accepted.
ipcMain.handle('abrirPasta', wrap(async (p) => {
  const raiz = engine.mounter.letter && (pasta ? (engine.mounter.mountPoint || engine.mounter.letter) : `${engine.mounter.letter}:\\`);
  if (!raiz) throw new Error('Connect the drive first.');
  const n = engine.index.get(String(p));
  if (!n || n.type !== 'dir') throw new Error('This folder is no longer in the drive.');
  return abrirNaUnidade(path.join(raiz, ...n.path.split('/').filter(Boolean)));
}));
ipcMain.handle('listarPasta', wrap((p) => galeria.listar(p)));
/** A file of the drive in its usual app, or shown in Finder. Never through shell.openPath (see abrirNaUnidade). */
ipcMain.handle('abrirArquivo', wrap((p, mostrar) => {
  const raiz = engine.mounter.letter && (pasta ? (engine.mounter.mountPoint || engine.mounter.letter) : `${engine.mounter.letter}:\\`);
  if (!raiz) throw new Error('Connect the drive first.');
  const n = engine.index.get(String(p));
  if (!n || n.type !== 'file') throw new Error('This file is no longer in the drive.');
  const c = path.join(raiz, ...n.path.split('/').filter(Boolean));
  if (!mac) return abrirNaUnidade(mostrar || !podeAbrir(c) ? path.dirname(c) : c);
  return new Promise((ok, falha) => {
    const q = spawn('/usr/bin/open', mostrar || !podeAbrir(c) ? ['-R', c] : [c], { stdio: 'ignore' });
    q.on('error', falha);
    q.on('exit', (r) => (r ? falha(new Error('This file could not be opened.')) : ok(true)));
  });
}));
// Uploads from the window. `destino` is a folder of the drive, made if it is new.
async function enviarPara(destino, caminhos) {
  const p = String(destino || '');
  if (!p.startsWith('/')) throw new Error('Choose a folder.');
  const n = engine.index.get(p);
  if (!n && p !== '/') { if (p.split('/').length !== 2) throw new Error('This folder is no longer in the drive.'); nomeDePasta(p.slice(1)); }
  const raiz = engine.mounter.letter && (pasta ? (engine.mounter.mountPoint || engine.mounter.letter) : `${engine.mounter.letter}:\\`);
  const lista = (caminhos || []).map(String);
  if (raiz && lista.some((c) => c === raiz || c.startsWith(raiz.endsWith(path.sep) ? raiz : raiz + path.sep))) throw new Error('These files are already in the drive.');
  const r = await engine.envios.adicionar(p, lista);
  acordado();
  return r;
}
/** The Mac does not fall asleep by itself while files are on their way. */
let vigia = null;
function acordado() {
  if (vigia) return;
  const id = powerSaveBlocker.start('prevent-app-suspension');
  vigia = setInterval(() => { if ((engine.envios.total() && !(engine.server && engine.server.pausado)) || (engine.baixas.total() && !engine.baixas.pausado)) return; clearInterval(vigia); vigia = null; powerSaveBlocker.stop(id); }, 3000);
}
ipcMain.handle('enviarArquivos', wrap(enviarPara));
ipcMain.handle('escolherArquivos', wrap(async (destino) => {
  const r = await dialog.showOpenDialog(win, { title: 'Upload', buttonLabel: 'Upload', properties: mac ? ['openFile', 'openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] });
  if (r.canceled || !r.filePaths.length) return { cancelado: true };
  // With nothing selected the picker answers with the folder it is showing, so a whole folder is always asked about.
  const pastas = r.filePaths.filter((c) => { try { return fs.statSync(c).isDirectory(); } catch { return false; } });
  if (pastas.length) {
    const q = await dialog.showMessageBox(win, { type: 'question', buttons: ['Upload', 'Cancel'], defaultId: 0, cancelId: 1, message: pastas.length === 1 ? `Upload the whole folder “${path.basename(pastas[0])}”?` : `Upload ${pastas.length} whole folders?`, detail: 'Everything inside is uploaded too.' });
    if (q.response !== 0) return { cancelado: true };
  }
  return enviarPara(destino, r.filePaths);
}));
// --- files inside the window (src/itens.js, src/baixas.js) ---
ipcMain.handle('baixarItens', wrap(async (caminhos) => { const r = await engine.baixas.adicionar(caminhos, app.getPath('downloads')); acordado(); return r; }));
ipcMain.handle('mostrarBaixado', wrap(() => { if (engine.baixas.ultimo) shell.showItemInFolder(engine.baixas.ultimo); return true; }));
ipcMain.handle('listarDestinos', wrap(() => engine.itens.destinos()));
ipcMain.handle('apagarItens', wrap((caminhos) => engine.itens.apagar(caminhos)));
ipcMain.handle('listarLixo', wrap(() => galeria.listarLixo()));
ipcMain.handle('voltarDoLixo', wrap((ids) => engine.lixeira.voltar(ids)));
ipcMain.handle('apagarDoLixo', wrap((ids) => engine._serial(() => engine.lixeira.apagar(ids))));
ipcMain.handle('esvaziarLixo', wrap(() => engine._serial(() => engine.lixeira.esvaziar())));
ipcMain.handle('moverItens', wrap((caminhos, destino) => engine.itens.mover(caminhos, destino)));
ipcMain.handle('renomearItem', wrap((p, nome) => engine.itens.renomear(p, nomeDePasta(nome))));
// in line with the folder check, which would otherwise take the fresh copies for files sent by the phone
ipcMain.handle('copiarItens', wrap((caminhos, destino) => engine._serial(() => engine.itens.copiar(caminhos, destino))));
ipcMain.handle('novaPastaEm', wrap((em, nome) => engine.itens.criar(em, nomeDePasta(nome))));
ipcMain.handle('tirarPasta', wrap((p) => engine.itens.tirar(p)));
ipcMain.handle('guiaChave', wrap(() => {
  abrirGuia({
    pai: win, atual: engine.config.apiId, entrou: !!engine.config.session,
    salvar: async (id, hash) => { try { await validarChave(id, hash); await engine.setApiKey(id, hash); } catch (e) { throw new Error(traduz(e)); } send('chaveNova'); win.show(); },
  });
  return true;
}));
function nomeDePasta(nome) {
  const n = String(nome || '').trim();
  if (!n || n.length > 100 || n.startsWith('.') || /[\/\\:*?"<>|\x00-\x1f]/.test(n)) throw new Error('Use a name without / \\ : * ? " < > | and without a dot at the start.');
  if (n.toLowerCase() === 'telegram') throw new Error('The name “Telegram” is kept for imported chats.');
  return n;
}
ipcMain.handle('novaPasta', wrap(async (nome) => {
  const raiz = engine.mounter.letter && (pasta ? (engine.mounter.mountPoint || engine.mounter.letter) : `${engine.mounter.letter}:\\`);
  if (!raiz) throw new Error('Connect the drive first.');
  const n = nomeDePasta(nome);
  try { await fs.promises.mkdir(path.join(raiz, n)); }
  catch (e) { throw new Error(e.code === 'EEXIST' ? 'A folder with this name already exists.' : e.message); }
  return true;
}));
// Renamed through the drive itself, so waiting uploads, the Telegram channel and Finder all follow.
ipcMain.handle('renomearPasta', wrap(async (p, nome) => {
  const raiz = engine.mounter.letter && (pasta ? (engine.mounter.mountPoint || engine.mounter.letter) : `${engine.mounter.letter}:\\`);
  if (!raiz) throw new Error('Connect the drive first.');
  const de = engine.index.get(String(p));
  if (!de || de.type !== 'dir' || de.path.split('/').length !== 2) throw new Error('This folder is no longer in the drive.');
  const n = nomeDePasta(nome);
  if (de.path === '/' + n) return true;
  const outro = engine.index.get('/' + n);
  if (outro && outro !== de) throw new Error('A folder with this name already exists.');
  await fs.promises.rename(path.join(raiz, de.path.slice(1)), path.join(raiz, n));
  return true;
}));
ipcMain.handle('sincronizarPastas', wrap(() => engine.sincronizarPastas()));
ipcMain.handle('letras', wrap(() => engine.refreshLetters()));
ipcMain.handle('backup', wrap(() => engine.backupNow()));
ipcMain.handle('conversas', wrap(() => engine.listarConversas()));
ipcMain.handle('salvarSync', wrap((o) => engine.salvarSync(o)));
ipcMain.handle('sincronizar', wrap(() => { engine.sincronizar().catch((e) => send('erro', traduz(e))); return true; }));
ipcMain.handle('buscarMudancas', wrap(() => engine.buscarMudancas()));
ipcMain.handle('reativarPasta', wrap((k) => engine.reativarPasta(k)));
ipcMain.handle('esquecerPasta', wrap((k) => engine.esquecerPasta(k)));
ipcMain.handle('sair', wrap(async () => { await engine.logout(); }));
ipcMain.handle('abrirDados', wrap(() => shell.openPath(dataDir)));
ipcMain.handle('validarChaveApi', wrap((id, hash) => validarChave(id, hash)));
ipcMain.handle('salvarChaveApi', wrap((id, hash) => engine.setApiKey(id, hash)));
ipcMain.handle('limparChaveApi', wrap(() => engine.clearApiKey()));
const LOGIN_ITEM = { path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: ['--oculto'] };
function linuxAutostartFile() {
  const name = VARIANTE === 'public' ? 'tele2drive-public.desktop' : 'tele2drive.desktop';
  return path.join(app.getPath('appData'), 'autostart', name);
}
function getAutoStart() {
  if (linux) return fs.existsSync(linuxAutostartFile());
  return app.getLoginItemSettings(LOGIN_ITEM).openAtLogin;
}
function setAutoStart(enabled) {
  if (!linux) {
    app.setLoginItemSettings({ openAtLogin: !!enabled, ...LOGIN_ITEM });
    return;
  }
  const f = linuxAutostartFile();
  if (!enabled) {
    try { fs.unlinkSync(f); } catch {}
    return;
  }
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const execBin = process.env.APPIMAGE || process.execPath;
  const label = VARIANTE === 'public' ? 'Tele2Drive Public' : 'Tele2Drive';
  fs.writeFileSync(
    f,
    `[Desktop Entry]\nType=Application\nName=${label}\nExec="${execBin}" --oculto\nHidden=false\nNoDisplay=false\nX-GNOME-Autostart-enabled=true\n`
  );
}
ipcMain.handle('opcoes', wrap(() => ({
  autoMount: config.autoMount !== false,
  autoStart: getAutoStart(),
  cacheSizeGB: config.cacheSizeGB || 10,
  driveName: config.driveName || 'Tele2Drive',
  miniaturas: config.miniaturas !== false,
  modoEnvio: config.modoEnvio === 'cache' ? 'cache' : 'direto',
  cachePreviasMB: engine._limitePrevias(),
  pastaCache: engine._pastaCache(),
  pastaCachePadrao: !config.pastaCache,
  portable: !!portableDir,
})));
ipcMain.handle('salvarOpcoes', wrap(async (o) => {
  if ('autoMount' in o) config.autoMount = !!o.autoMount;
  const tamanhoAntes = config.cacheSizeGB || 10;
  if ('cacheSizeGB' in o) engine.setCacheSize(o.cacheSizeGB);
  // rclone reads the size only when it starts
  const tamanhoMudou = (config.cacheSizeGB || 10) !== tamanhoAntes && config.modoEnvio === 'cache' && !!engine.mounter.letter;
  if ('miniaturas' in o) engine.setMiniaturas(o.miniaturas);
  if ('autoStart' in o) setAutoStart(o.autoStart);
  const renamed = 'driveName' in o && engine.setDriveName(o.driveName);
  saveConfig(config);
  let remontar = engine.setOpcoesCache({ modoEnvio: o.modoEnvio, cachePreviasMB: o.cachePreviasMB, pastaCache: o.pastaCache });
  remontar = remontar || renamed || tamanhoMudou;
  if (remontar) {
    const ocupado = engine.server && [...engine.server.active.values()].some((a) => a.type === 'enviando');
    if (ocupado) return { remontar: 'depois' };
    const L = engine.mounter.letter;
    await engine.unmount();
    await doMount(L);
    return { remontar: 'feito' };
  }
  return true;
}));
ipcMain.handle('escolherPastaCache', wrap(async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Tele2Drive cache folder', message: 'Choose where to keep temporary files', properties: ['openDirectory', 'createDirectory'], defaultPath: engine._pastaCache() });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  if (engine.mounter.letter && (pasta ? p.startsWith(engine.mounter.mountPoint || engine.mounter.letter) : p.toUpperCase().startsWith(engine.mounter.letter + ':'))) throw new Error('The cache cannot live inside the Tele2Drive drive itself.');
  return path.join(p, 'Tele2Drive-cache');
}));
ipcMain.handle('cifraLigar', wrap((senha) => engine.ligarCifra(senha)));
ipcMain.handle('cifraDesligar', wrap(() => engine.desligarCifra()));
ipcMain.handle('cifraDesbloquear', wrap((senha) => engine.desbloquearCifra(senha)));
ipcMain.handle('cifraTrocar', wrap((atual, nova) => engine.trocarSenhaCifra(atual, nova)));

// --- update check (logic lives in src/atualizacao.js) ----------------------------------------
// Ask GitHub at most once an hour; a failed background attempt still counts as an attempt so
// a machine that is offline or rate limited does not hammer the API.
ipcMain.handle('verificarAtualizacao', wrap(async (forcar) => {
  const atual = app.getVersion();
  if (forcar || atualizacao.precisaChecar(config.atualizacao)) {
    try {
      const r = await atualizacao.buscarRelease();
      config.atualizacao = { checadoEm: Date.now(), ...r };
    } catch (e) {
      registrar(`update check failed: ${e.message}`);
      config.atualizacao = { ...(config.atualizacao || {}), checadoEm: Date.now() };
      saveConfig(config);
      if (forcar) throw e;
    }
    saveConfig(config);
  }
  const nova = atualizacao.avaliar({
    atual,
    cache: config.atualizacao,
    ignorada: forcar ? null : config.atualizacaoIgnorada,
  });
  return nova ? { disponivel: true, atual, ...nova } : { disponivel: false, atual };
}));

ipcMain.handle('ignorarAtualizacao', wrap(async (versao) => {
  if (!atualizacao.parseVersao(versao)) throw new Error('Unknown version.');
  config.atualizacaoIgnorada = String(versao);
  saveConfig(config);
  return true;
}));

/** Downloads the newer version, puts it in place of this one and opens it. */
let atualizando = null;
ipcMain.handle('instalarAtualizacao', wrap(() => atualizando || (atualizando = (async () => {
  const a = config.atualizacao || {}, versao = String(a.tag || '').replace(/^v/i, '');
  if (!mac || !app.isPackaged || !a.zip || !a.sig || atualizacao.comparar(versao, app.getVersion()) <= 0) throw new Error('There is no update to install.');
  const atual = path.resolve(process.execPath, '..', '..', '..'), pasta = path.join(dataDir, 'atualizacao');
  if (!atual.endsWith('.app') || atual.includes('/AppTranslocation/')) throw new Error('Move Tele2Drive to your Applications folder first, then update.');
  try { fs.accessSync(path.dirname(atual), fs.constants.W_OK); } catch { throw new Error('Tele2Drive can’t be replaced where it is now. Move it to your Applications folder first.'); }
  const livre = () => { if (engine.ocupado()) throw new Error('Files are still uploading or downloading. Update when they have finished.'); };
  livre();
  const nova = await atualizarMac.preparar({ pasta, versao, zip: a.zip, sig: a.sig, atual, fetch: (u, o) => net.fetch(u, o), aoAndar: (feito, total) => send('atualizando', { feito, total }) });
  livre();
  registrar(`Updating to ${versao}.`);
  quitting = true;
  try { await engine.shutdown(); } catch {}
  atualizarMac.trocar(nova, atual, pasta);
  app.quit();
  return true;
})().finally(() => { atualizando = null; }))));

ipcMain.handle('abrirAtualizacao', wrap(async () => {
  const url = (config.atualizacao && config.atualizacao.url) || '';
  // never open anything but this project's own release pages
  if (!url.startsWith(`https://github.com/${atualizacao.REPO}/releases/`)) throw new Error('No release page to open yet.');
  await shell.openExternal(url);
  return true;
}));
