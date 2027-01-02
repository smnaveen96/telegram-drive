// Tele2Drive interface (no Node: only window.api via preload)
import { criarGaleria } from './gallery.js';
import { criarLixo } from './bin.js';
import { vizinho, digitador } from './teclas.js';
import { criarDeslize } from './deslize.js';
import { CORES, corAtual, pintar } from './cor.js';
const $ = (id) => document.getElementById(id);
const api = window.api;
let estado = null;
let telaAtual = 'unidade';
let aba = 'qr';
let qrPedido = false;
let digitarChave = false;    // typing a key by hand instead of being guided
let editandoChave = false;   // user asked to change the key from the sign-in screen

const ver = (id, sim) => $(id).classList.toggle('oculto', !sim);
const num = (n) => Number(n || 0).toLocaleString('en-US');
const plural = (n, um, varios = um + 's') => `${num(n)} ${n === 1 ? um : varios}`;
// Same units as Finder (1 KB = 1000 bytes).
const fmt = (b) => {
  if (!b) return '0 KB';
  const u = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log10(b) / 3), u.length - 1);
  return `${(b / 1000 ** i).toFixed(i > 1 ? 1 : 0)} ${u[i]}`;
};
const quando = (t) => {
  const d = new Date(t);
  const hora = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `today at ${hora}` : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} at ${hora}`;
};

/** The three dots that mean "working on it". */
function pontos() { const d = document.createElement('span'); d.className = 'dots'; d.setAttribute('aria-hidden', 'true'); for (let i = 0; i < 3; i++) d.append(document.createElement('i')); return d; }

function toast(msg, erro, acao) {
  const t = $('toast');
  ($('visor').open ? $('visor') : document.body).append(t);   // above the viewer too
  t.textContent = msg;
  if (acao) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = acao[0]; b.onclick = () => { t.classList.add('oculto'); acao[1](); }; t.append(b); }
  t.className = 'toast' + (erro ? ' erro' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('oculto'), erro || acao ? 7000 : 3500);
}

const erroDe = (el) => el && el.closest('form') && el.closest('form').querySelector('.error');
function mostrarErro(el, msg) {
  const e = erroDe(el);
  if (!e) return toast(msg, true);
  e.textContent = msg; e.classList.remove('oculto');
}

/** Calls the main process. Errors go next to the form they belong to, otherwise to the toast. */
async function chamar(botao, fn, ...args) {
  if (botao) botao.disabled = true;
  // a button that needs a moment shows the three dots in place of its name
  let d = null;
  const demora = botao && botao.classList.contains('btn') && !botao.classList.contains('girando') ? setTimeout(() => { d = pontos(); botao.append(d); botao.classList.add('espera'); }, 180) : 0;
  const e = erroDe(botao);
  if (e) e.classList.add('oculto');
  try {
    const r = await api[fn](...args);
    if (!r.ok) { mostrarErro(botao, r.error); return null; }
    return r.data === undefined ? true : r.data;
  } finally { clearTimeout(demora); if (d) { d.remove(); botao.classList.remove('espera'); } if (botao) botao.disabled = false; }
}

/** Mac-style question. Resolves to true/false, or to the typed text when `campo` is given. */
function perguntar({ titulo, texto = '', sim, nao = 'Cancel', perigo = false, campo = null, valor = '' }) {
  const d = $('dlgPergunta');
  $('pergTitulo').textContent = titulo;
  $('pergTexto').textContent = texto;
  $('pergSim').textContent = sim; $('pergNao').textContent = nao;
  $('pergSim').classList.toggle('danger', perigo);
  ver('pergCampo', !!campo);
  $('pergRotulo').textContent = campo || '';
  $('pergEntrada').value = valor;
  d.returnValue = '';
  d.showModal();
  (campo ? $('pergEntrada') : perigo ? $('pergNao') : $('pergSim')).focus();
  if (valor) $('pergEntrada').select();
  return new Promise((ok) => d.addEventListener('close', () => {
    const aceito = d.returnValue === 'sim';
    ok(campo ? (aceito ? $('pergEntrada').value.trim() : '') : aceito);
  }, { once: true }));
}
$('pergNao').onclick = () => $('dlgPergunta').close('');

function abrirFolha(id) {
  const d = $(id);
  d.querySelectorAll('input').forEach((i) => { i.value = ''; });
  const e = d.querySelector('.error');
  if (e) e.classList.add('oculto');
  d.showModal();
}
document.querySelectorAll('[data-fechar]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('close', () => d.querySelectorAll('input[type=password]').forEach((i) => { i.value = ''; })));
// Return submits: the main button of each form does the work, the page never navigates.
document.querySelectorAll('form:not([method=dialog])').forEach((f) => f.addEventListener('submit', (e) => e.preventDefault()));

/** Slides the highlight behind the chosen button. The first time it is just placed, without moving. */
function deslizar(id) {
  const caixa = $(id), alvo = caixa.querySelector('button.ativo'), p = caixa.querySelector('.pill');
  if (!alvo || !alvo.offsetWidth) { p.classList.remove('pronto'); return; }
  const x = alvo.offsetLeft, y = alvo.offsetTop, w = alvo.offsetWidth, h = alvo.offsetHeight, chave = [x, y, w, h].join();
  if (p.dataset.em === chave && p.classList.contains('pronto')) return;
  p.dataset.em = chave;
  if (id !== 'menu') p.style.width = `${w}px`;   // in the sidebar the highlight always fills the row
  p.style.height = `${h}px`; p.style.transform = `translate(${x}px, ${y}px)`;
  if (!p.classList.contains('pronto')) { p.getBoundingClientRect(); p.classList.add('pronto'); }
}
new ResizeObserver(() => { deslizar('abas'); deslizar('filtros'); deslizar('tipos'); deslizar('vista'); }).observe(document.body);
// After a mouse click the button lets go of the keyboard focus. Otherwise the next key press, even a
// screenshot shortcut, draws a focus ring around it.
addEventListener('click', (e) => { const b = e.detail && e.target.closest && e.target.closest('button'); if (b && b === document.activeElement) b.blur(); });
// a soft light under the pointer on every glass control
addEventListener('pointermove', (e) => {
  const b = e.target.closest && e.target.closest('.btn, .nav, .sidebar-toggle');
  if (!b) return;
  const q = b.getBoundingClientRect();
  b.style.setProperty('--mx', `${e.clientX - q.left}px`); b.style.setProperty('--my', `${e.clientY - q.top}px`);
}, { passive: true });

const SINC = [$('btSincPastas'), $('btSincAqui')];   // on the drive page and inside a folder

const TELAS = { unidade: 'telaUnidade', pasta: 'telaPasta', lixo: 'telaLixo', sync: 'telaSync', opcoes: 'telaOpcoes' };
function mostrar(id) {
  for (const s of document.querySelectorAll('.tela')) s.classList.toggle('oculto', s.id !== id);
  for (const t of $('topo').children) t.classList.toggle('oculto', t.dataset.de !== id);
}

function render(s) {
  estado = s;
  $('inicio').classList.add('oculto');
  const logado = s.status === 'conectado' || s.status === 'montado';
  if (s.versao) $('versaoApp').textContent = 'v' + s.versao;
  document.body.classList.toggle('signed-out', !logado);
  document.querySelector('nav').classList.toggle('oculto', !logado);
  const nome = s.user ? (s.user.name || s.user.phone || 'Signed in') : '';
  const foto = (s.user && s.user.foto) || '';
  if ($('avatar').dataset.de !== nome + foto.length) {
    $('avatar').dataset.de = nome + foto.length;
    $('avatar').textContent = nome.replace(/^\+/, '').slice(0, 1).toUpperCase();
    if (foto) { const i = new Image(); i.alt = ''; i.src = foto; $('avatar').replaceChildren(i); }
  }
  $('contaNome').textContent = nome || 'Account';

  renderLogin(s, logado);
  if (logado) {
    qrPedido = false;
    mostrar(TELAS[telaAtual]);
  }
  renderUnidade(s);
  renderSync(s.sync || {});
  renderOpcoes(s);
  renderBarra();
  deslizar('menu'); deslizar('abas'); deslizar('filtros'); deslizar('tipos'); deslizar('vista');
  const conteudo = `${s.stats.files}|${s.stats.bytes}|${s.stats.dirs}`;
  if (galeria.aberta() && logado && render.conteudo !== conteudo) galeria.atualizar();
  render.conteudo = conteudo;
  if (logado && telaAtual === 'lixo') lixo.atualizar(s.lixo || {});

  const log = $('log');
  const fim = log.scrollTop + log.clientHeight >= log.scrollHeight - 10;
  log.textContent = s.log.join('\n');
  if (fim) log.scrollTop = log.scrollHeight;
}

// ---------- sign in ----------
function renderLogin(s, logado) {
  const semChave = !s.hasApi;
  const formChave = semChave || editandoChave;
  $('telaLogin').classList.toggle('modo-chave', semChave);
  if (logado) return;
  if (galeria.aberta()) galeria.sair();
  irPara('unidade');           // the sidebar is hidden while signed out: never leave another screen open
  mostrar('telaLogin');
  document.querySelector('#telaLogin h1').textContent = formChave ? 'Connect Telegram' : 'Sign in to Telegram';
  ver('passoGuia', formChave && !digitarChave);
  ver('passoChave', formChave && digitarChave);
  ver('btCancelarGuia', editandoChave);
  ver('linhaTrocarChave', s.variante === 'public' && !formChave);
  ver('passoReconectando', s.status === 'reconectando');
  $('dicaReconectando').textContent = s.semRede ? 'Telegram isn’t answering. Trying again, and your sign-in is still saved.' : 'Signing you in…';
  const inicio = s.status === 'desconectado' || s.status === 'aguardando-qr';
  ver('abas', inicio && !formChave);
  ver('passoQr', !formChave && inicio && aba === 'qr');
  ver('passoTel', !formChave && inicio && aba === 'tel');
  ver('passoCod', s.status === 'aguardando-codigo');
  ver('passoSenha', s.status === 'aguardando-senha');
  document.querySelectorAll('#abas .aba').forEach((x) => { x.classList.toggle('ativo', x.dataset.aba === aba); x.setAttribute('aria-pressed', x.dataset.aba === aba); });
  if (s.qr) $('qrImg').src = s.qr.dataUrl; else $('qrImg').removeAttribute('src');
  ver('qrCarregando', !s.qr);
  // the QR code starts by itself, no clicking needed
  if (s.hasApi && !formChave && aba === 'qr' && s.status === 'desconectado' && !qrPedido) { qrPedido = true; api.qrIniciar(); }
  if (s.status === 'aguardando-qr') qrPedido = true;
}
function normalizaTelefone(p) {
  const s = String(p || '').trim();
  let d = s.replace(/[^0-9]/g, '');
  if (s.startsWith('00')) d = d.slice(2); // 00xx -> +xx
  return d.length < 8 ? null : '+' + d;
}
$('tel').addEventListener('input', () => {
  const n = normalizaTelefone($('tel').value);
  $('telPrevia').textContent = n ? `The code will go to ${n}` : '';
});
document.querySelectorAll('#abas .aba').forEach((b) => b.addEventListener('click', () => {
  aba = b.dataset.aba;
  if (aba === 'tel') { api.qrCancelar(); setTimeout(() => $('tel').focus(), 50); }
  else qrPedido = false; // creates the QR code again
  if (estado) render(estado);
}));
api.aoErro((m) => { toast(m, true); qrPedido = aba === 'qr'; setTimeout(() => { qrPedido = false; if (estado) render(estado); }, 5000); });
$('btCodigo').onclick = async () => {
  if (!normalizaTelefone($('tel').value)) return mostrarErro($('btCodigo'), 'Enter the full number with its country code, for example +91 98765 43210.');
  const r = await chamar($('btCodigo'), 'enviarCodigo', $('tel').value);
  if (r) { $('dicaCod').textContent = r.viaApp ? 'Telegram sent the code to your Telegram app.' : 'Telegram sent the code by SMS.'; setTimeout(() => $('cod').focus(), 50); }
};
$('btVoltarTel').onclick = () => { aba = 'tel'; render({ ...estado, status: 'desconectado' }); };
$('btEntrar').onclick = async () => {
  const r = await chamar($('btEntrar'), 'entrar', $('cod').value);
  if (r && r.needPassword) setTimeout(() => $('senha').focus(), 50);
};
$('btSenha').onclick = async () => { if (await chamar($('btSenha'), 'senha', $('senha').value)) $('senha').value = ''; };
$('btOutraConta').onclick = () => { qrPedido = false; api.pararReconexao(); };

// ---------- navigation ----------
function irPara(tela, titulo) {
  if (telaAtual === 'lixo' && tela !== 'lixo') { telaAtual = tela; lixo.sair(); }
  telaAtual = tela;
  const nav = tela === 'pasta' ? 'unidade' : tela;   // a folder belongs to the drive
  anotar();
  document.querySelectorAll('.nav').forEach((x) => {
    x.classList.toggle('ativo', x.dataset.tela === nav);
    if (x.dataset.tela === nav) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
  });
}
function abrirTela(tela) {
  if (telaAtual !== tela) $('scroll').scrollTop = 0;
  if (galeria.aberta()) galeria.sair();
  irPara(tela);
  if (telaAtual === 'opcoes') carregarOpcoes();
  if (telaAtual === 'sync' && !conversas) carregarConversas();
  if (estado) render(estado);
}
document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => abrirTela(b.dataset.tela)));

api.aoTelaCheia((v) => document.body.classList.toggle('tela-cheia', v));
// home: the main page of the drive, from anywhere
const paraCasa = () => { if (telaAtual !== 'unidade') abrirTela('unidade'); $('scroll').scrollTop = 0; };
document.querySelectorAll('.casa').forEach((b) => { b.onclick = paraCasa; });
addEventListener('keydown', (e) => { if (e.metaKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'h' && !document.querySelector('dialog[open]') && !document.body.classList.contains('signed-out')) { e.preventDefault(); paraCasa(); } });

// ---------- back and forward through everything that was opened, each page where it was left ----------
const trilha = [{ tela: 'unidade', p: null, y: 0, n: 0 }]; let onde = 0;
const lugar = () => ({ tela: telaAtual, p: telaAtual === 'pasta' ? galeria.aberta() : null });
const aqui = () => { const a = trilha[onde], l = lugar(); return a.tela === l.tela && a.p === l.p; };
function anotar() {
  if (!aqui()) { trilha.splice(onde + 1); trilha.push({ ...lugar(), y: 0, n: 0 }); if (trilha.length > 80) trilha.shift(); onde = trilha.length - 1; }
  $('btAvancar').disabled = onde >= trilha.length - 1;
}
const podeIr = (d) => !!trilha[onde + d] && !document.body.classList.contains('signed-out');
async function ir(d) {
  if (!podeIr(d)) return false;
  const a = trilha[onde += d], y = a.y;
  if (!a.p) { abrirTela(a.tela); $('scroll').scrollTop = y; }
  else if (!await galeria.abrir(a.p, { y, n: a.n })) { trilha.splice(onde, 1); onde = Math.max(0, d > 0 ? onde - 1 : Math.min(onde, trilha.length - 1)); if (!aqui()) abrirTela('unidade'); anotar(); return true; }   // it was deleted or renamed
  anotar();
  const tela = document.querySelector('.tela:not(.oculto)');
  if (tela && !calmo.matches) tela.animate([{ transform: `translateX(${d * 26}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  return true;
}
$('scroll').addEventListener('scroll', () => { if (aqui()) { trilha[onde].y = $('scroll').scrollTop; trilha[onde].n = galeria.desenhados(); } }, { passive: true });
$('btAvancar').onclick = () => ir(1);
const noVisor = () => $('visor').open && !document.querySelector('dialog[open]:not(#visor)');
api.aoMoverDedos(criarDeslize({
  pode: (d) => (noVisor() ? galeria.pelasFotos.pode(d) : !document.querySelector('dialog[open]') && podeIr(d)),
  virar: (d) => (noVisor() ? galeria.pelasFotos.virar(d) : ir(d)),
}));
addEventListener('keydown', (e) => { if (e.metaKey && !e.altKey && (e.key === '[' || e.key === ']') && !document.querySelector('dialog[open]')) { e.preventDefault(); ir(e.key === '[' ? -1 : 1); } });
addEventListener('mouseup', (e) => { if ((e.button === 3 || e.button === 4) && !document.querySelector('dialog[open]')) ir(e.button === 3 ? -1 : 1); });

