// Back and forward, the trackpad swipe, the folder path, copy, paste, dragging, cancel questions and the update pop-up.
// Run: npx electron build/verify-move.js [folder for screenshots]
'use strict';
const fs = require('fs'), path = require('path');
const { app, BrowserWindow, nativeTheme, protocol } = require('electron');
const saida = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));
const fonte = fs.readFileSync(path.join(__dirname, 'verify-controls.js'), 'utf8');
const texto = (n) => eval(fonte.match(new RegExp('const ' + n + ' = (`[^]*?`);'))[1]);
const PASSOS = `(async () => {
  const $ = (id) => document.getElementById(id), w = (ms = 40) => new Promise((r) => setTimeout(r, ms)), falhas = window.__falhas = []; let n = 0;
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
  const ARV = { '/Camera': ITENS, '/Camera/Trip': [{ path: '/Camera/Trip/Day 1', nome: 'Day 1', tipo: 'pasta', data: 0, dentro: 1 }, { ...ITENS.find((i) => i.nome === 'IMG_1.jpg'), path: '/Camera/Trip/x.jpg', nome: 'x.jpg' }], '/Camera/Trip/Day 1': [], '/Music': [] };
  api.__setResposta('listarPasta', (p) => ARV[p] ? { ok: true, data: { path: p, itens: ARV[p] } } : { ok: false, error: 'This folder is gone.' });
  api.__setResposta('listarDestinos', { ok: true, data: ['/Camera', '/Camera/Trip', '/Music', '/Work'] });
  api.__setResposta('moverItens', { ok: true, data: { movidos: 1, de: [['/Camera/IMG_1.jpg', '/Camera/Trip/IMG_1.jpg']] } }); api.__setResposta('copiarItens', { ok: true, data: { copiados: 1 } });
  M.render({ ...S, activity: [] });
  const abreGrade = (i = 0) => duas(document.querySelectorAll('#pastasGrade .tile')[i]), nome = () => visivel('telaPasta') ? $('pastaNome').textContent : visivel('telaUnidade') ? 'Drive' : 'other', path = () => [...$('trilho').querySelectorAll('button')].map((b) => b.textContent).join('/');
  const at = (p) => pecas().find((b) => b.dataset.p === p);
  // path and history
  abreGrade(); await w(120); ok('path in a main folder', path() === 'Drive' && nome() === 'Camera' && $('btAvancar').disabled);
  duas(at('/Camera/Trip')); await w(120); ok('path one deeper: ' + path(), path() === 'Drive/Camera' && nome() === 'Trip'); duas(at('/Camera/Trip/Day 1')); await w(120); ok('path two deeper', path() === 'Drive/Camera/Trip');
  $('btVoltar').click(); await w(120); ok('back', nome() === 'Trip' && !$('btAvancar').disabled); $('btAvancar').click(); await w(120); ok('forward', nome() === 'Day 1' && $('btAvancar').disabled);
  tecla('[', { metaKey: true }); await w(120); tecla('[', { metaKey: true }); await w(120); ok('Command-[ twice', nome() === 'Camera'); tecla(']', { metaKey: true }); await w(120); ok('Command-]', nome() === 'Trip');
  [...$('trilho').querySelectorAll('button')][1].click(); await w(120); ok('a click on the path', nome() === 'Camera' && $('btAvancar').disabled); dispatchEvent(new MouseEvent('mouseup', { button: 3 })); await w(120); ok('mouse back button', nome() === 'Trip'); dispatchEvent(new MouseEvent('mouseup', { button: 4 })); await w(120); ok('mouse forward button', nome() === 'Camera');
  tecla('ArrowUp', { metaKey: true }); await w(120); ok('Command-Up goes up', nome() === 'Drive'); document.querySelector('.nav[data-tela=opcoes]').click(); await w(60); ok('other page', nome() === 'other'); tecla('[', { metaKey: true }); await w(120); ok('back from Settings', nome() === 'Drive'); tecla('[', { metaKey: true }); await w(150); ok('and into the folder again', nome() === 'Camera');
  $('scroll').scrollTop = 90; await w(60); const y = $('scroll').scrollTop; duas(at('/Camera/Trip')); await w(150); $('btVoltar').click(); await w(150); ok('comes back where it was left: ' + y + ' ' + $('scroll').scrollTop, y > 0 && Math.abs($('scroll').scrollTop - y) < 2);
  // swipe: 1 began, 4 moved, 8 lifted, 16 cancelled
  const d = document.querySelector('.deslize'), on = () => d.matches(':popover-open'), dedo = (fase, dx = 0, dy = 0) => api.__dedos({ fase, dx, dy }), anda = async (dx, n, dy = 0) => { for (let i = 0; i < n; i++) { dedo(4, dx, dy); await w(12); } };
  dedo(1); await anda(8, 6); ok('the arrow shows', on() && !d.classList.contains('cheio')); const a1 = d.querySelector('path').getAttribute('d'); await w(500); ok('it stays where the fingers rest', on() && d.querySelector('path').getAttribute('d') === a1 && nome() === 'Camera'); window.__segura = 1;
  await anda(8, 9); ok('far enough', d.classList.contains('cheio')); await w(300); ok('still waits for the lift', nome() === 'Camera'); dedo(8); await w(500); ok('back on lifting: ' + nome(), nome() === 'Drive' || nome() === 'Trip'); ok('arrow is gone', !on());
  const era = nome(); dedo(1); await anda(-9, 14); ok('arrow on the other side', d.classList.contains('frente')); dedo(8); await w(500); ok('forward by swipe', nome() === 'Camera');
  dedo(1); await anda(9, 14); await anda(-9, 12); dedo(8); await w(350); ok('pulled back: nothing', nome() === 'Camera' && !on()); dedo(1); await anda(3, 12); await w(150); dedo(8); await w(350); ok('too short: nothing', nome() === 'Camera' && !on());
  dedo(1); await anda(2, 20, 12); ok('scrolling down shows no arrow', !on()); dedo(8); dedo(1); await anda(9, 14); dedo(16); await w(350); ok('cancelled: nothing', nome() === 'Camera' && !on()); dedo(1); await anda(26, 3); dedo(8); await w(400); ok('a quick flick is enough', nome() === era); dedo(1); await anda(-26, 3); dedo(8); await w(400); ok('and back again', nome() === 'Camera');
  duas(at('/Camera/IMG_1.jpg')); await w(150); const f0 = $('fotoNome').textContent; dedo(1); await anda(-9, 14); ok('arrow above the viewer', on()); dedo(8); await w(300); ok('swipe to the next photo', $('visor').open && $('fotoNome').textContent !== f0); dedo(1); await anda(9, 14); dedo(8); await w(300); ok('and back', $('fotoNome').textContent === f0);
  while ($('visor').open && !$('btAnterior').disabled && $('fotoConta').textContent[0] !== '1') { $('btAnterior').click(); await w(30); } dedo(1); await anda(9, 14); dedo(8); await w(450); ok('back at the first closes', !$('visor').open && nome() === 'Camera');
  tecla('Escape'); clica(at('/Camera/IMG_1.jpg')); $('selApagar').click(); await w(80); dedo(1); await anda(9, 14); ok('no swipe behind a question', !on()); dedo(8); $('pergNao').click(); await w(60);
  // copy and paste
  tecla('Escape'); clica(at('/Camera/IMG_1.jpg')); tecla('c', { metaKey: true, code: 'KeyC' }); await w(60); ok('copied', /copied/.test($('toast').textContent)); duas(at('/Camera/Trip')); await w(150);
  await pede('Command-V copies', () => tecla('v', { metaKey: true, code: 'KeyV' }), 'copiarItens', (a) => a[0][0] === '/Camera/IMG_1.jpg' && a[1] === '/Camera/Trip'); await w(80); ok('says so: ' + $('toast').textContent, /copied to “Trip”/.test($('toast').textContent)); dir($('itens')); ok('Paste in the menu: ' + menu(), menu().includes('newfolder paste move')); $('menuPasta').hidePopover();
  await pede('Option moves', () => tecla('√', { metaKey: true, altKey: true, code: 'KeyV' }), 'moverItens', (a) => a[1] === '/Camera/Trip'); await w(80); await pede('Undo', () => $('toast').querySelector('button').click(), 'moverItens', (a) => a[0][0] === '/Camera/Trip/IMG_1.jpg' && a[1] === '/Camera'); dir($('itens')); ok('nothing left to paste', !menu().includes('paste')); $('menuPasta').hidePopover();
  $('btVoltar').click(); await w(150); clica(at('/Camera/IMG_2.jpg')); await pede('Copy to…', async () => { $('selCopiar').click(); await w(150); ok('copy may stay here: ' + [...$('destinos').children].map((b) => b.textContent).join(), $('tDestino').textContent.startsWith('Copy') && $('destinos').children[0].textContent === 'Camera'); [...$('destinos').children].find((b) => b.textContent === 'Work').click(); }, 'copiarItens', (a) => a[1] === '/Work');
  // dragging
  const dt = new DataTransfer(), arr = (t, e, o = {}) => e.dispatchEvent(Object.assign(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt, ...o }))); await w(80);
  const pega = (p) => arr('dragstart', at(p)); pega('/Camera/IMG_3.jpg'); arr('dragover', at('/Camera/Trip')); ok('folder lights up', !!document.querySelector('.alvo') && /^Move to “Trip”/.test($('soltarTexto').textContent)); arr('dragover', at('/Camera/Trip'), { altKey: true }); ok('Option says Copy', /^Copy to/.test($('soltarTexto').textContent));
  arr('dragover', at('/Camera/IMG_4.jpg')); ok('not onto where it is', !document.querySelector('.alvo')); await pede('drop moves', () => arr('drop', at('/Camera/Trip')), 'moverItens', (a) => a[0][0] === '/Camera/IMG_3.jpg' && a[1] === '/Camera/Trip'); await w(100);
  pega('/Camera/IMG_3.jpg'); await pede('Option-drop copies', () => arr('drop', at('/Camera/Trip'), { altKey: true }), 'copiarItens', (a) => a[1] === '/Camera/Trip'); await w(100); pega('/Camera/Trip'); arr('dragover', at('/Camera/Trip')); ok('a folder not into itself', !document.querySelector('.alvo')); arr('dragend', at('/Camera/Trip'));
  pega('/Camera/IMG_3.jpg'); arr('dragover', at('/Camera/Trip')); await w(1100); ok('waiting on a folder opens it', nome() === 'Trip'); const passo = [...$('trilho').querySelectorAll('button')][1]; arr('dragover', passo); arr('drop', passo); dispatchEvent(new Event('dragend')); await w(100);
  pega('/Camera/Trip/x.jpg'); await pede('drop on the path', () => arr('drop', [...$('trilho').querySelectorAll('button')][1]), 'moverItens', (a) => a[0][0] === '/Camera/Trip/x.jpg' && a[1] === '/Camera'); dispatchEvent(new Event('dragend')); $('btVoltar').click(); await w(150);
  // cancel questions
  const up = (n, mb) => Array.from({ length: n }, (_, i) => ({ id: 'env:' + i, type: 'enviando', name: 'Camera/f' + i, done: 1e6, total: mb * 1e6, daqui: true, cancelavel: true })), cancela = () => document.querySelector('[data-cancela=envio]').click(), pergunta = () => $('dlgPergunta').open, foi = () => api.__chamadas().some((c) => c.canal === 'cancelarTudo');
  M.render({ ...S, activity: up(2, 5) }); api.__limparChamadas(); cancela(); await w(80); ok('small: at once', !pergunta() && foi()); M.render({ ...S, activity: [] });
  M.render({ ...S, activity: up(1, 60) }); api.__limparChamadas(); cancela(); await w(80); ok('big: asks', pergunta() && !foi() && $('pergTitulo').textContent === 'Cancel this upload?' && $('pergTexto').textContent.includes('60')); $('pergNao').click(); await w(60); ok('Keep going keeps going', !foi()); await pede('then cancels', async () => { cancela(); await responde(true); }, 'cancelarTudo'); M.render({ ...S, activity: [] });
  M.render({ ...S, activity: up(8, 1) }); cancela(); await w(80); ok('many: asks', pergunta() && $('pergTitulo').textContent === 'Cancel 8 uploads?'); $('pergNao').click(); await w(60); document.querySelector('.envio-ver').click(); await w(300); M.render({ ...S, activity: up(1, 60) }); api.__limparChamadas(); document.querySelector('.transfer .btn').click(); await w(80); ok('one big row asks too', pergunta()); $('pergNao').click(); await w(60); ok('and waits', !api.__chamadas().some((c) => c.canal === 'cancelarTransferencia')); M.render({ ...S, activity: [] });
  // gone folder
  document.querySelector('.nav[data-tela=unidade]').click(); await w(60); abreGrade(); await w(120); duas(at('/Camera/Trip')); await w(120); $('btVoltar').click(); await w(120); delete ARV['/Camera/Trip']; $('btAvancar').click(); await w(150); ok('a deleted folder is stepped over', nome() === 'Camera' && $('btAvancar').disabled && /gone/.test($('toast').textContent));
  // update
  api.__setResposta('verificarAtualizacao', { ok: true, data: { disponivel: true, atual: '1.6.0', versao: '1.7.0', pronta: true, notas: '## New\\n- **Move** photos\\n- Faster' } }); await M.checarAtualizacao(true); const av = $('avisoAtualizacao'); ok('update pop-up', av.open && $('txtAtualizacao').textContent === 'Version 1.7 is ready' && $('novidades').children.length === 2 && $('novidades').children[0].textContent === 'Move photos');
  let fim; api.__setResposta('instalarAtualizacao', () => new Promise((r) => { fim = r; })); $('btBaixarAtualizacao').click(); await w(60); api.__anda({ feito: 30e6, total: 120e6 }); await w(40); ok('shows how far', visivel('atualizaLinha') && $('atualizaTexto').textContent.startsWith('Downloading, 30') && $('atualizaBarra').style.transform === 'scaleX(0.25)'); av.dispatchEvent(new Event('cancel', { cancelable: true })); ok('Esc does not stop it', av.open); window.__atualiza = 1;
  fim({ ok: false, error: 'The download stopped.' }); await w(80); ok('says why and lets try again', !av.querySelector('.error').classList.contains('oculto') && $('btBaixarAtualizacao').textContent === 'Try again' && !$('btIgnorarAtualizacao').disabled); $('btIgnorarAtualizacao').click(); await w(80); ok('Later closes', !av.open); await M.checarAtualizacao(); ok('Later means later', !av.open); await M.checarAtualizacao(true); ok('asking shows it again', av.open); $('btIgnorarAtualizacao').click(); await w(60);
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
  const r = await js(PASSOS).catch(async (e) => ({ n: 0, falhas: [...await js('window.__falhas'), `stopped after "${await js('window.__passo')}": ${e.message}`] }));
  if (saida) {
    fs.mkdirSync(saida, { recursive: true });
    const foto = async (n) => { await new Promise((f) => setTimeout(f, 650)); w.webContents.invalidate(); await new Promise((f) => setTimeout(f, 120)); fs.writeFileSync(path.join(saida, n + '.png'), (await w.webContents.capturePage()).toPNG()); };
    const dd = (l) => `(() => { api.__dedos({ fase: 1, dx: 0, dy: 0 }); ${l}.forEach((dx) => api.__dedos({ fase: 4, dx, dy: 0 })); })(); 0`;
    for (const tema of ['light', 'dark']) {
      nativeTheme.themeSource = tema; await js(`(async () => { api.__setResposta('listarPasta', (p) => ({ ok: true, data: { path: p, itens: p === '/Camera' ? ITENS : ITENS.map((i) => ({ ...i, path: i.path.replace('/Camera', p) })) } })); document.querySelector('.nav[data-tela=unidade]').click(); document.querySelector('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await new Promise((r) => setTimeout(r, 200)); const t = [...document.querySelectorAll('#itens [data-p]')].find((b) => b.dataset.p.endsWith('/Trip')); t.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0 })()`);
      await js(dd('[10, 20, 20]')); await foto(tema + '-1-swipe-half'); await js(dd('[10, 50, 60]')); await foto(tema + '-2-swipe-full'); await js(`api.__dedos({ fase: 16, dx: 0, dy: 0 }); document.querySelectorAll('#itens [data-p]')[2].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 520, clientY: 260 })); 0`); await foto(tema + '-3-menu');
      await js(`document.getElementById('menuPasta').hidePopover(); M.checarAtualizacao(true); 0`); await foto(tema + '-4-update'); await js(`document.getElementById('atualizaLinha').classList.remove('oculto'); api.__anda({ feito: 48e6, total: 121e6 }); 0`); await foto(tema + '-5-updating'); await js(`document.getElementById('avisoAtualizacao').close(); 0`);
    }
    const sobra = await js('document.scrollingElement.scrollWidth - innerWidth'); if (sobra > 0) r.falhas.push('sideways scrolling ' + sobra);
  }
  for (const f of r.falhas) console.log('FAILED', f); for (const e of erros) console.log('CONSOLE', e);
  console.log(r.falhas.length || erros.length ? `${r.falhas.length + erros.length} problem(s), ${r.n} checks` : `ALL OK (${r.n} checks)`); app.exit(r.falhas.length ? 1 : 0);
});
