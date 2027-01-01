'use strict';
// Getting a Telegram key: the steps on the left, Telegram's own website on the right. The key is read from the page, nothing to copy.
const { BrowserWindow, WebContentsView, ipcMain, shell } = require('electron');
const path = require('path');

// What is read: which step the page is at, Telegram's own error line, and the finished key. Never the number or the code typed in.
const LER = `(() => {
  const $ = (s) => document.querySelector(s), seen = (e) => !!e && e.getClientRects().length > 0, on = location.pathname;
  const wrong = [...document.querySelectorAll('.alert-slot, .field.err .hint .msg, .alert-danger')].filter(seen).map((e) => e.innerText.trim()).find(Boolean) || '';
  const make = $('#app_create_form');
  let step = seen($('#my_password')) ? 'code' : seen($('#my_login_phone')) ? 'phone' : make ? 'create' : '', id = '', hash = '';
  const dial = $('#my_login_code'), number = $('#my_login_phone');
  if (step === 'phone' && !number.dataset.t2d) {
    number.dataset.t2d = 1;
    if (dial) { if (dial.value.trim() === '+1' && !number.value) { dial.value = '+91'; dial.dispatchEvent(new Event('input', { bubbles: true })); } }
    else if (!number.value) number.value = '+91';
    number.focus();
  }
  if (make) {
    const put = (name, text) => { const f = make.querySelector('[name=' + name + ']'); if (f && !f.value && !f.dataset.t2d) { f.dataset.t2d = 1; f.value = text; f.dispatchEvent(new Event('input', { bubbles: true })); return true; } };
    const fresh = put('app_title', 'My Drive');
    put('app_shortname', 'drive' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'abcdefghijkmnpqrstuvwxyz'[n % 24]).join(''));
    if (fresh) { const d = [...make.querySelectorAll('input[type=radio]')].find((r) => /desktop/i.test(r.value + ' ' + (r.closest('label') || r).textContent)); if (d && !d.checked) d.click(); }
    const go = $('#app_create_btn') || make.querySelector('button[type=submit]');
    if (fresh && go) go.scrollIntoView({ block: 'center' });
  } else if (/^\\/apps/.test(on)) {
    const own = $('#api_hash_value'), kept = [own, ...document.querySelectorAll('[data-copy], [data-value]')].filter(Boolean).flatMap((e) => [e.dataset.copy, e.dataset.value]).filter(Boolean), text = document.body.innerText;
    hash = kept.find((v) => /^[0-9a-f]{32}$/i.test(v)) || (text.match(/(?<![0-9a-z])[0-9a-f]{32}(?![0-9a-z])/i) || [''])[0];
    id = (text.match(/app api_id\\s*:?\\s*(\\d{4,12})(?!\\d)/i) || text.match(/api_id\\D{0,40}?(\\d{4,12})(?!\\d)/i) || [])[1] || kept.find((v) => /^\\d{4,12}$/.test(v)) || '';
  }
  const lead = step || hash ? '' : [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).find((h) => on === '/' ? h === '/apps' : /^\\/apps\\/new/.test(h)) || '';
  return { step, wrong, id, hash: hash.toLowerCase(), lead, at: !step && /^\\/apps/.test(on) ? 'key' : '' };
})()`;

let aberta = null;

/**
 * @param {object} o
 * @param {BrowserWindow} o.pai
 * @param {string} [o.atual]      api_id in use now
 * @param {boolean} o.entrou      signed in: changing the key signs out, so it always asks
 * @param {(id:string, hash:string)=>Promise<void>} o.salvar
 * @param {string} [o.site]       tests only
 */