const galeria = criarGaleria({ $, ver, chamar, fmt, plural, deslizar, pontos, toast, perguntar,
  menu: (...a) => abrirMenu(...a), escolherPasta: (...a) => escolherPasta(...a), montada: () => !!(estado && estado.mounted), buscando: () => !!(estado && estado.sync && estado.sync.pastasAgora), enviarAqui: () => $('btEnviarAqui').click(), voltarPagina: () => podeIr(-1) && (ir(-1), true), abrirPagina: (nome) => {
  if (!nome) $('scroll').scrollTop = 0;
  irPara(nome ? 'pasta' : 'unidade', nome);
  if (estado) render(estado);
} });

const lixo = criarLixo({ $, ver, chamar, fmt, plural, toast, perguntar, menu: (...a) => abrirMenu(...a), capa: galeria.capa, desenho: galeria.desenho, naPagina: () => telaAtual === 'lixo', mudou: () => {},
  tique: (um, faixa) => { const t = document.createElement('span'), s = document.createElement('span'); t.className = 'tique'; s.className = 'sym s-check'; t.append(s); t.onclick = (e) => { e.stopPropagation(); if (e.shiftKey) faixa(); else um(); }; return t; } });

// ---------- sidebar: drag the edge to resize, drag it far left or use the button to hide ----------
const ALTO_TOPO = 60;   // the bar at the top, as in style.css
const LARGURA = { padrao: 200, min: 160, max: 340 };
const lateral = { largura: LARGURA.padrao, aberta: true };
try { Object.assign(lateral, JSON.parse(localStorage.getItem('lateral') || '{}')); } catch { /* first run */ }
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
/**
 * Opens or closes the sidebar over a grid of pictures. Letting the grid grow bit by bit lays out every picture again
 * on each frame, so the page takes its final shape at once and what is on screen glides there from where it was.
 */
