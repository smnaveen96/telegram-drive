// The key guide against a page on this Mac that behaves like Telegram's. No real account, no real key.
// Run: npx electron build/verify-key-guide.js [folder for screenshots]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { app, BrowserWindow } = require('electron');
const { abrirGuia } = require('../src/guia-chave');
const saida = process.argv.slice(process.argv.findIndex((a) => a.endsWith('verify-key-guide.js')) + 1)[0];
const HASH = '0123456789abcdef0123456789abcdef';
let tem = false, pedido = null, quebra = false;
const pagina = (c) => `<!doctype html><meta charset=utf-8><style>body{font:16px sans-serif;padding:40px}input,button{font:inherit;padding:8px;margin:6px 0;display:block;width:90%}</style>${c}`;
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0]; let corpo = '';
  q.on('data', (d) => { corpo += d; }).on('end', () => {
    if (quebra) return q.socket.destroy();
    if (u === '/auth') return r.end(pagina(`<h2>Your Phone Number</h2><form id=my_send_form><input id=my_login_phone><button type=button id=n>Next</button></form><form id=c hidden><input id=my_password><div class=alert-slot id=e></div><button type=button id=g>Sign In</button></form>
      <script>n.onclick=()=>{my_send_form.hidden=true;c.hidden=false};g.onclick=()=>{if(my_password.value==='bad'){e.innerText='Invalid confirmation code!'}else location='/'}</script><a href="https://example.com/x">out</a>`));
    if (u === '/') return r.end(pagina('<a href="/apps">API development tools</a><a href="/delete">Delete account</a>'));
    if (u === '/apps/create') { pedido = new URLSearchParams(corpo); tem = true; r.writeHead(302, { location: '/apps' }); return r.end(); }
    if (u === '/apps' && !tem) return r.end(pagina(`<form id=app_create_form method=post action=/apps/create><input name=app_title id=app_title><input name=app_shortname><input name=app_url><label><input type=radio name=app_platform value=android>Android</label><label><input type=radio name=app_platform value=desktop>Desktop</label><div class="field err" id=er hidden><div class=hint><span class=msg>ERROR</span></div></div><button id=app_create_btn>Create application</button></form>`));
    if (u === '/apps') return r.end(pagina(`<label>App api_id:</label><b>7654321</b><br><label>App api_hash:</label><span>${HASH}</span>`));
    if (u === '/delete') { mal++; console.log('FAIL opened the delete page'); }
    r.writeHead(404); r.end();
  });
});
let mal = 0; const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) mal++; }, z = (ms) => new Promise((r) => setTimeout(r, ms));
app.on('window-all-closed', () => {});
app.whenReady().then(() => srv.listen(0, '127.0.0.1', async () => {
  const site = `http://127.0.0.1:${srv.address().port}`, erros = [];
  const nova = async (o) => { const w = abrirGuia({ pai: null, site, ...o }); w.webContents.on('console-message', (e) => { if (e.level === 'error') erros.push(e.message); }); await z(1500); return w; };
  const d = (w, c) => w.webContents.executeJavaScript(c, true), p = (w, c) => w.pagina.executeJavaScript(c, true), passo = (w) => d(w, `document.querySelector('.agora b').textContent`);
  const shot = async (w, n) => { if (!saida) return; for (const [s, c] of [['', w.webContents], ['-site', w.pagina]]) { c.invalidate(); await z(120); fs.writeFileSync(path.join(saida, `guide-${n}${s}.png`), (await c.capturePage()).toPNG()); } };
  try {
    let salvo = null, falha = 'This key was refused.';
    let w = await nova({ atual: '', entrou: false, salvar: async (id, h) => { if (falha) { const f = falha; falha = null; throw new Error(f); } salvo = [id, h]; } });
    ok('first step: ' + await passo(w), await passo(w) === 'Sign in to Telegram'); ok('number starts at +91', await p(w, 'my_login_phone.value') === '+91'); await shot(w, 1);
    await p(w, 'n.click()'); await z(900); ok('code step', await passo(w) === 'Type the code' && await d(w, `!document.getElementById('btTelegram').classList.contains('oculto')`)); await shot(w, 2);
    await p(w, `my_password.value='bad';g.click()`); await z(900); ok('Telegram’s own message is shown', (await d(w, `document.getElementById('erro').textContent`)).includes('Invalid confirmation code'));
    await p(w, `document.querySelector('a').click()`).catch(() => {}); await z(300); ok('other sites do not open inside', w.pagina.getURL().startsWith(site));
    await p(w, `my_password.value='ok';g.click()`); await z(2600); ok('finds the form by itself', await passo(w) === 'Create your key'); ok('form filled in', await p(w, `app_title.value === 'My Drive' && /^drive[a-z]{6}$/.test(document.querySelector('[name=app_shortname]').value) && document.querySelector('[value=desktop]').checked`)); await shot(w, 3);
    await p(w, 'location.href="/delete"').catch(() => {}); await z(400); ok('delete page blocked', w.pagina.getURL().endsWith('/apps'));
    await p(w, 'app_create_btn.click()'); await z(1700); ok('a refused key says so and can be tried again', (await d(w, `document.getElementById('erro').textContent`)).includes('refused') && await d(w, `!document.getElementById('btUsar').classList.contains('oculto')`));
    await d(w, `document.getElementById('btUsar').click()`); await z(500); ok('key saved without copying', salvo && salvo[0] === '7654321' && salvo[1] === HASH && pedido.get('app_title') === 'My Drive'); await shot(w, 4);
    await z(1800); ok('closes by itself', w.isDestroyed());
    salvo = null; w = await nova({ atual: '111', entrou: true, salvar: async (id) => { salvo = id; } });
    ok('website sign-in was forgotten', await passo(w) === 'Sign in to Telegram'); await p(w, `location='/'`); await z(2600);
    ok('signed in: never changes the key unasked', !salvo && (await d(w, 'document.body.innerText')).includes('signs you out')); await shot(w, 5); w.close(); await z(300);
    w = await nova({ atual: '7654321', entrou: true, salvar: async () => {} }); await p(w, `location='/'`); await z(2600); ok('same key: nothing to save', (await d(w, 'document.body.innerText')).includes('already uses this key') && await d(w, `document.getElementById('btUsar').classList.contains('oculto')`)); w.close(); await z(300);
    quebra = true; w = await nova({ entrou: false, salvar: async () => {} }); ok('no connection has a way back', await d(w, `!document.getElementById('semRede').classList.contains('oculto')`)); quebra = false; await d(w, `document.getElementById('btDeNovo').click()`); await z(1500); ok('try again works', await d(w, `document.getElementById('semRede').classList.contains('oculto')`) && await p(w, '!!window.my_login_phone')); w.close();
  } catch (e) { mal++; console.log('FAILED', e); }
  if (erros.length) { mal++; console.log('PAGE ERRORS', [...new Set(erros)].join('\n')); }
  console.log(mal ? `${mal} problem(s)` : 'ALL OK'); app.exit(mal ? 1 : 0);
}));
