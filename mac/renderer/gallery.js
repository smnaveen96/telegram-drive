// A folder inside the app, like Photos: pictures by month, or a list, with a viewer for photos and videos.
import { vizinho, digitador } from './teclas.js';
const TIPOS = [['tudo', 'All'], ['foto', 'Photos'], ['video', 'Videos'], ['arquivo', 'Files']];
const ORDEM = {
  novos: (a, b) => b.data - a.data, antigos: (a, b) => a.data - b.data,
  nome: (a, b) => a.nome.localeCompare(b.nome, undefined, { numeric: true, sensitivity: 'base' }), maior: (a, b) => (b.bytes || 0) - (a.bytes || 0),
};
const LOTE = 240;   // tiles added at a time while scrolling

export function criarGaleria({ $, ver, chamar, fmt, plural, abrirPagina, deslizar, pontos, menu, toast, perguntar, escolherPasta, montada, buscando, enviarAqui, voltarPagina }) {
  let caminho = null, itens = [], mostrados = [], assin = '', tipo = 'tudo', feitos = 0, no = -1, volta = null, pedido = 0;
  const gosto = { vista: 'grade', ordem: 'novos' };
  try { Object.assign(gosto, JSON.parse(localStorage.getItem('galeria') || '{}')); } catch { /* first run */ }
  if (!ORDEM[gosto.ordem]) gosto.ordem = 'novos';
  const guardar = () => localStorage.setItem('galeria', JSON.stringify(gosto));
  const url = (casa, i) => `drive://${casa}/${encodeURIComponent(i.path)}?${i.v}`;
  const mes = (t) => (t ? new Date(t).toLocaleDateString([], { month: 'long', year: 'numeric' }) : 'No date');
  const dia = (t) => (t ? new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto !== undefined) e.textContent = texto; return e; };

  /** `como`: coming back with the arrows, {y, n}: the page is where it was left. */
  async function abrir(p, como) {
    const meu = ++pedido, r = await chamar(null, 'listarPasta', p);
    if (!r) return false;
    if (meu !== pedido) return true;
    if (p !== caminho) { tipo = 'tudo'; $('scroll').scrollTop = 0; largar(); }
    caminho = p; assin = JSON.stringify(r.itens); itens = r.itens;
    const y = como && como.y;
    abrirPagina(p.split('/').pop());
    desenhar(Math.max(LOTE, (como && como.n) || 0));
    if (y) $('scroll').scrollTop = y;
    return true;
  }
  /** New or deleted files while the folder is open: redrawn only when something really changed. */
  async function atualizar() {
    if (!caminho) return;
    const p = caminho, meu = pedido, r = await window.api.listarPasta(p);
    if (p !== caminho || meu !== pedido) return;
    if (!r.ok) { fecharFoto(); return sair('/'); }
    const novo = JSON.stringify(r.data.itens);
    if (novo === assin) return;
    assin = novo; itens = r.data.itens;
    const aberta = no >= 0 && fotos()[no] && fotos()[no].path, era = no;
    desenhar(Math.max(LOTE, feitos));
    if (aberta) { no = fotos().findIndex((i) => i.path === aberta); if (no >= 0) legenda(); else if (fotos().length) verFoto(Math.min(era, fotos().length - 1)); else fecharFoto(); }   // the open one was deleted: on to the next
  }
  function sair(para) { largar(); caminho = null; pedido++; itens = []; mostrados = []; $('itens').replaceChildren(); if (para === '/') abrirPagina(null); }
  function subir() { const cima = caminho.split('/').slice(0, -1).join('/'); if (cima) abrir(cima); else sair('/'); }

  /** Where this folder is: every step can be clicked, and files can be dropped on it. */
  function trilho() {
    const s = caminho.split('/').slice(1, -1), b = (nome, fn) => { const x = el('button', '', nome); x.type = 'button'; x.onclick = fn; return x; };
    $('trilho').replaceChildren(b('Drive', () => sair('/')), ...s.flatMap((nome, k) => { const p = `/${s.slice(0, k + 1).join('/')}`, x = b(nome, () => abrir(p)); x.dataset.pasta = p; return [el('i'), x]; }));
  }
  function desenhar(quantos = LOTE) {
    trilho();
    const arquivos = itens.filter((i) => i.tipo !== 'pasta'), pastas = itens.filter((i) => i.tipo === 'pasta');
    const conta = (t) => (t === 'tudo' ? arquivos.length : arquivos.filter((i) => i.tipo === t).length);
    if (tipo !== 'tudo' && !conta(tipo)) tipo = 'tudo';
    ver('btEnviarAqui', !importada()); ver('btNovaAqui', !importada());   // imported chats only
    $('pastaNome').textContent = caminho.split('/').pop(); $('pastaNome').title = caminho.slice(1);
    $('pastaInfo').textContent = [pastas.length && plural(pastas.length, 'folder'), arquivos.length && `${plural(arquivos.length, 'item')}, ${fmt(arquivos.reduce((n, i) => n + i.bytes, 0))}`].filter(Boolean).join(', ') || 'Empty';
    // a choice between kinds only when there is more than one kind
    const ha = TIPOS.slice(1).filter(([t]) => conta(t));
    ver('tipos', ha.length > 1);
    document.querySelectorAll('#tipos .aba').forEach((b) => {
      const t = b.dataset.tipo, on = t === tipo;
      b.classList.toggle('ativo', on); b.setAttribute('aria-pressed', on); b.classList.toggle('oculto', t !== 'tudo' && !conta(t));
      b.querySelector('small').textContent = conta(t).toLocaleString('en-US');
    });
    document.querySelectorAll('#vista .aba').forEach((b) => { const on = b.dataset.vista === gosto.vista; b.classList.toggle('ativo', on); b.setAttribute('aria-pressed', on); });
    $('ordem').value = gosto.ordem;
    ver('ferramentas', itens.length > 0); ver('btSelecionar', itens.length > 0); espera();
    mostrados = [...(tipo === 'tudo' ? pastas.sort(ORDEM.nome) : []), ...arquivos.filter((i) => tipo === 'tudo' || i.tipo === tipo).sort(ORDEM[gosto.ordem])];
    $('itens').className = gosto.vista === 'lista' ? 'itens group lista' : 'itens';
    $('itens').replaceChildren(); feitos = 0; volta = null;
    for (const p of sel) if (!itens.some((i) => i.path === p)) sel.delete(p);
    mais(quantos); mostrarSel();
    deslizar('tipos'); deslizar('vista');
  }

  let grade = null;
  function mais(quantos = LOTE) {
    const caixa = $('itens'), lista = gosto.vista === 'lista', porData = gosto.ordem === 'novos' || gosto.ordem === 'antigos';
    for (const i of mostrados.slice(feitos, feitos + quantos)) {
      const grupo = i.tipo === 'pasta' ? 'pastas' : porData ? mes(i.data) : 'tudo';
      if (!lista && (grupo !== volta || !grade)) {
        if (porData && i.tipo !== 'pasta') caixa.append(el('h2', '', grupo));
        grade = el('div', i.tipo === 'pasta' ? 'folders dentro' : 'fotos'); caixa.append(grade); volta = grupo;
      }
      (lista ? caixa : grade).append(lista ? linha(i) : i.tipo === 'pasta' ? pastinha(i) : foto(i));
    }
    feitos = Math.min(mostrados.length, feitos + quantos);
  }
  new IntersectionObserver((e) => { if (e[0].isIntersecting && feitos < mostrados.length) mais(); }, { root: $('scroll'), rootMargin: '1200px' }).observe($('fimItens'));

  /** The small picture. A video without one shows its first frame; a file shows its kind. */
  /** How much there is to see in a picture: 0 is one flat colour. */
  const tela = document.createElement('canvas'); tela.width = tela.height = 24;
  const g = tela.getContext('2d', { willReadFrequently: true });
  function contraste(q) {
    try {
      g.drawImage(q, 0, 0, 24, 24); const p = g.getImageData(0, 0, 24, 24).data, l = [];
      for (let k = 0; k < p.length; k += 4) l.push(p[k] * 0.3 + p[k + 1] * 0.59 + p[k + 2] * 0.11);
      const m = l.reduce((a, b) => a + b) / l.length; return Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / l.length);
    } catch { return 99; }
  }
  /** Many videos start on an empty screen: the cover is the first moment with something in it. */
  function capaDeVideo(v, pronta) {
    let vez = 0, melhor = [-1, 0];
    const momentos = () => { const d = Number.isFinite(v.duration) ? v.duration : 1; return [Math.min(0.5, d / 2), d * 0.16, d * 0.5, d * 0.75]; };
    v.onloadedmetadata = () => { v.currentTime = momentos()[0]; };
    v.onseeked = () => {
      if (vez > 3) return pronta();
      const nota = contraste(v);
      if (nota > melhor[0]) melhor = [nota, v.currentTime];
      if (nota > 22) { vez = 9; return pronta(); }
      vez++;
      v.currentTime = vez > 3 ? melhor[1] : momentos()[vez];
    };
  }
  function capa(i, t = tique(i)) {
    const c = el('span', 'capa');
    const semFoto = () => { c.replaceChildren(el('span', 'sym s-doc'), el('i', '', (i.nome.match(/\.([^.]{1,5})$/) || [, 'file'])[1])); c.append(t); c.classList.add('papel'); };
    if (i.tipo === 'arquivo') { semFoto(); return c; }
    const im = new Image(); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.draggable = false;
    if (i.tipo === 'video') im.crossOrigin = 'anonymous';
    im.onload = () => { if (i.tipo === 'video' && contraste(im) < 6) im.onerror(); else c.classList.add('pronta'); };   // a blank cover: look further into the video
    im.onerror = () => {
      if (i.tipo !== 'video') return semFoto();
      const v = el('video'); v.muted = true; v.preload = 'metadata'; v.tabIndex = -1; v.crossOrigin = 'anonymous'; v.onerror = semFoto; v.src = url('arquivo', i); capaDeVideo(v, () => c.classList.add('pronta'));
      im.replaceWith(v);
    };
    im.src = url('mini', i); c.append(im, pontos(), t);
    if (i.tipo === 'video') c.append(el('span', 'sym s-play'));
    return c;
  }
  // ---------- choosing, as in Finder: a click selects, a double-click opens. Command-click adds, Shift-click takes a range,
  // a frame drawn with the mouse takes what it touches. With Select or a tick, every click adds or removes ("modo"). ----------
  const sel = new Set();
  let modo = false, ancora = null, cursor = null, calma = 0;
  const digitar = digitador();
  const importada = () => /^\/Telegram(\/|$)/.test(caminho || '');
  const escolhendo = () => modo || sel.size > 0;
  const varios = () => modo || sel.size > 1;
  const escolhidos = () => mostrados.filter((i) => sel.has(i.path));
  function tique(i) { const t = el('span', 'tique'); t.append(el('span', 'sym s-check')); t.onclick = (e) => { e.stopPropagation(); if (e.shiftKey) return faixa(i); modo = true; if (sel.has(i.path) && sel.size === 1) modo = false; alternar(i); }; t.ondblclick = (e) => e.stopPropagation(); return t; }
  function alternar(i) { if (!sel.delete(i.path)) sel.add(i.path); ancora = cursor = i.path; mostrarSel(); }
  function so(i) { sel.clear(); sel.add(i.path); ancora = cursor = i.path; mostrarSel(); }
  function faixa(i) {
    const b = mostrados.indexOf(i), k = mostrados.findIndex((x) => x.path === ancora), a = k < 0 ? b : k;
    if (k < 0) ancora = i.path;
    if (!modo) sel.clear();
    cursor = i.path;
    mostrados.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => sel.add(x.path)); mostrarSel();
  }
  function largar() { if (!escolhendo()) return; sel.clear(); modo = false; ancora = cursor = null; mostrarSel(); }
  /** These are dealt with. Anything chosen in the meantime stays chosen. */
  function pronto(l) { l.forEach((i) => sel.delete(i.path)); if (!sel.size) largar(); mostrarSel(); }
  function mostrarSel() {
    const on = escolhendo(), l = escolhidos(), tudo = l.length > 0 && l.length === mostrados.length;
    $('itens').classList.toggle('escolhendo', varios());
    for (const b of $('itens').querySelectorAll('[data-p]')) { const s = sel.has(b.dataset.p); b.classList.toggle('sel', s); if (on) b.setAttribute('aria-pressed', s); else b.removeAttribute('aria-pressed'); }
    if (!on || varios()) { clearTimeout(calma); calma = 0; }
    ver('barraSel', on && !!caminho && !calma);
    $('btSelecionar').textContent = varios() ? 'Done' : 'Select';
    $('selTexto').textContent = l.length ? `${l.length.toLocaleString('en-US')} selected` : 'Select items';
    $('selTam').textContent = l.length ? fmt(l.reduce((n, i) => n + (i.tipo === 'pasta' ? i.tamanho || 0 : i.bytes || 0), 0)) : '';
    $('selTudo').textContent = tudo ? 'Select none' : 'Select all';
    for (const id of ['selBaixar', 'selMover', 'selCopiar', 'selApagar']) $(id).disabled = !l.length;
    ver('selMover', !importada()); ver('selApagar', !importada());
  }
  function selTudo(ficar = true) { const tudo = escolhidos().length === mostrados.length; sel.clear(); if (!tudo) mostrados.forEach((i) => sel.add(i.path)); if (ficar) modo = true; mostrarSel(); }
  function clicar(i, e) {
    if (e.shiftKey) return faixa(i);
    if (e.metaKey || e.ctrlKey || modo) return alternar(i);
    // the bar waits a moment, so it does not flash by when this turns out to be a double-click
    if (!sel.size) { clearTimeout(calma); calma = setTimeout(() => { calma = 0; mostrarSel(); }, 280); }
    so(i);
  }
  function clicarDuas(i, e) { if (modo || e.shiftKey || e.metaKey || e.ctrlKey) return; so(i); tocar(i); }

  // ---------- what can be done with them ----------
  const oque = (l) => (l.length === 1 ? `“${l[0].nome}”` : `${l.length.toLocaleString('en-US')} items`);
  async function baixar(l, botao) {
    const r = await chamar(botao || null, 'baixarItens', l.map((i) => i.path));
    if (r) { toast(r.novos ? `Downloading ${plural(r.novos, 'file')} to your Downloads folder.` : 'Saved to your Downloads folder.'); pronto(l); }
  }
  let apagando = false;
  async function apagar(l, botao) {
    if (apagando || !l[0]) return;   // the key held down takes one, not all
    apagando = true; try { await jogar(l, botao); } finally { apagando = false; }
  }
  async function jogar(l, botao) {
    const indo = l.map((i) => $('itens').querySelector(`[data-p="${CSS.escape(i.path)}"]`)).filter(Boolean);
    indo.forEach((b) => b.classList.add('indo'));
    const r = await chamar(botao || null, 'apagarItens', l.map((i) => i.path));
    indo.forEach((b) => b.classList.remove('indo'));
    if (r) { pronto(l); const lixo = r.lixo || []; toast(lixo.length ? `${oque(l)} moved to the Bin.` : `${plural(r.apagados, 'item')} deleted.`, false, lixo.length ? ['Undo', () => devolver(lixo)] : undefined); await atualizar(); }
  }
  async function devolver(ids) { if (await chamar(null, 'voltarDoLixo', ids)) { await atualizar(); toast('Put back.'); } }
  /** Moves or copies to a folder, however it was asked for: the menu, the keys or the mouse. */
  async function levar(caminhos, p, copia, botao) {
    const r = await chamar(botao || null, copia ? 'copiarItens' : 'moverItens', caminhos, p); if (!r) return false;
    const n = copia ? r.copiados : r.movidos, onde = `“${p.split('/').pop()}”`, de = r.de || [];
    sel.clear(); modo = false; await atualizar(); mostrarSel();
    toast(n ? `${plural(n, 'item')} ${copia ? 'copied' : 'moved'} to ${onde}.` : `Already in ${onde}.`, false, !copia && de.length ? ['Undo', () => desfazer(de)] : undefined);
    return true;
  }
  async function desfazer(de) {
    const casas = new Map(); for (const [era, agora] of de) { const c = era.split('/').slice(0, -1).join('/'); casas.set(c, [...(casas.get(c) || []), agora]); }
    for (const [casa, l] of casas) if (!await chamar(null, 'moverItens', l, casa)) return;
    await atualizar(); toast('Moved back.');
  }
  let prancheta = [];
  function copiar(l) { prancheta = l.map((i) => i.path); toast(`${oque(l)} copied. Open a folder and press ⌘V.`); }
  const colar = (mover) => levar(prancheta, caminho, !mover).then((ok) => { if (ok && mover) prancheta = []; });
  async function mover(l, botao, copia) {
    const todos = await chamar(null, 'listarDestinos'); if (!Array.isArray(todos)) return;
    const daqui = caminho, dentro = (p) => l.some((i) => i.tipo === 'pasta' && (p === i.path || p.startsWith(i.path + '/')));
    const p = await escolherPasta(`${copia ? 'Copy' : 'Move'} ${oque(l)} to`, todos.filter((x) => (copia || x !== daqui) && !dentro(x)), true);
    if (p) await levar(l.map((i) => i.path), p, copia, botao);
  }
  async function renomear(i) {
    const m = (i.tipo !== 'pasta' && i.nome.match(/^(.+)(\.[^.]{1,10})$/)) || [, i.nome, ''];   // the ending stays, so the file still opens
    const n = await perguntar({ titulo: 'Rename', sim: 'Rename', campo: 'Name', valor: m[1] });
    if (n && n !== m[1] && await chamar(null, 'renomearItem', i.path, n + m[2])) { toast(`Renamed to “${n + m[2]}”.`); largar(); await atualizar(); }
  }
  async function novaPasta() {
    const n = await perguntar({ titulo: 'New folder', sim: 'Create', campo: 'Name' });
    if (n && await chamar(null, 'novaPastaEm', caminho, n)) { toast(`“${n}” created.`); await atualizar(); }
  }
  function menuDe(i, e) {
    e.preventDefault(); e.stopPropagation();
    if (sel.size && !sel.has(i.path)) largar();
    const l = sel.size ? escolhidos() : [i], um = l.length === 1, x = l[0], q = e.currentTarget;
    q.classList.add('mirado');
    menu([
      um && ['eye', 'Open', () => tocar(x)],
      ['download', um ? 'Download' : `Download ${oque(l)}`, () => baixar(l)],
      um && montada() && ['finder', 'Show in Finder', () => chamar(null, x.tipo === 'pasta' ? 'abrirPasta' : 'abrirArquivo', x.path, true)],
      null,
      !modo && um && ['select', 'Select', () => { modo = true; if (!sel.has(i.path)) alternar(i); else mostrarSel(); }],
      ['selectall', 'Select all', () => { sel.clear(); selTudo(); }],
      !importada() && null,
      !importada() && um && ['rename', 'Rename…', () => renomear(x)],
      !importada() && ['move', 'Move to…', () => mover(l)],
      ['copy', 'Copy to…', () => mover(l, null, true)],
      ['copy', 'Copy', () => copiar(l)],
      !importada() && ['trash', um ? 'Move to Bin' : `Move ${oque(l)} to Bin`, () => apagar(l), true],
    ], e.clientX, e.clientY, () => q.classList.remove('mirado'));
  }
  function menuDaqui(x, y) {
    menu([
      !importada() && ['upload', 'Upload…', enviarAqui],
      !importada() && ['newfolder', 'New folder…', novaPasta],
      !importada() && prancheta.length > 0 && ['paste', prancheta.length === 1 ? 'Paste' : `Paste ${prancheta.length} items`, () => colar(false)],
      !importada() && prancheta.length > 0 && ['move', prancheta.length === 1 ? 'Move it here' : 'Move them here', () => colar(true)],
      itens.length > 0 && ['selectall', 'Select all', () => { sel.clear(); selTudo(); }],
      itens.length > 0 && ['download', 'Download this folder', () => baixar([{ path: caminho }])],
      null,
      ['sync', 'Sync now', () => $('btSincAqui').click()],
      montada() && ['finder', 'Open in Finder', () => chamar(null, 'abrirPasta', caminho)],
    ], x, y);
  }
  $('btNovaAqui').onclick = () => novaPasta();
  $('btSelecionar').onclick = () => { if (varios()) largar(); else { modo = true; mostrarSel(); } };
  $('btPastaMais').onclick = () => { const q = $('btPastaMais').getBoundingClientRect(); menuDaqui(q.right, q.bottom + 6); };
  $('selTudo').onclick = selTudo;
  $('selBaixar').onclick = () => baixar(escolhidos(), $('selBaixar'));
  $('selMover').onclick = () => mover(escolhidos(), $('selMover'));
  $('selCopiar').onclick = () => mover(escolhidos(), $('selCopiar'), true);
  $('selApagar').onclick = () => apagar(escolhidos(), $('selApagar'));
  const vazio = (e) => !!caminho && !e.target.closest('button, select, input, a, .ferramentas');
  $('scroll').addEventListener('contextmenu', (e) => { if (vazio(e)) { e.preventDefault(); menuDaqui(e.clientX, e.clientY); } });
  // a frame drawn on empty space takes everything it touches; a plain click there lets go of the selection
  $('scroll').addEventListener('pointerdown', (e) => {
    if (e.button || !vazio(e) || e.offsetX > $('scroll').clientWidth) return;
    const rolo = $('scroll'), x0 = e.clientX, y0 = e.clientY + rolo.scrollTop, antes = new Set(e.metaKey || e.shiftKey ? sel : []), fim = new AbortController(), o = { signal: fim.signal };
    let laco = null;
    const mover = (m) => {
      if (!laco) { if (Math.hypot(m.clientX - x0, m.clientY + rolo.scrollTop - y0) < 5) return; laco = el('div', 'laco'); document.body.append(laco); document.body.classList.add('lacando'); }
      const y1 = y0 - rolo.scrollTop, a = Math.min(x0, m.clientX), b = Math.max(x0, m.clientX), c = Math.min(y1, m.clientY), d = Math.max(y1, m.clientY);
      Object.assign(laco.style, { left: `${a}px`, top: `${c}px`, width: `${b - a}px`, height: `${d - c}px` });
      sel.clear(); antes.forEach((p) => sel.add(p));
      for (const t of $('itens').querySelectorAll('[data-p]')) { const q = t.getBoundingClientRect(); if (q.left < b && q.right > a && q.top < d && q.bottom > c) sel.add(t.dataset.p); }
      mostrarSel();
    };
    const soltar = () => { fim.abort(); if (laco) { laco.remove(); document.body.classList.remove('lacando'); } else if (sel.size && !e.metaKey && !e.shiftKey) largar(); };
    addEventListener('pointermove', mover, o); addEventListener('pointerup', soltar, o); addEventListener('pointercancel', soltar, o); addEventListener('blur', soltar, o);
  });
  addEventListener('keydown', (e) => {
    if (!caminho || document.querySelector('dialog[open], .menu:popover-open') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.metaKey && e.code === 'KeyC' && !e.shiftKey && !e.altKey && sel.size) { e.preventDefault(); copiar(escolhidos()); }
    else if (e.metaKey && e.code === 'KeyV' && !e.shiftKey && prancheta.length && !importada()) { e.preventDefault(); colar(e.altKey); }
    else if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'a' && mostrados.length) { e.preventDefault(); sel.clear(); selTudo(modo); }
    else if (e.key === 'Escape' && escolhendo()) { e.preventDefault(); largar(); }
    else if ((e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) && sel.size && !importada()) { e.preventDefault(); apagar(escolhidos()); }
    else if (e.metaKey && !e.shiftKey && (e.key.toLowerCase() === 'o' || e.key === 'ArrowDown')) { if (sel.size) { e.preventDefault(); tocar(escolhidos()[0]); } }
    else if (e.metaKey && e.shiftKey && e.key.toLowerCase() === 'n') { if (!importada()) { e.preventDefault(); novaPasta(); } }
    else if (e.metaKey || e.ctrlKey || e.altKey) return;
    else if (e.target.closest('button') && !e.target.closest('#itens') && (e.key === 'Enter' || e.key === ' ')) return;   // that button was meant
    else if (e.key === 'Enter' && sel.size === 1) { e.preventDefault(); const x = escolhidos()[0]; if (importada()) tocar(x); else renomear(x); }
    else if (e.key.startsWith('Arrow') && mostrados.length) {
      e.preventDefault();
      const els = [...$('itens').querySelectorAll('[data-p]')], de = els.find((b) => b.dataset.p === cursor);
      ir(vizinho(els, de, e.key), e.shiftKey);
    } else {
      const k = digitar(e, mostrados.map((i) => i.nome));
      if (k !== null) { e.preventDefault(); if (k >= feitos) mais(k - feitos + LOTE); ir($('itens').querySelector(`[data-p="${CSS.escape(mostrados[k].path)}"]`)); }
      else if (e.key === ' ' && sel.size) { e.preventDefault(); const x = escolhidos()[0]; if (x.tipo !== 'pasta') tocar(x); }   // a quick look
    }
  });
  function ir(b, juntar) {
    const i = b && mostrados.find((x) => x.path === b.dataset.p); if (!i) return;
    juntar && ancora ? faixa(i) : so(i);
    if ($('itens').contains(document.activeElement)) document.activeElement.blur();
    b.scrollIntoView({ block: 'nearest' });
  }
  /** An empty folder that is still being looked up shows the three dots, not "empty". */
  function espera() { const v = !!caminho && !itens.length, b = v && buscando(); ver('pastaEspera', b); ver('pastaVazia', v && !b); }

  function tocar(i) {
    if (i.tipo === 'pasta') return abrir(i.path);
    if (i.tipo === 'arquivo') return chamar(null, 'abrirArquivo', i.path, false);
    return verFoto(fotos().indexOf(i));
  }
  function foto(i) {
    const b = el('button', 'foto'); b.title = i.nome; b.setAttribute('aria-label', `${i.nome}, ${dia(i.data)}`); b.append(capa(i));
    if (i.tipo === 'arquivo') b.append(el('b', '', i.nome));
    return ligar(b, i);
  }
  // ---------- dragging to a folder, a step of the path, or a folder that opens while you wait on it ----------
  let puxando = null, mola = 0, sobre = null;
  function puxar(i, e) {
    if (importada()) return e.preventDefault();
    if (!sel.has(i.path)) so(i);
    const l = escolhidos(), f = el('div', 'fantasma', oque(l)); document.body.append(f);
    e.dataTransfer.setData('application/x-tele2drive', '1'); e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setDragImage(f, -8, 14); setTimeout(() => f.remove());
    puxando = { l: l.map((x) => x.path), de: caminho };
  }
  /** May what is being dragged go to this folder? */
  const cabe = (p, copia) => !!puxando && !(p === puxando.de && !copia) && !puxando.l.some((x) => p === x || p.startsWith(x + '/'));
  function pairar(p) {
    if (p === sobre) return; sobre = p; clearTimeout(mola);
    if (p && puxando && p !== caminho && !puxando.l.includes(p)) mola = setTimeout(() => puxando && abrir(p), 900);
  }
  function soltar(p, copia) { const x = puxando; fimDePuxar(); if (x) levar(x.l, p, copia); }
  function fimDePuxar() { puxando = null; pairar(null); }
  addEventListener('dragend', fimDePuxar);
  function ligar(b, i) { b.draggable = !importada(); b.ondragstart = (e) => puxar(i, e); b.dataset.p = i.path; b.onclick = (e) => clicar(i, e); b.ondblclick = (e) => clicarDuas(i, e); b.oncontextmenu = (e) => menuDe(i, e); if (sel.has(i.path)) b.classList.add('sel'); return b; }
  const desenho = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 96 78'); s.setAttribute('class', 'folder'); s.setAttribute('aria-hidden', 'true'); s.append(...[...$('i-folder').children].map((n) => n.cloneNode(true))); return s; };
  function pastinha(i) {
    const b = el('button', i.dentro ? 'tile' : 'tile vazia'); b.dataset.pasta = i.path; b.append(desenho(), el('b', '', i.nome), el('small', '', i.dentro ? plural(i.dentro, 'item') : 'Empty'), tique(i)); b.title = i.nome;
    return ligar(b, i);
  }
  function linha(i) {
    const b = el('button', 'row'), t = el('span', 'nome', i.nome);
    if (i.tipo === 'pasta') { const s = desenho(), c = el('span', 'capa pasta'); s.classList.add('mini'); c.append(s, tique(i)); b.append(c); } else b.append(capa(i));
    b.append(t, el('small', 'tam', i.tipo === 'pasta' ? (i.dentro ? plural(i.dentro, 'item') : 'Empty') : fmt(i.bytes)), el('small', 'data', i.tipo === 'pasta' ? '' : dia(i.data)));
    b.title = i.nome;
    return ligar(b, i);
  }

  // ---------- viewer ----------
  const fotos = () => mostrados.filter((i) => i.tipo === 'foto' || i.tipo === 'video');
  const legenda = () => {
    const l = fotos(), i = l[no];
    $('fotoNome').textContent = i.nome; $('fotoInfo').textContent = `${dia(i.data)}, ${fmt(i.bytes)}`; $('fotoConta').textContent = `${no + 1} of ${l.length}`;
    ver('btFotoApagar', !importada()); ver('btFotoFinder', montada());
    $('btAnterior').disabled = no <= 0; $('btProxima').disabled = no >= l.length - 1;
  };
  function verFoto(n) {
    const i = fotos()[n]; if (!i) return;
    no = n; legenda();
    if (!$('visor').open) { $('visor').showModal(); $('palco').tabIndex = -1; $('palco').focus(); }   // no button is lit, so Space closes
    const palco = $('palco'); parar(); palco.className = 'palco carregando';
    const falhou = () => { if (fotos()[no] !== i) return; palco.className = 'palco'; const d = el('div', 'semfoto'); const b = el('button', 'btn', 'Open in its app'); b.onclick = () => chamar(null, 'abrirArquivo', i.path, false); d.append(el('p', '', i.tipo === 'video' ? 'This video can’t play here.' : 'This photo can’t be shown here.'), b); palco.replaceChildren(d); };
    if (i.tipo === 'video') {
      const v = el('video'); v.controls = true; v.autoplay = true; v.disablePictureInPicture = true; v.setAttribute('controlslist', 'nodownload noplaybackrate');
      v.onloadeddata = v.onplaying = v.onpause = () => palco.classList.remove('carregando'); v.onwaiting = v.onseeking = () => palco.classList.add('carregando'); v.onseeked = () => v.readyState > 2 && palco.classList.remove('carregando');
      v.onerror = falhou; v.src = url('arquivo', i); palco.append(v, pontos()); v.focus();
      return;
    }
    // the small picture is there at once, the full one takes its place when it has arrived
    const pequena = new Image(), grande = new Image(); pequena.alt = ''; grande.alt = i.nome; pequena.className = 'pequena'; grande.className = 'grande'; pequena.src = url('mini', i);
    grande.onload = () => { palco.classList.remove('carregando'); pequena.remove(); }; grande.onerror = falhou; grande.src = url('foto', i);
    grande.onclick = (e) => { const z = palco.classList.toggle('perto'); if (z) mover(e); }; grande.onpointermove = (e) => palco.classList.contains('perto') && mover(e);
    const mover = (e) => { const q = palco.getBoundingClientRect(); grande.style.transformOrigin = `${((e.clientX - q.left) / q.width) * 100}% ${((e.clientY - q.top) / q.height) * 100}%`; };
    palco.append(pequena, grande, pontos());
    const seguinte = fotos()[n + 1]; if (seguinte && seguinte.tipo === 'foto') { const x = new Image(); x.src = url('foto', seguinte); }
  }
  function parar() { const v = $('palco').querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } $('palco').replaceChildren(); }
  function fecharFoto() { if ($('visor').open) $('visor').close(); }
  const passo = (d) => { const n = no + d; if (n >= 0 && n < fotos().length) verFoto(n); };
  $('visor').addEventListener('close', () => { parar(); const i = fotos()[no]; no = -1; if (i && !varios() && caminho) so(i); });   // the last one seen stays selected
  $('visor').addEventListener('click', (e) => { if (e.target === $('palco') || e.target === $('visor')) fecharFoto(); });
  $('visor').addEventListener('keydown', (e) => { if (e.target.tagName === 'VIDEO' && !e.metaKey && e.key === ' ') return; if (e.key === ' ' && !e.target.closest('.btn')) { e.preventDefault(); e.stopPropagation(); return fecharFoto(); } /* the same key opened it */ if (e.key === 'ArrowLeft') { e.preventDefault(); passo(-1); } if (e.key === 'ArrowRight') { e.preventDefault(); passo(1); } }, true);
  $('btAnterior').onclick = () => passo(-1); $('btProxima').onclick = () => passo(1); $('btFecharFoto').onclick = fecharFoto;
  $('btFotoBaixar').onclick = () => baixar([fotos()[no]], $('btFotoBaixar'));
  $('btFotoApagar').onclick = () => apagar([fotos()[no]], $('btFotoApagar'));
  $('visor').addEventListener('keydown', (e) => { if (e.target.closest('#visor') && (e.key === 'Delete' || e.key === 'Backspace') && !importada()) { e.preventDefault(); apagar([fotos()[no]]); } });
  $('btFotoFinder').onclick = () => chamar(null, 'abrirArquivo', fotos()[no].path, true);

  $('btVoltar').onclick = () => voltarPagina() || subir();
  $('ordem').onchange = (e) => { gosto.ordem = e.target.value; guardar(); desenhar(); };
  document.querySelectorAll('#vista .aba').forEach((b) => { b.onclick = () => { gosto.vista = b.dataset.vista; guardar(); desenhar(); }; });
  document.querySelectorAll('#tipos .aba').forEach((b) => { b.onclick = () => { tipo = b.dataset.tipo; sel.clear(); desenhar(); }; });
  addEventListener('keydown', (e) => { if (caminho && !document.querySelector('dialog[open]') && e.metaKey && e.key === 'ArrowUp') { e.preventDefault(); subir(); } });

  /** Two fingers in the viewer go through the photos; back from the first one leads to the folder. */
  const pelasFotos = { pode: (d) => d < 0 || no < fotos().length - 1, virar: (d) => (no + d < 0 ? fecharFoto() : passo(d)) };
  return { capa, desenho, jogarFora: () => { const x = puxando; fimDePuxar(); if (x) apagar(x.l.map((p) => itens.find((i) => i.path === p)).filter(Boolean)); }, abrir, atualizar, sair, baixar, espera, subir, pelasFotos, cabe, pairar, soltar, puxando: () => !!puxando, desenhados: () => feitos, aberta: () => caminho };
}