function deslizarGrade(mudar) {
  const rolo = $('scroll'), lado = $('sidebar'), alto = innerHeight;
  const todos = [...$('topoPasta').children, ...$('telaPasta').querySelectorAll('#pastaEnvio, #pastaBaixa, #pastaEspera, #tipos, #ordem, #vista, #pastaVazia, .itens h2, .itens .tile, .capa, .foto > b')];
  const medir = () => todos.map((e) => e.getBoundingClientRect());
  const antes = medir(), lado0 = lado.getBoundingClientRect().left;   // where they are now, also halfway through a slide
  for (const e of [lado, ...todos]) for (const a of e.getAnimations()) if (a.id === 'lateral') a.cancel();
  for (const a of deslizarGrade.dentro || []) a.cancel();
  document.body.classList.add('salto', 'desliza');
  clearTimeout(deslizarGrade.fim); deslizarGrade.fim = setTimeout(() => document.body.classList.remove('desliza'), 430);
  mudar();
  // the picture at the top stays at the top
  const i0 = rolo.scrollTop > 0 ? todos.findIndex((e, i) => e.matches('.capa, .tile') && antes[i].bottom > ALTO_TOPO) : -1;
  if (i0 >= 0) rolo.scrollTop += todos[i0].getBoundingClientRect().top - antes[i0].top;
  const depois = medir(), lado1 = lado.getBoundingClientRect().left;
  document.body.classList.remove('salto');
  const o = { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)', id: 'lateral' }, dentro = deslizarGrade.dentro = [];
  lado.animate([{ transform: `translateX(${lado0 - lado1}px)` }, { transform: 'none' }], o);
  todos.forEach((e, i) => {
    const a = antes[i], d = depois[i];
    if (!d.width || !a.width || ((a.bottom < 0 || a.top > alto) && (d.bottom < 0 || d.top > alto))) return;
    if (e.classList.contains('capa')) {
      const k = a.width / d.width;
      e.animate([{ transformOrigin: '0 0', transform: `translate(${a.left - d.left}px, ${a.top - d.top}px) scale(${k})` }, { transformOrigin: '0 0', transform: 'none' }], o);
      // the badge and the file icon keep their size while the picture grows
      for (const f of e.querySelectorAll('.s-play, .s-doc, .tique, .papel > i, .dots')) dentro.push(f.animate([{ transform: `scale(${1 / k})` }, { transform: 'none' }], o));
    } else {
      const meio = e.matches('.tile, .foto > b, #pastaVazia') ? 0.5 : 0;   // these are centred, the rest starts at the left
      e.animate([{ transform: `translate(${a.left - d.left + (a.width - d.width) * meio}px, ${a.top - d.top}px)` }, { transform: 'none' }], o);
    }
  });
}
function aplicarLateral(guardar = true) {
  // The number of columns follows the window, not the sidebar: pictures get larger or smaller and keep their rows.
  const livre = innerWidth - 52 - LARGURA.padrao - 6;
  document.body.style.setProperty('--colunas', Math.max(2, Math.floor((livre + 5) / 123)));
  document.body.style.setProperty('--colunas-pastas', Math.max(2, Math.floor((livre + 22) / 130)));
  const abre = document.body.classList.contains('sidebar-hidden') === lateral.aberta;
  if (abre && telaAtual === 'pasta' && !$('itens').classList.contains('lista') && !calmo.matches) deslizarGrade(porLateral);
  else porLateral();
  if (guardar) localStorage.setItem('lateral', JSON.stringify(lateral));
}
const maxLateral = () => Math.max(LARGURA.min, Math.min(LARGURA.max, Math.round(innerWidth * 0.4)));
const caber = (x) => Math.max(LARGURA.min, Math.min(maxLateral(), Math.round(x)));
function porLateral() {
  const max = maxLateral();
  const px = Math.max(LARGURA.min, Math.min(max, lateral.largura || LARGURA.padrao));
  document.body.style.setProperty('--sidebar-w', `${px}px`);
  document.body.classList.toggle('sidebar-hidden', !lateral.aberta);
  $('sidebar').inert = !lateral.aberta;
  $('resizer').tabIndex = lateral.aberta ? 0 : -1;
  const r = $('resizer');
  r.setAttribute('aria-valuenow', px); r.setAttribute('aria-valuemin', LARGURA.min); r.setAttribute('aria-valuemax', max);
  const rotulo = lateral.aberta ? 'Hide sidebar' : 'Show sidebar';
  $('btSidebar').title = rotulo; $('btSidebar').setAttribute('aria-label', rotulo); $('btSidebar').setAttribute('aria-expanded', lateral.aberta);
}
const alternarLateral = () => { lateral.aberta = !lateral.aberta; aplicarLateral(); };
$('btSidebar').onclick = alternarLateral;
addEventListener('keydown', (e) => {   // the Mac's usual shortcut: Control-Command-S
  if (e.metaKey && e.ctrlKey && e.key.toLowerCase() === 's' && !document.body.classList.contains('signed-out')) { e.preventDefault(); alternarLateral(); }
});
$('resizer').addEventListener('pointerdown', (e) => {
  if (e.button) return;
  e.preventDefault();
  const folga = $('sidebar').getBoundingClientRect().right - e.clientX, antes = lateral.largura, corpo = document.body;
  const fim = new AbortController();
  let dobra = 0;
  // Far left hides the sidebar, and coming back in the same drag shows it again. Between the two points lies a gap,
  // so a hand that rests on the line does not make it flicker.
  const abrir = (sim) => {
    corpo.classList.add('dobra'); clearTimeout(dobra); dobra = setTimeout(() => corpo.classList.remove('dobra'), 430);
    lateral.aberta = sim; aplicarLateral(false);
  };
  // Ends on every way a drag can stop.
  const soltar = () => {
    if (fim.signal.aborted) return;
    fim.abort(); corpo.classList.remove('resizing');
    if (!lateral.aberta) lateral.largura = antes;   // next time it opens as wide as it was, not at its narrowest
    aplicarLateral();
  };
  const mover = (m) => {
    if (m.buttons === 0) return soltar();   // released outside the window
    const x = m.clientX + folga - 6;
    if (!lateral.aberta && x < LARGURA.min * 0.75) return;
    if (lateral.aberta && x <= LARGURA.min * 0.6) return abrir(false);
    lateral.largura = caber(x);
    if (lateral.aberta) aplicarLateral(false); else abrir(true);
  };
  // held by the page, not by the handle: the handle disappears with the sidebar
  try { corpo.setPointerCapture(e.pointerId); } catch { /* the listeners below are on the window anyway */ }
  corpo.classList.add('resizing');
  const o = { signal: fim.signal };
  addEventListener('pointermove', mover, o);
  for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, soltar, o);
});
$('resizer').addEventListener('dblclick', () => { lateral.largura = LARGURA.padrao; aplicarLateral(); });
$('resizer').addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -10, ArrowRight: 10 }[e.key];
  if (d) { e.preventDefault(); lateral.largura = caber(caber(lateral.largura) + d); aplicarLateral(); }
  else if (e.key === 'Enter') { e.preventDefault(); alternarLateral(); $('btSidebar').focus(); }
});
addEventListener('resize', () => aplicarLateral(false));
aplicarLateral(false);

// ---------- drive ----------
const subindo = (s) => ((s && s.activity) || []).filter((a) => a.type === 'enviando' || a.type === 'recebendo');
const baixando = (s) => ((s && s.activity) || []).filter((a) => a.type === 'salvando');
const enviando = (s) => subindo(s).reduce((n, a) => n + (a.conta || 1), 0);
function renderUnidade(s) {
  const m = s.mounted;
  const n = enviando(s);
  $('discoTitulo').textContent = 'Tele2Drive';
  $('discoPonto').classList.toggle('on', !!m);
  const uso = s.stats.files ? `${plural(s.stats.files, 'file')}, ${fmt(s.stats.bytes)}` : 'No files yet';
  $('discoSub').textContent = !m ? 'Not connected' : n ? (parado(s, 'envio') ? 'Uploads paused' : `Uploading ${plural(n, 'file')}`) : uso;
  ver('btMontar', !m); ver('btAbrir', !!m); ver('btDesmontar', !!m);
  renderEnvio(s, n); renderBaixa(s);
  const sinc = !!(s.sync && s.sync.pastasAgora);
  for (const b of SINC) b.classList.toggle('girando', sinc);
  $('btSincPastas').title = $('btSincAqui').title = sinc ? 'Syncing…' : s.sync && s.sync.pastasUltimo ? `Sync now. Last checked ${quando(s.sync.pastasUltimo)}` : 'Sync now';
  if (galeria.aberta()) galeria.espera();
  desenharTransferencias(s.activity || []);
  desenharPastas((s.sync && s.sync.pastas) || [], !!m, !!(s.sync && s.sync.marcadas && s.sync.ultimo));
}