function abrirGuia({ pai, atual, entrou, salvar, site = 'https://my.telegram.org' }) {
  if (aberta && !aberta.isDestroyed()) { aberta.show(); aberta.focus(); return aberta; }
  const mac = process.platform === 'darwin';
  const [pw, ph] = pai ? pai.getSize() : [1000, 700], [px, py] = pai ? pai.getPosition() : [100, 100];
  const w = aberta = new BrowserWindow({
    width: 1000, height: 680, x: Math.max(0, Math.round(px + (pw - 1000) / 2)), y: Math.max(30, Math.round(py + (ph - 680) / 2)), minWidth: 820, minHeight: 600,
    title: 'Get your Telegram key', autoHideMenuBar: true,
    ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 23, y: 23 }, vibrancy: 'under-window' } : { backgroundColor: '#f5f5f7' }),
    webPreferences: { preload: path.join(__dirname, 'preload-chave.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // no "persist:": the sign-in on the website is forgotten when this window closes
  const v = new WebContentsView({ webPreferences: { partition: `guia-${Date.now()}`, contextIsolation: true, nodeIntegration: false, sandbox: true } });
  v.setBackgroundColor('#ffffff'); v.setBorderRadius(14); w.contentView.addChildView(v);
  const encaixar = () => { const [a, b] = w.getContentSize(), l = Math.round(a / 2); v.setBounds({ x: l, y: 46, width: a - l - 14, height: b - 60 }); };
  encaixar(); w.on('resize', encaixar);

  const s = { fase: 'phone', erro: '', semRede: false, carregando: true, demora: false, escondida: false, tinha: false, entrou: !!entrou, mesma: false };
  let chave = null, criou = false, guiado = 0, vazio = 0, desde = 0, lendo = false;
  const manda = () => { if (!w.isDestroyed()) w.webContents.send('guia', { ...s }); };
  const pagina = v.webContents, casa = new URL(site);
  const permitida = (u) => { try { const x = new URL(u); return x.origin === casa.origin && (x.pathname === '/' || /^\/(auth|apps)(\/|$)/.test(x.pathname)); } catch { return false; } };
  const fora = (u) => { try { const x = new URL(u); if (x.protocol === 'https:' && x.host !== casa.host) shell.openExternal(u); } catch { /* not a link */ } };
  pagina.session.setPermissionRequestHandler((_w, _p, ok) => ok(false));
  pagina.setWindowOpenHandler(({ url }) => { fora(url); return { action: 'deny' }; });
  pagina.on('will-navigate', (e) => { if (!permitida(e.url)) { e.preventDefault(); fora(e.url); } });
  pagina.on('will-redirect', (e) => { if (e.isMainFrame && !permitida(e.url)) e.preventDefault(); });
  pagina.on('did-start-loading', () => { s.carregando = true; manda(); });
  pagina.on('did-stop-loading', () => { s.carregando = false; manda(); });
  let falhou = false;   // the page of the error itself also counts as "finished"
  pagina.on('did-finish-load', () => { if (falhou) return; s.semRede = false; v.setVisible(true); manda(); });
  pagina.on('did-fail-load', (_e, codigo, _t, _u, principal) => { if (principal && codigo !== -3) { falhou = true; s.semRede = true; v.setVisible(false); manda(); } });
  const inicio = () => { falhou = false; s.semRede = false; pagina.loadURL(`${site}/auth?to=apps`).catch(() => {}); };

  async function guardar() {
    if (!chave || s.fase === 'saving' || s.fase === 'saved') return;
    s.fase = 'saving'; s.erro = ''; manda();
    try {
      await salvar(chave.id, chave.hash);
      s.fase = 'saved'; v.setVisible(false); manda();
      setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 1800);
    } catch (e) { s.fase = 'found'; criou = false; s.erro = e.errorMessage || e.message; manda(); }
  }
  async function olhar() {
    if (lendo || w.isDestroyed() || pagina.isLoading() || s.fase === 'saving' || s.fase === 'saved') return;
    lendo = true;
    try {
      const p = await pagina.executeJavaScriptInIsolatedWorld(999, [{ code: LER }]);
      if (!p || s.fase === 'saving' || s.fase === 'saved') return;
      const antes = JSON.stringify(s);
      if (s.fase !== 'found') s.erro = p.wrong;
      if (p.step && s.fase !== p.step) { s.fase = p.step; desde = Date.now(); }
      if (p.step === 'create') criou = true;
      s.demora = s.fase === 'create' && (!!p.wrong || Date.now() - desde > 25000);
      if (p.id && p.hash.length === 32) {
        chave = { id: p.id, hash: p.hash }; s.escondida = false; s.mesma = String(atual || '') === p.id;
        // A key made just now is saved at once. One that was there already waits for the button.
        if (criou && !s.entrou) { guardar(); return; }
        s.tinha = !criou; s.fase = 'found';
      } else if (p.lead && guiado < 4) { guiado++; pagina.loadURL(new URL(p.lead, site).href).catch(() => {}); }
      else { vazio = p.at === 'key' ? vazio + 1 : 0; s.escondida = vazio > 5; }
      if (JSON.stringify(s) !== antes) manda();
    } catch { /* the page is changing */ } finally { lendo = false; }
  }
  const relogio = setInterval(olhar, 600);
  const pedido = (e, o) => {
    if (w.isDestroyed() || e.sender !== w.webContents) return;
    if (o === 'pronta') manda(); if (o === 'guardar') guardar(); if (o === 'denovo') inicio(); if (o === 'fechar') w.close();
    if (o === 'telegram') shell.openExternal('tg://resolve?phone=42777').catch(() => {});   // the chat Telegram sends its codes in
  };
  ipcMain.on('guia-fazer', pedido);
  w.on('closed', () => { clearInterval(relogio); ipcMain.off('guia-fazer', pedido); if (!pagina.isDestroyed()) pagina.close(); aberta = null; });
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.loadFile(path.join(__dirname, '..', 'renderer', 'chave.html'));
  inicio();
  w.pagina = pagina;
  return w;
}

module.exports = { abrirGuia };