const TIPO = { enviando: 'Uploading', recebendo: 'Copying', baixando: 'Downloading', salvando: 'Downloading' };
const linhasTransf = new Map();
/** Rows are kept and updated in place: rebuilding them several times a second made Cancel miss clicks. */
function desenharTransferencias(lista) {
  ver('blocoTransf', lista.length > 0);
  const curso = emCurso();
  ver('acoesTransf', curso.length > 0);
  $('btPausarTudo').textContent = curso.length && curso.every((q) => parado(estado, q)) ? 'Resume' : 'Pause';
  ver('avisoTransf', lista.some((a) => a.type !== 'baixando' && a.type !== 'salvando' && !String(a.id).startsWith('bxf:')));
  const vivos = new Set(lista.map((a) => String(a.id)));
  for (const [id, el] of linhasTransf) if (!vivos.has(id)) { el.remove(); linhasTransf.delete(id); }
  for (const a of lista) {
    const id = String(a.id);
    let el = linhasTransf.get(id);
    if (!el) {
      el = document.createElement('div');
      el.innerHTML = '<div class="row-text"><b></b><small></small></div><button class="btn"></button><div class="bar"><i></i></div>';
      linhasTransf.set(id, el);
      $('atividade').appendChild(el);
    }
    const falhou = a.type === 'falhou', qual = a.type === 'salvando' ? 'baixa' : a.type === 'enviando' ? 'envio' : '', pausa = !!qual && parado(estado, qual);
    el.className = 'row transfer' + (falhou ? ' falhou' : '') + (pausa ? ' parado' : '');
    const nome = el.querySelector('b');
    nome.textContent = String(a.name).split('/').pop(); nome.title = a.name;
    el.querySelector('small').textContent = falhou ? (a.error || 'Upload failed. Copy the file again.')
      : pausa ? `Paused, ${a.done ? `${fmt(a.done)} of ` : ''}${fmt(a.total)}`
      : a.type === 'salvando' && !a.done ? `Waiting to download, ${fmt(a.total)}`
      : a.type === 'enviando' && !a.done ? `Waiting to upload, ${fmt(a.total)}`
      : `${TIPO[a.type] || 'Working'}, ${fmt(a.done)}${a.total ? ` of ${fmt(a.total)}` : ''}`;
    const bt = el.querySelector('.btn');
    bt.classList.toggle('oculto', !(a.cancelavel || a.descartavel));
    bt.textContent = a.descartavel ? 'Dismiss' : 'Cancel';
    bt.onclick = async () => { if (!a.descartavel && a.total > MUITO && !await certeza([a], [qual])) return; if (qual && (qual === 'envio' ? subindo(estado) : baixando(estado)).length === 1) desistiu[qual] = true; chamar(bt, a.descartavel ? 'descartarFalha' : 'cancelarTransferencia', a.id); };
    el.querySelector('.bar').classList.toggle('oculto', falhou || !a.done);
    // set from script: the page's security policy blocks style="" written in HTML
    el.querySelector('i').style.transform = `scaleX(${a.total ? Math.min(1, a.done / a.total) : 0})`;
  }
}

let pastasAssin = '';
const ladrilhos = new Map();
let marcada = null;   // the folder selected on the drive page
function selecionarPasta(p) { marcada = p; for (const [k, b] of ladrilhos) { b.classList.toggle('sel', k === p); b.setAttribute('aria-pressed', k === p); } }
$('scroll').addEventListener('pointerdown', (e) => { if (marcada && !e.target.closest('.tile-box')) selecionarPasta(null); });
const digitarPasta = digitador();
addEventListener('keydown', (e) => {
  if ($('telaUnidade').classList.contains('oculto') || document.querySelector('dialog[open], .menu:popover-open') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const els = [...$('pastasGrade').querySelectorAll('.tile')], nomes = els.map((b) => b.parentNode.dataset.pasta), feito = () => e.preventDefault();
  const ir = (b) => { if (!b) return; selecionarPasta(b.parentNode.dataset.pasta); if ($('pastasGrade').contains(document.activeElement)) document.activeElement.blur(); b.scrollIntoView({ block: 'nearest' }); };
  if (e.metaKey && e.shiftKey && e.key.toLowerCase() === 'n') { feito(); $('btNovaPasta').click(); }
  else if (e.metaKey && (e.key.toLowerCase() === 'o' || e.key === 'ArrowDown')) { if (marcada) { feito(); const p = marcada; selecionarPasta(null); galeria.abrir(p); } }
  else if (e.metaKey || e.ctrlKey || e.altKey) return;
  else if (e.target.closest('button') && !e.target.closest('.tile') && (e.key === 'Enter' || e.key === ' ')) return;
  else if (e.key === 'Escape') selecionarPasta(null);
  else if (e.key === 'Enter' && marcada) { feito(); if (marcada !== '/Telegram' && estado.mounted) renomearPasta(marcada); }
  else if (e.key.startsWith('Arrow') && els.length && !e.target.closest('#resizer')) { feito(); ir(vizinho(els, ladrilhos.get(marcada), e.key)); }
  else { const k = digitarPasta(e, nomes.map((n) => n.slice(1))); if (k !== null) { feito(); ir(els[k]); } }
});
function desenharPastas(lista, montada, temImportados) {
  const buscando = !!(estado.sync && estado.sync.pastasAgora);
  const assin = JSON.stringify([lista, montada, temImportados, buscando]);
  if (assin === pastasAssin) return;
  pastasAssin = assin;
  const dentro = lista.filter((p) => !p.off && !p.apagado).map((p) => ({ path: p.path, nome: p.path.slice(1), info: p.arquivos ? plural(p.arquivos, 'file') : 'Empty' }));
  if (temImportados) dentro.push({ path: '/Telegram', nome: 'Telegram', info: 'Imported' });
  const fora = lista.filter((p) => (p.off || p.apagado) && !p.lixo);

  // tiles are kept and updated in place, so a new file count never interrupts a hover or a click
  const vivas = new Set(dentro.map((p) => p.path));
  for (const [k, b] of ladrilhos) if (!vivas.has(k)) { b.parentNode.remove(); ladrilhos.delete(k); }
  dentro.forEach((p, i) => {
    let b = ladrilhos.get(p.path);
    if (!b) {
      const caixa = document.createElement('div'); caixa.className = 'tile-box';
      b = document.createElement('button');
      b.innerHTML = '<svg class="folder" viewBox="0 0 96 78" aria-hidden="true"></svg><b></b><small></small>';
      // a real copy, not <use>: only then can the front of the folder move
      b.querySelector('svg').append(...[...$('i-folder').children].map((n) => n.cloneNode(true)));
      b.onclick = () => selecionarPasta(p.path); b.ondblclick = () => { selecionarPasta(null); galeria.abrir(p.path); };   // as in Finder
      const mais = document.createElement('button');
      mais.className = 'more'; mais.innerHTML = '<span class="sym s-more" aria-hidden="true"></span>';
      caixa.append(b, mais);
      const menu = (x, y) => menuDaPasta(p.path, x, y);
      mais.onclick = () => { const q = mais.getBoundingClientRect(); menu(q.right, q.bottom + 4); };
      caixa.oncontextmenu = (e) => { e.preventDefault(); menu(e.clientX, e.clientY); };
      caixa.dataset.pasta = p.path;
      ladrilhos.set(p.path, b);
    }
    b.className = 'tile' + (p.info === 'Empty' ? ' vazia' : '') + (marcada === p.path ? ' sel' : '');
    b.title = p.nome;
    b.querySelector('b').textContent = p.nome;
    b.querySelector('small').textContent = p.info;
    b.setAttribute('aria-label', `${p.nome}, ${p.info}`);
    const mais = b.nextSibling;
    mais.title = 'More'; mais.setAttribute('aria-label', `More for ${p.nome}`);
    const caixa = b.parentNode;
    if ($('pastasGrade').children[i] !== caixa) $('pastasGrade').insertBefore(caixa, $('pastasGrade').children[i] || null);
  });
  ver('pastasEspera', !dentro.length && buscando); ver('semPastas', !dentro.length && !buscando);

  ver('blocoFora', fora.length > 0);
  $('listaFora').replaceChildren(...fora.map((p) => {
    const nome = p.path.slice(1);
    const el = document.createElement('div');
    el.className = 'row';
    el.innerHTML = '<div class="row-text"><b></b><small></small></div>';
    el.querySelector('b').textContent = nome;
    el.querySelector('small').textContent = p.apagado ? 'Its channel was deleted in Telegram' : '';
    const botao = (txt, fn) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = txt; b.onclick = () => fn(b); el.appendChild(b); };
    botao('Forget…', async (b) => {
      if (!await perguntar({ titulo: `Forget “${nome}”?`, texto: 'It leaves this list. Its Telegram channel and files are not touched.', sim: 'Forget' })) return;
      if (await chamar(b, 'esquecerPasta', p.chave)) toast(`“${nome}” removed from the list.`);
    });
    if (!p.apagado) botao('Bring back', async (b) => { if (await chamar(b, 'reativarPasta', p.chave)) toast(`“${nome}” is back. Its files appear as they load.`); });
    return el;
  }));
}
// ---------- menus: right-click, or the three dots ----------
/** `itens` holds [icon, name, action, danger], null for a line, false for what does not apply here. */
function abrirMenu(itens, x, y, aoFechar) {
  const m = $('menuPasta'), l = itens.filter((i) => i !== false && i !== undefined);
  if (m.matches(':popover-open')) m.hidePopover();
  m.replaceChildren(...l.map((i, n) => {
    if (!i) { const r = document.createElement('hr'); if (!n || !l[n - 1] || n === l.length - 1) r.hidden = true; return r; }
    const b = document.createElement('button'), s = document.createElement('span');
    b.setAttribute('role', 'menuitem'); s.className = `sym s-${i[0]}`; s.setAttribute('aria-hidden', 'true'); b.append(s, document.createTextNode(i[1])); b.dataset.acao = i[0];
    if (i[3]) b.className = 'perigo';
    b.onclick = () => { m.hidePopover(); i[2](); };
    return b;
  }));
  m.showPopover();
  if (aoFechar) m.addEventListener('beforetoggle', (e) => e.newState === 'closed' && aoFechar(), { once: true });
  m.style.left = `${Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8))}px`;
}
$('menuPasta').addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  const m = $('menuPasta');
  if (!m.matches(':popover-open') || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  const l = [...m.querySelectorAll('button')], i = l.indexOf(document.activeElement);
  l[(e.key === 'ArrowDown' ? i + 1 : i < 0 ? l.length - 1 : i - 1 + l.length) % l.length].focus();
});
addEventListener('scroll', () => $('menuPasta').matches(':popover-open') && $('menuPasta').hidePopover(), true);

function menuDaPasta(p, x, y) {
  const importados = p === '/Telegram';   // that one is made by the app
  abrirMenu([
    ['eye', 'Open', () => galeria.abrir(p)],
    !importados && ['upload', 'Upload here…', () => escolherEEnviar(null, p)],
    ['download', 'Download', () => galeria.baixar([{ path: p }])],
    !!estado.mounted && ['finder', 'Open in Finder', () => chamar(null, 'abrirPasta', p)],
    !importados && null,
    !importados && !!estado.mounted && ['rename', 'Rename…', () => renomearPasta(p)],
    !importados && ['trash', 'Remove from drive…', () => tirarPasta(p), true],
  ], x, y);
}
async function renomearPasta(de) {
  const atual = de.slice(1);
  if (enviando(estado)) return toast('Wait for the uploads to finish, then rename the folder.', true);
  const nome = await perguntar({ titulo: 'Rename folder', texto: 'Its Telegram channel gets the new name too.', sim: 'Rename', campo: 'Name', valor: atual });
  if (nome && nome !== atual && await chamar(null, 'renomearPasta', de, nome)) toast(`Renamed to “${nome}”.`);
}
async function tirarPasta(p) {
  if (!await perguntar({ titulo: `Remove “${p.slice(1)}” from the drive?`, texto: 'Its files stay in your Telegram, and you can bring the folder back from the list at the bottom of this page.', sim: 'Remove', perigo: true })) return;
  if (await chamar(null, 'tirarPasta', p)) toast(`“${p.slice(1)}” removed from the drive.`);
}
for (const bt of SINC) bt.onclick = async () => {
  SINC.forEach((b) => b.classList.add('girando'));
  const r = await chamar(bt, 'sincronizarPastas');
  SINC.forEach((b) => b.classList.remove('girando'));
  if (!r) return;
  if (galeria.aberta()) await galeria.atualizar();
  const n = r.novos || 0;
  toast(n ? `${plural(n, 'new file')} added.` : r.arquivos < 0 ? `${plural(-r.arquivos, 'deleted file')} removed.` : 'Everything is up to date.');
};
$('btMontar').onclick = async () => {
  await chamar($('btMontar'), 'montar');
};
$('btAbrir').onclick = () => chamar(null, 'abrirUnidade');
$('btDesmontar').onclick = async () => {
  const n = subindo(estado).filter((a) => !a.daqui).length;   // files added in this window go on without the drive
  if (!await perguntar(n
    ? { titulo: 'Disconnect during an upload?', texto: `${plural(n, 'file')} not on Telegram yet. The upload stops until you connect again.`, sim: 'Disconnect', perigo: true }
    : { titulo: 'Disconnect the drive?', texto: 'It disappears from Finder until you connect it again. Your files stay in Telegram.', sim: 'Disconnect' })) return;
  chamar($('btDesmontar'), 'desmontar');
};
$('btNovaPasta').onclick = async () => {
  const nome = await perguntar({ titulo: 'New folder', texto: 'It is stored as a private channel in your Telegram.', sim: 'Create', campo: 'Name' });
  if (nome && await chamar($('btNovaPasta'), estado.mounted ? 'novaPasta' : 'novaPastaEm', ...(estado.mounted ? [nome] : ['/', nome]))) toast(`“${nome}” created. It appears here in a moment.`);
};

// ---------- upload: the button, or files dropped on the window ----------
let faltavam = 0, falhasAntes = 0;
const parado = (s, qual) => !!(s && s.pausa && s.pausa[qual]);
/** The progress line of a folder: what is on its way, with Pause and Cancel right there. */
const lotes = {};   // everything since the line appeared, finished files too: the bar only moves forward
function linhaDeEnvio(id, verbo, n, total, feito, pausa) {
  ver(id, n > 0);
  if (!n) { delete lotes[id]; return; }
  const lote = lotes[id] || (lotes[id] = { tudo: 0, antes: 0 });
  lote.tudo += Math.max(0, total - lote.antes); lote.antes = total;
  $(id).classList.toggle('parado', pausa);
  $(id + 'Texto').textContent = `${pausa ? `${verbo} paused,` : verbo} ${plural(n, 'file')}, ${fmt(total - feito)} left`;
  $(id + 'Barra').style.transform = `scaleX(${lote.tudo ? Math.min(1, Math.max(0, 1 - (total - feito) / lote.tudo)) : 0})`;
  const b = $(id).querySelector('[data-pausa]'), nome = `${pausa ? 'Resume' : 'Pause'} ${verbo === 'Uploading' || verbo === 'Upload' ? 'uploads' : 'downloads'}`;
  b.title = pausa ? 'Resume' : 'Pause'; b.setAttribute('aria-label', nome);
  b.firstElementChild.className = `sym ${pausa ? 's-play' : 's-pause'}`;
}
const desistiu = { envio: false, baixa: false };   // cancelled by hand: then it did not "finish"
function renderEnvio(s, n) {
  const l = subindo(s), total = l.reduce((a, x) => a + (x.total || 0), 0), feito = l.reduce((a, x) => a + (x.done || 0), 0), pausa = parado(s, 'envio');
  linhaDeEnvio('pastaEnvio', pausa ? 'Upload' : 'Uploading', n, total, feito, pausa);
  const falhas = (s.activity || []).filter((a) => a.type === 'falhou' && !String(a.id).startsWith('bxf:')).length;
  if (faltavam && !n) { if (desistiu.envio) toast('Upload cancelled.'); else toast(falhas > falhasAntes ? 'Some files were not uploaded. See Transfers.' : 'Upload finished.', falhas > falhasAntes); }
  if (!n) { falhasAntes = falhas; desistiu.envio = false; }
  faltavam = l.some((a) => a.daqui) ? n : n && faltavam;
}
let baixavam = 0, baixasRuins = 0;
function renderBaixa(s) {
  const l = baixando(s), n = l.reduce((a, x) => a + (x.conta || 1), 0), total = l.reduce((a, x) => a + x.total, 0), feito = l.reduce((a, x) => a + x.done, 0), pausa = parado(s, 'baixa');
  const ruins = (s.activity || []).filter((a) => String(a.id).startsWith('bxf:')).length;
  linhaDeEnvio('pastaBaixa', pausa ? 'Download' : 'Downloading', n, total, feito, pausa);
  if (baixavam && !n) { if (desistiu.baixa) toast('Download cancelled.'); else toast(ruins > baixasRuins ? 'Some files were not downloaded. See Transfers.' : 'Download finished.', ruins > baixasRuins, ['Show', () => chamar(null, 'mostrarBaixado')]); }
  if (!n) { baixasRuins = ruins; desistiu.baixa = false; }
  baixavam = n;
}
for (const b of document.querySelectorAll('.envio-ver')) b.onclick = () => { galeria.sair(); irPara('unidade'); render(estado); $('scroll').scrollTop = 0; };
for (const b of document.querySelectorAll('[data-pausa]')) b.onclick = () => chamar(null, 'pausarTransferencias', b.dataset.pausa, !parado(estado, b.dataset.pausa));
for (const b of document.querySelectorAll('[data-cancela]')) b.onclick = () => cancelarTudo([b.dataset.cancela]);
/** A small cancel is done at once. When there is something to lose, more than 20 MB or more than 5 files, it asks first. */
const MUITO = 20e6;
async function certeza(l, quais) {
  const n = l.reduce((t, a) => t + (a.conta || 1), 0), total = l.reduce((t, a) => t + (a.total || 0), 0), feito = l.reduce((t, a) => t + (a.done || 0), 0);
  if (total <= MUITO && n <= 5) return true;
  const sobe = quais.includes('envio'), desce = quais.includes('baixa'), que = sobe && desce ? 'transfer' : sobe ? 'upload' : 'download';
  return perguntar({ titulo: n === 1 ? `Cancel this ${que}?` : `Cancel ${n.toLocaleString('en-US')} ${que}s?`, texto: `${fmt(feito)} of ${fmt(total)} is done. Starting again later begins from zero.`, sim: `Cancel ${que}${n === 1 ? '' : 's'}`, nao: 'Keep going', perigo: true });
}
/** Files added in this window are only copies, so they stop at once. A file moved in from Finder may be the only one: ask first. */
async function cancelarTudo(quais) {
  const n = quais.includes('envio') ? subindo(estado).filter((a) => !a.daqui).reduce((t, a) => t + (a.conta || 1), 0) : 0;
  if (n && !await perguntar({ titulo: 'Cancel uploads?', texto: `${plural(n, 'file')} added from Finder ${n === 1 ? 'is' : 'are'} not on Telegram yet and will be removed from the drive. Make sure you still have the originals.`, sim: 'Cancel uploads', nao: 'Keep going', perigo: true })) return;
  const vai = (q) => (q === 'envio' ? subindo(estado) : baixando(estado));
  if (!n && !await certeza(quais.flatMap(vai), quais)) return;
  for (const q of quais) if (vai(q).length) { desistiu[q] = true; await chamar(null, 'cancelarTudo', q); }
}
const emCurso = () => [subindo(estado).length && 'envio', baixando(estado).length && 'baixa'].filter(Boolean);
$('btPausarTudo').onclick = async () => { const q = emCurso(), sim = !q.every((x) => parado(estado, x)); for (const x of q) await chamar(null, 'pausarTransferencias', x, sim); };
$('btCancelarTudo').onclick = () => cancelarTudo(emCurso());
const nomeDe = (p) => p.split('/').pop();
const recebe = (p) => !!p && p !== '/Telegram' && !p.startsWith('/Telegram/');   // that one holds imported chats
function avisarEnvio(r, p) {
  if (!r || r.cancelado) return;
  const ja = r.repetidos ? `${plural(r.repetidos, 'file')} already there` : '';
  if (r.novos) toast(`Uploading ${plural(r.novos, 'file')}${p === '/' ? '' : ` to “${nomeDe(p)}”`}.${ja ? ` ${ja}.` : ''}`);
  else if (r.ilegiveis) toast('These files could not be read. See Transfers.', true);
  else toast(ja ? `${ja}. Nothing to upload.` : 'No files to upload.');
}
/** Asks for a folder of the drive. Resolves to its path, or to '' when cancelled. */
function escolherDestino() {
  const pastas = ((estado.sync && estado.sync.pastas) || []).filter((p) => !p.off && !p.apagado).map((p) => p.path);
  return pastas.length ? escolherPasta('Upload to', pastas) : pedirPasta();
}
/** `criar`: a new folder is made right away, because something is about to be moved into it. */
function escolherPasta(titulo, pastas, criar) {
  const d = $('dlgDestino');
  $('tDestino').textContent = titulo;
  return new Promise((ok) => {
    let escolha = '';
    const linha = (nome, icone, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'destino'; b.append(icone, document.createTextNode(nome)); b.onclick = () => { escolha = fn; d.close(); }; return b; };
    const pasta = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 96 78'); s.setAttribute('class', 'folder mini'); s.setAttribute('aria-hidden', 'true'); s.append(...[...$('i-folder').children].map((n) => n.cloneNode(true))); return s; };
    const mais = document.createElement('span'); mais.className = 'sym s-plus';
    const nova = async () => { const p = await pedirPasta(); return p && criar ? (await chamar(null, 'novaPastaEm', '/', p.slice(1)) ? p : '') : p; };
    $('destinos').replaceChildren(...pastas.map((p) => { const b = linha(p.split('/').pop(), pasta(), p); b.style.paddingLeft = `${12 + (p.split('/').length - 2) * 22}px`; return b; }), linha('New folder', mais, nova));
    d.addEventListener('close', async () => ok(typeof escolha === 'function' ? await escolha() : escolha), { once: true });
    d.showModal();
  });
}
async function pedirPasta() {
  const nome = await perguntar({ titulo: 'New folder', texto: 'It is stored as a private channel in your Telegram.', sim: 'Continue', campo: 'Name' });
  return nome ? `/${nome}` : '';
}
async function escolherEEnviar(botao, p) { if (p) avisarEnvio(await chamar(botao, 'escolherArquivos', p), p); }
$('btEnviar').onclick = async () => escolherEEnviar($('btEnviar'), await escolherDestino());
$('btEnviarAqui').onclick = () => escolherEEnviar($('btEnviarAqui'), galeria.aberta());

let alvo = null, fimArrasto = 0;
const temArquivos = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
/** Where a drop would land: {p} a folder, {p: '/'} the drive page itself, null where nothing can be dropped. */
function destinoDe(e) {
  if (!estado || !(estado.status === 'conectado' || estado.status === 'montado') || document.querySelector('dialog[open]')) return null;
  const cesto = galeria.puxando() && e.target.closest && e.target.closest('[data-tela=lixo]');
  if (cesto) return { p: 'bin:', el: cesto };
  const bloco = e.target.closest && e.target.closest('[data-pasta]');
  if (bloco) return recebe(bloco.dataset.pasta) ? { p: bloco.dataset.pasta, el: bloco } : null;
  if (telaAtual === 'pasta') return recebe(galeria.aberta()) ? { p: galeria.aberta() } : null;
  return telaAtual === 'unidade' ? { p: '/' } : null;
}
function marcar(d) {
  if (alvo && alvo.el && (!d || alvo.el !== d.el)) alvo.el.classList.remove('alvo');
  if (d && d.el) d.el.classList.add('alvo');
  alvo = d;
  ver('soltar', !!d);
  if (d) $('soltarTexto').textContent = d.p === '/' ? 'Drop to upload' : d.p === 'bin:' ? 'Move to Bin' : `${d.verbo || 'Upload'} to “${nomeDe(d.p)}”`;
}
// the page is never replaced by a dropped file, wherever it lands
addEventListener('dragover', (e) => {
  e.preventDefault();
  const nosso = galeria.puxando(); let d = temArquivos(e) || nosso ? destinoDe(e) : null;
  if (nosso) { galeria.pairar(d && d.el && d.p !== 'bin:' ? d.p : null); if (d && d.p !== 'bin:' && (d.p === '/' || !galeria.cabe(d.p, e.altKey))) d = null; if (d) d.verbo = e.altKey ? 'Copy' : 'Move'; }
  if (e.dataTransfer) e.dataTransfer.dropEffect = !d ? 'none' : nosso && !e.altKey ? 'move' : 'copy';
  if (JSON.stringify([d && d.p, d && d.verbo]) !== JSON.stringify([alvo && alvo.p, alvo && alvo.verbo]) || (d && alvo && d.el !== alvo.el)) marcar(d);
  // dragover repeats all the time; when it stops, the files have left the window
  clearTimeout(fimArrasto); fimArrasto = setTimeout(() => marcar(null), 600);
});
addEventListener('dragleave', (e) => { if (!e.relatedTarget) { clearTimeout(fimArrasto); marcar(null); } });
addEventListener('drop', async (e) => {
  e.preventDefault(); clearTimeout(fimArrasto);
  if (galeria.puxando()) { const x = destinoDe(e), copia = e.altKey; marcar(null); if (x && x.p === 'bin:') return galeria.jogarFora(); if (x && x.p !== '/' && galeria.cabe(x.p, copia)) galeria.soltar(x.p, copia); return; }
  const d = temArquivos(e) ? destinoDe(e) : null;
  marcar(null);
  if (!d) return;
  // both must be read before the first wait: the browser empties the drop right after
  const soPastas = [...e.dataTransfer.items].filter((i) => i.kind === 'file').every((i) => { const x = i.webkitGetAsEntry && i.webkitGetAsEntry(); return x && x.isDirectory; });
  const caminhos = [...e.dataTransfer.files].map((f) => api.caminhoDe(f)).filter(Boolean);
  if (!caminhos.length) return toast('These items are not files on this Mac. Save them in Finder first.', true);
  const p = d.p === '/' && !soPastas ? await escolherDestino() : d.p;   // folders keep their own name, loose files need one
  if (p) avisarEnvio(await chamar(null, 'enviarArquivos', p, caminhos), p);
});

// ---------- import ----------
let conversas = null;
let salvas = new Set();      // chats chosen when the list was loaded or last saved
const mudou = () => !!conversas && conversas.some((c) => !!c.on !== salvas.has(c.key));
function renderSync(sy) {
  ver('blocoSync', !!(sy.marcadas || sy.rodando));
  const p = sy.progresso;
  $('syncStatus').textContent = sy.rodando ? (p ? `Importing from ${p.conversa}` : 'Checking') : plural(sy.marcadas || 0, 'chat') + ' in the drive';
  $('syncProxima').textContent = sy.rodando ? (p ? `${num(p.novos)} new, ${num(p.vistos)} checked` : '') : sy.ultimo ? `Last checked ${quando(sy.ultimo)}` : '';
  ver('syncBarra', !!sy.rodando);
  $('btSincronizar').disabled = !!sy.rodando;
  if (document.activeElement !== $('syncFreq') && document.activeElement !== $('syncHorario')) {
    const v = !sy.auto ? 'off' : sy.modo === 'horario' ? 'horario' : String(sy.intervaloMin || 15);
    garantirOpcao($('syncFreq'), v, v === '1440' ? 'Every 24 hours' : `Every ${v} minutes`);
    if (sy.horario) $('syncHorario').value = sy.horario;
    ver('syncHorario', v === 'horario');
  }
}
function garantirOpcao(sel, valor, rotulo) {
  if (![...sel.options].some((o) => o.value === valor)) sel.add(new Option(rotulo, valor));
  sel.value = valor;
}
async function salvarAgenda() {
  const v = $('syncFreq').value;
  ver('syncHorario', v === 'horario');
  if (v === 'horario' && !$('syncHorario').value) return;
  const o = { conversas: [], auto: v !== 'off' };
  if (v === 'horario') Object.assign(o, { modo: 'horario', horario: $('syncHorario').value });
  else if (v !== 'off') Object.assign(o, { modo: 'intervalo', intervaloMin: Number(v) });
  await chamar(null, 'salvarSync', o);
}
$('syncFreq').addEventListener('change', salvarAgenda);
$('syncHorario').addEventListener('change', salvarAgenda);

const FILTROS = {
  meus: (c) => c.kind === 'salvas' || !!c.criador || !!c.pasta,
  grupos: (c) => c.kind === 'grupo',
  canais: (c) => c.kind === 'canal',
  todos: () => true,
};
let filtro = localStorage.getItem('filtro');
if (!FILTROS[filtro]) filtro = 'meus';
function desenharFiltros() {
  document.querySelectorAll('#filtros .aba').forEach((b) => {
    const on = b.dataset.filtro === filtro;
    b.classList.toggle('ativo', on); b.setAttribute('aria-pressed', on);
    b.querySelector('small').textContent = conversas ? num(conversas.filter(FILTROS[b.dataset.filtro]).length) : '';
  });
  deslizar('filtros');
}
function filtrar(f) { filtro = f; localStorage.setItem('filtro', f); desenharFiltros(); if (conversas) desenharConversas(); }
document.querySelectorAll('#filtros .aba').forEach((b) => { b.onclick = () => filtrar(b.dataset.filtro); });

const TIPO_CONVERSA = { salvas: '', canal: 'Channel', grupo: 'Group' };
function msgConversas(txt) {
  const p = document.createElement('p'); p.className = 'msg'; p.textContent = txt;
  $('listaConv').replaceChildren(p);
}
function desenharConversas() {
  const f = $('filtroConv').value.trim().toLowerCase();
  const achadas = conversas.filter((c) => !f || c.title.toLowerCase().includes(f));
  const lista = achadas.filter(FILTROS[filtro]).sort((a, b) => !!b.pasta - !!a.pasta);
  if (!lista.length) {
    msgConversas(f ? 'No chats match your search here.' : 'No chats here.');
    if (achadas.length) {
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Look in all chats'; b.onclick = () => filtrar('todos');
      $('listaConv').firstChild.append(b);
    }
    return;
  }
  $('listaConv').replaceChildren(...lista.map((c) => {
    const el = document.createElement('label');
    el.className = 'row';
    if (c.pasta) {   // already a folder of the drive: nothing to choose
      el.className = 'row pasta';
      el.innerHTML = '<svg class="mini" viewBox="0 0 96 78" aria-hidden="true"><use href="#i-folder"/></svg><span class="row-text"><b></b></span><small></small>';
      el.querySelector('b').textContent = c.title;
      el.querySelector('small').textContent = c.pasta === 'dentro' ? 'In your drive' : 'Not in the drive';
      return el;
    }
    el.innerHTML = '<input type="checkbox" class="check"><span class="row-text"><b></b></span><small></small>';
    const i = el.querySelector('input');
    i.checked = !!c.on;
    i.onchange = () => { c.on = i.checked; renderBarra(); };
    el.querySelector('b').textContent = c.title;
    el.querySelector('small').textContent = c.kind !== 'salvas' && c.criador ? `Your ${(TIPO_CONVERSA[c.kind] || 'chat').toLowerCase()}` : TIPO_CONVERSA[c.kind] || '';
    return el;
  }));
}
function renderBarra() {
  const aberta = telaAtual === 'sync' && mudou() && !!estado && !document.body.classList.contains('signed-out');
  ver('barraEscolha', aberta);
  if (!aberta) return;
  const novas = conversas.filter((c) => c.on && !salvas.has(c.key)).length;
  const tiradas = conversas.filter((c) => !c.on && salvas.has(c.key)).length;
  $('escolhaTitulo').textContent = novas ? `Import from ${plural(novas, 'chat')}?` : `Stop importing from ${plural(tiradas, 'chat')}?`;
  $('escolhaTexto').textContent = novas ? 'Every file in these chats will be listed. Large chats can have thousands.' : 'Files already imported stay in the drive.';
  $('btSalvarConv').textContent = novas ? 'Import' : 'Stop importing';
}
async function carregarConversas() {
  msgConversas('Loading your chats'); $('listaConv').firstChild.prepend(pontos());
  const r = await chamar(null, 'conversas');
  if (!Array.isArray(r)) { conversas = null; return msgConversas('Your chats didn’t load. Open this page again to retry.'); }
  conversas = r;
  salvas = new Set(r.filter((c) => c.on).map((c) => c.key));
  desenharFiltros(); desenharConversas(); renderBarra();
}
desenharFiltros();
$('filtroConv').addEventListener('input', () => conversas && desenharConversas());
$('btDesfazerConv').onclick = () => { conversas.forEach((c) => { c.on = salvas.has(c.key); }); desenharConversas(); renderBarra(); };
$('btSalvarConv').onclick = async () => {
  const novas = conversas.some((c) => c.on && !salvas.has(c.key));
  const escolha = conversas.filter((c) => !c.pasta).map(({ key, title, kind, ref, on }) => ({ key, title, kind, ref, on }));
  if (!await chamar($('btSalvarConv'), 'salvarSync', { conversas: escolha })) return;
  salvas = new Set(escolha.filter((c) => c.on).map((c) => c.key));
  renderBarra();
  $('scroll').scrollTop = 0;
  if (novas) { if (await chamar(null, 'sincronizar')) toast('Importing. The files appear in the Telegram folder.'); }
  else toast('Stopped importing.');
};
$('btSincronizar').onclick = () => chamar($('btSincronizar'), 'sincronizar');

// ---------- theme colour ----------
$('cores').replaceChildren(...CORES.map(([k, nome]) => {
  const b = document.createElement('button');
  b.className = 'cor'; b.dataset.cor = k; b.setAttribute('role', 'radio'); b.innerHTML = '<i><span class="sym s-check" aria-hidden="true"></span></i><small></small>';
  b.querySelector('small').textContent = nome;
  b.onclick = () => { localStorage.setItem('cor', k); pintar(); marcarCor(); };
  return b;
}));
function marcarCor() { document.querySelectorAll('.cor').forEach((b) => b.setAttribute('aria-checked', b.dataset.cor === corAtual())); }
marcarCor();

// ---------- settings: every control saves by itself ----------
const MODO = { cache: 'Finder finishes quickly and the upload continues in the background.', direto: 'Finder moves at your upload speed and uses less disk space.' };
function mostrarModo() { $('infoModo').textContent = MODO[$('optModo').value]; ver('lblCache', $('optModo').value === 'cache'); }
async function carregarOpcoes() {
  const o = await chamar(null, 'opcoes');
  if (!o || o.modoEnvio === undefined) return;
  $('optAutoMount').checked = o.autoMount;
  $('optAutoStart').checked = o.autoStart;
  $('optMiniaturas').checked = o.miniaturas;
  $('optModo').value = o.modoEnvio;
  garantirOpcao($('optCache'), String(o.cacheSizeGB), `${o.cacheSizeGB} GB`);
  garantirOpcao($('optPrevias'), String(o.cachePreviasMB), `${o.cachePreviasMB} MB`);
  $('infoPastaCache').textContent = $('infoPastaCache').title = o.pastaCache;
  ver('btPastaPadrao', !o.pastaCachePadrao);
  mostrarModo();
}
/** Saves one setting. If it fails, the control goes back to what is really stored. */
async function salvarOpcao(o) {
  const r = await chamar(null, 'salvarOpcoes', o);
  if (r && r.remontar === 'feito') toast('Saved. The drive reconnected.');
  if (r && r.remontar === 'depois') toast('Saved. It applies the next time the drive connects.');
  await carregarOpcoes();
}
$('optAutoMount').onchange = (e) => salvarOpcao({ autoMount: e.target.checked });
$('optAutoStart').onchange = (e) => salvarOpcao({ autoStart: e.target.checked });
$('optMiniaturas').onchange = (e) => salvarOpcao({ miniaturas: e.target.checked });
$('optModo').onchange = (e) => { mostrarModo(); salvarOpcao({ modoEnvio: e.target.value }); };
$('optCache').onchange = (e) => salvarOpcao({ cacheSizeGB: Number(e.target.value) });
$('optPrevias').onchange = (e) => salvarOpcao({ cachePreviasMB: Number(e.target.value) });
$('btPastaCache').onclick = async () => { const p = await chamar($('btPastaCache'), 'escolherPastaCache'); if (typeof p === 'string') salvarOpcao({ pastaCache: p }); };
$('btPastaPadrao').onclick = () => salvarOpcao({ pastaCache: '' });
$('btLimparPrevias').onclick = async () => { if (await chamar($('btLimparPrevias'), 'limparPrevias') !== null) toast('Preview cache cleared.'); };

function renderOpcoes(s) {
  if (s.channel) $('nomeCanal').textContent = s.channel.title;
  const mi = s.miniaturas;
  $('infoMiniaturas').textContent = mi && mi.ligado && mi.total && s.mounted ? `${num(Math.min(mi.feitos, mi.total))} of ${num(mi.total)} ready` : '';
  $('infoPrevias').textContent = s.previas ? `${fmt(s.previas.bytes)} in use` : 'Makes folders open faster';
  $('btLimparPrevias').disabled = !(s.previas && s.previas.bytes);
  renderCifra(s.cifra);
  const k = s.apiKey;
  if (k) {
    $('chaveStatus').textContent = k.source === 'user' ? 'Using your own key' : k.source === 'builtin' ? 'Using the built-in key' : 'No key yet';
    // only offered when this copy really has a built-in key to go back to
    ver('btLimparChave', k.source === 'user' && !!k.temEmbutida);
  }
}

// ---------- encryption ----------
function renderCifra(c) {
  if (!c) return;
  ver('btCifraNova', !c.existe);
  ver('btCifraAbrir', c.existe && c.precisaSenha);
  ver('btCifraMudar', c.existe && c.desbloqueada);
  ver('cifraAtiva', c.existe && c.desbloqueada);
  if (document.activeElement !== $('optCifrar')) $('optCifrar').checked = c.ligado;
  $('cifraStatus').textContent = !c.existe ? 'Off. Files are private to your Telegram account.'
    : c.precisaSenha ? 'Locked on this Mac. Enter the password to open encrypted files.'
    : c.ligado ? 'On for new uploads' : 'Off for new uploads. Encrypted files still open.';
}
$('btCifraNova').onclick = () => abrirFolha('dlgCifraNova');
$('btCifraAbrir').onclick = () => abrirFolha('dlgCifraAbrir');
$('btCifraMudar').onclick = () => abrirFolha('dlgCifraMudar');
$('btCifraLigar').onclick = async () => {
  const b = $('btCifraLigar');
  if ($('cifraSenha1').value.length < 6) return mostrarErro(b, 'Use at least 6 characters.');
  if ($('cifraSenha1').value !== $('cifraSenha2').value) return mostrarErro(b, 'The two passwords don’t match.');
  if (await chamar(b, 'cifraLigar', $('cifraSenha1').value)) { $('dlgCifraNova').close(); toast('Encryption is on.'); }
};
$('btCifraDesbloq').onclick = async () => {
  if (await chamar($('btCifraDesbloq'), 'cifraDesbloquear', $('cifraSenhaDesbloq').value)) { $('dlgCifraAbrir').close(); toast('Unlocked. Encrypted files open here now.'); }
};
$('btCifraTrocar').onclick = async () => {
  const b = $('btCifraTrocar');
  if ($('cifraNova1').value.length < 6) return mostrarErro(b, 'Use at least 6 characters for the new password.');
  if ($('cifraNova1').value !== $('cifraNova2').value) return mostrarErro(b, 'The two new passwords don’t match.');
  if (await chamar(b, 'cifraTrocar', $('cifraAtual').value, $('cifraNova1').value)) { $('dlgCifraMudar').close(); toast('Password changed.'); }
};
$('optCifrar').onchange = async (e) => {
  const ligar = e.target.checked;
  if (!await chamar(null, ligar ? 'cifraLigar' : 'cifraDesligar', '')) e.target.checked = !ligar;
};

// ---------- Telegram app key (api_id / api_hash) ----------
const recarregarEstado = () => chamar(null, 'estado').then((x) => x && render(x));
async function salvarChave(idEl, hashEl, botao) {
  const id = $(idEl).value.trim();
  const hash = $(hashEl).value.trim();
  if (!id || !hash) return mostrarErro(botao, 'Fill in both api_id and api_hash.');
  const e = erroDe(botao);
  if (e) e.classList.add('oculto');
  const rotulo = botao.textContent;
  botao.disabled = true;
  try {
    // Ask Telegram first: a wrong key would leave a QR code that never loads.
    const r = await api.validarChaveApi(id, hash);
    if (!r.ok) return mostrarErro(botao, r.error);
    if (await chamar(botao, 'salvarChaveApi', id, hash)) {
      $(idEl).value = ''; $(hashEl).value = '';
      if ($('dlgChave').open) $('dlgChave').close();
      digitarChave = false; editandoChave = false; qrPedido = false; conversas = null;
      irPara('unidade');
      recarregarEstado();
    }
  } finally { botao.disabled = false; botao.textContent = rotulo; }
}
for (const id of ['btGuiaLogin', 'btGuiaChave']) $(id).onclick = () => { if ($('dlgChave').open) $('dlgChave').close(); chamar($(id), 'guiaChave'); };
$('btTenhoChave').onclick = () => { digitarChave = true; render(estado); $('apiIdLogin').focus(); };
$('btCancelarGuia').onclick = () => $('btCancelarChave').onclick();
api.aoTrocarChave(() => { digitarChave = false; editandoChave = false; qrPedido = false; conversas = null; irPara('unidade'); recarregarEstado(); });
$('btMudarChave').onclick = () => abrirFolha('dlgChave');
$('btSalvarChave').onclick = () => salvarChave('apiId', 'apiHash', $('btSalvarChave'));
$('btSalvarChaveLogin').onclick = () => salvarChave('apiIdLogin', 'apiHashLogin', $('btSalvarChaveLogin'));
$('btTrocarChave').onclick = () => { editandoChave = true; recarregarEstado(); };
$('btCancelarChave').onclick = () => { if (digitarChave) digitarChave = false; else { editandoChave = false; qrPedido = false; } recarregarEstado(); };
$('btLimparChave').onclick = async () => {
  if (!await perguntar({ titulo: 'Use the built-in key?', texto: 'You will be signed out and need to sign in again.', sim: 'Use built-in key' })) return;
  if (await chamar($('btLimparChave'), 'limparChaveApi')) recarregarEstado();
};

// ---------- account and troubleshooting ----------
$('btBackup').onclick = async () => { if (await chamar($('btBackup'), 'backup') !== null) toast('File list backed up.'); };
$('btBuscar').onclick = async () => {
  const r = await chamar($('btBuscar'), 'buscarMudancas');
  if (r !== null) toast(r === true ? 'Changes from your other computer were added.' : 'Everything is up to date.');
};
$('btDados').onclick = () => chamar(null, 'abrirDados');
$('btLog').onclick = () => { $('dlgLog').showModal(); $('log').scrollTop = $('log').scrollHeight; };
$('btSair').onclick = async () => {
  const n = enviando(estado);
  if (!await perguntar({ titulo: 'Sign out of Telegram?', texto: n ? `${plural(n, 'file')} not uploaded yet and may be lost. Files already in Telegram stay there.` : 'The drive disconnects. Your files stay in Telegram.', sim: 'Sign out', perigo: true })) return;
  conversas = null; salvas = new Set();
  await chamar($('btSair'), 'sair');
};

// ---------- newer version ----------
let instalando = false;
function mostrarAtualizacao(r) {
  const d = $('avisoAtualizacao'); if (d.open) return;
  d.dataset.versao = r.versao; d.dataset.url = r.pronta ? '' : '1';
  $('txtAtualizacao').textContent = `Version ${r.versao.replace(/\.0$/, '')} is ready`;
  const l = String(r.notas || '').split('\n').map((x) => (x.match(/^\s*[-*]\s+(.+)/) || [])[1]).filter(Boolean).slice(0, 8);   // the list on the GitHub page, as plain text
  $('novidades').replaceChildren(...l.map((x) => { const li = document.createElement('li'); li.textContent = x.replace(/\*\*|`/g, ''); return li; }));
  ver('atualizaLinha', false); d.querySelector('.error').classList.add('oculto');
  d.showModal(); $('btBaixarAtualizacao').focus();
}
async function checarAtualizacao(forcar = false, botao = null) {
  const r = await chamar(botao, 'verificarAtualizacao', forcar);
  if (!r) return;
  // never in the middle of something: a question, a photo, or within a day after "Later"
  const depois = Number(localStorage.getItem('depois:' + r.versao) || 0);
  if (r.disponivel && (forcar || (!document.querySelector('dialog[open]') && Date.now() - depois > 20 * 3600e3))) mostrarAtualizacao(r);
  if (forcar && !r.disponivel) toast('You have the latest version.');
}
$('btChecarAtualizacao').onclick = () => checarAtualizacao(true, $('btChecarAtualizacao'));
$('btBaixarAtualizacao').onclick = async () => {
  if ($('avisoAtualizacao').dataset.url) { await chamar($('btBaixarAtualizacao'), 'abrirAtualizacao'); return $('avisoAtualizacao').close(); }
  instalando = true; $('btIgnorarAtualizacao').disabled = true;
  const r = await chamar($('btBaixarAtualizacao'), 'instalarAtualizacao');
  if (r) return;   // the app closes and comes back as the new version
  instalando = false; $('btIgnorarAtualizacao').disabled = false; ver('atualizaLinha', false); $('btBaixarAtualizacao').textContent = 'Try again';
};
api.aoAtualizar(({ feito, total }) => {
  ver('atualizaLinha', true);
  const pronto = total && feito >= total;
  $('atualizaTexto').textContent = pronto ? 'Installing. Tele2Drive opens again by itself.' : `Downloading, ${fmt(feito)}${total ? ` of ${fmt(total)}` : ''}`;
  $('atualizaBarra').style.transform = `scaleX(${total ? Math.min(1, feito / total) : 0})`;
});
$('avisoAtualizacao').addEventListener('cancel', (e) => { if (instalando) e.preventDefault(); });
$('avisoAtualizacao').addEventListener('close', () => { $('btBaixarAtualizacao').textContent = 'Update'; localStorage.setItem('depois:' + $('avisoAtualizacao').dataset.versao, Date.now()); });
$('btIgnorarAtualizacao').onclick = () => $('avisoAtualizacao').close();
setInterval(() => checarAtualizacao(), 3600e3);
api.aoPedirAtualizacao(() => checarAtualizacao(true));   // from the menu at the top of the screen

// The window moves from any empty place: the top, the sidebar and the page. All of it is done here, because the built-in
// dragging (-webkit-app-region) did nothing with a real mouse. In an open folder the space around the files
// draws a selection instead, so there the header does it.
const FIRME = 'button, a, input, select, textarea, label, summary, dialog, .menu, .tile-box, .resizer, .path, .segmented, [data-p], [draggable=true]';
document.addEventListener('pointerdown', (e) => {
  const t = e.target, rolo = $('scroll');
  if (e.button || e.ctrlKey || !t.closest || (t.closest(FIRME) && (!t.closest('.visor-barra') || t.closest('button'))) || (t === rolo && e.offsetX > rolo.clientWidth)) return;
  if (galeria.aberta() && rolo.contains(t) && !t.closest('.ferramentas')) return;
  const x = e.screenX, y = e.screenY, fim = new AbortController(), o = { signal: fim.signal };
  let anda = false, quadro = 0;
  const manda = () => { quadro = 0; api.moverJanela(false); };
  addEventListener('pointermove', (m) => {
    if (!anda) { if (Math.hypot(m.screenX - x, m.screenY - y) < 4) return; anda = true; api.moverJanela(true); return; }
    quadro = quadro || requestAnimationFrame(manda);
  }, o);
  const solta = () => { fim.abort(); if (quadro) { cancelAnimationFrame(quadro); manda(); } };
  for (const s of ['pointerup', 'pointercancel', 'blur']) addEventListener(s, solta, o);
});
document.addEventListener('dblclick', (e) => { if ((e.target.closest('.topo') && !e.target.closest('button')) || (e.target === $('sidebar') && e.clientY < 50)) api.duploNoTopo(); });

$('visor').addEventListener('close', () => document.body.append($('toast')));
api.aoMudarEstado(render);
recarregarEstado();
checarAtualizacao();

// Used by build/verify-*.js, which load this page in a hidden window.
export { render, salvarChave, checarAtualizacao };
