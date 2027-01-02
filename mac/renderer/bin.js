// The Bin: what was deleted in the last 30 days. Click to choose, then put it back or delete it for good.
import { vizinho } from './teclas.js';
const LOTE = 240;

export function criarLixo({ $, ver, chamar, fmt, plural, toast, perguntar, menu, capa, desenho, tique, naPagina, mudou }) {
  let itens = [], assin = null, marca = '', feitos = 0, ancora = null, cursor = null, lendo = false, deNovo = false, mostrado = false;
  const sel = new Set();
  const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto !== undefined) e.textContent = texto; return e; };
  const escolhidos = () => itens.filter((i) => sel.has(i.id));
  const oque = (l) => (l.length === 1 ? `“${l[0].nome}”` : `${l.length.toLocaleString('en-US')} items`);
  const resta = (i) => (i.dias <= 0 ? 'Today' : `${plural(i.dias, 'day')} left`);

  /** `resumo` changes whenever something goes in or out, here or on the phone. */
  async function atualizar(resumo, forcar) {
    const m = resumo ? JSON.stringify(resumo) : marca;
    if (!forcar && m === marca && mostrado) return;
    marca = m;
    if (lendo) { deNovo = true; return; }
    lendo = true;
    try {
      const r = await window.api.listarLixo(); if (!r.ok || !Array.isArray(r.data)) return;
      mostrado = true;
      const a = JSON.stringify(r.data); if (a === assin) return;
      assin = a; itens = r.data; desenhar();
    } finally { lendo = false; if (deNovo) { deNovo = false; atualizar(null, true); } }
  }
  function desenhar() {
    for (const id of sel) if (!itens.some((i) => i.id === id)) sel.delete(id);
    $('lixoInfo').textContent = itens.length ? `${plural(itens.length, 'item')}, ${fmt(itens.reduce((n, i) => n + i.bytes, 0))}` : '';
    const n = Math.max(LOTE, feitos); feitos = 0;
    $('lixoItens').replaceChildren(); mais(n);
    ver('lixoVazio', !itens.length); ver('lixoNota', itens.length > 0); ver('btEsvaziar', itens.length > 0);
    mostrarSel();
  }
  function mais(n = LOTE) { $('lixoItens').append(...itens.slice(feitos, feitos + n).map(peca)); feitos = Math.min(itens.length, feitos + n); }
  new IntersectionObserver((e) => { if (e[0].isIntersecting && feitos < itens.length) mais(); }, { root: $('scroll'), rootMargin: '1200px' }).observe($('fimLixo'));

  function peca(i) {
    const b = el('button', 'foto'), t = tique(() => alternar(i), () => faixa(i));
    if (i.tipo === 'pasta') { const c = el('span', 'capa deitada'); c.append(desenho(), t); b.append(c); } else b.append(capa({ ...i, path: `bin:${i.id}` }, t));
    b.append(el('b', '', i.nome), el('small', i.dias <= 3 ? 'perto' : '', i.tipo === 'pasta' ? `${i.n ? plural(i.n, 'file') : 'Folder'}, ${resta(i).toLowerCase()}` : resta(i)));
    b.title = i.de ? `${i.nome}\nFrom ${i.de.split('/').join(' › ')}` : i.nome;
    b.dataset.p = i.id; b.onclick = (e) => { if (e.shiftKey) faixa(i); else if (e.metaKey || e.ctrlKey || sel.size > 1) alternar(i); else if (sel.has(i.id)) largar(); else so(i); };
    b.oncontextmenu = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!sel.has(i.id)) so(i);
      const l = escolhidos();
      menu([['putback', 'Put back', () => voltar(l)], null, ['trash', 'Delete now…', () => apagar(l), true]], e.clientX, e.clientY);
    };
    return b;
  }

  // ---------- choosing ----------
  function mostrarSel() {
    const l = escolhidos(), on = l.length > 0;
    $('lixoItens').classList.toggle('escolhendo', l.length > 1);
    for (const b of $('lixoItens').children) { const s = sel.has(b.dataset.p); b.classList.toggle('sel', s); b.setAttribute('aria-pressed', s); }
    ver('barraLixo', on && naPagina());
    if (!on) return;
    $('lixoSelTexto').textContent = `${l.length.toLocaleString('en-US')} selected`; $('lixoSelTam').textContent = fmt(l.reduce((n, i) => n + i.bytes, 0));
    $('lixoTudo').textContent = l.length === itens.length ? 'Select none' : 'Select all';
  }
  function so(i) { sel.clear(); sel.add(i.id); ancora = cursor = i.id; mostrarSel(); }
  function alternar(i) { if (!sel.delete(i.id)) sel.add(i.id); ancora = cursor = i.id; mostrarSel(); }
  function faixa(i) {
    const b = itens.indexOf(i), k = itens.findIndex((x) => x.id === ancora), a = k < 0 ? b : k; if (k < 0) ancora = i.id;
    cursor = i.id; sel.clear(); itens.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => sel.add(x.id)); mostrarSel();
  }
  function largar() { sel.clear(); ancora = cursor = null; mostrarSel(); }
  function tudo() { const t = sel.size === itens.length; sel.clear(); if (!t) itens.forEach((i) => sel.add(i.id)); mostrarSel(); }

  // ---------- what can be done ----------
  async function voltar(l, botao) {
    if (!await chamar(botao || null, 'voltarDoLixo', l.map((i) => i.id))) return;
    largar(); toast(l.length === 1 && l[0].de ? `“${l[0].nome}” is back in “${l[0].de.split('/').pop()}”.` : `${oque(l)} put back.`); await atualizar(null, true); mudou();
  }
  async function apagar(l, botao) {
    if (!await perguntar({ titulo: `Delete ${oque(l)} now?`, texto: `${l.length > 1 ? 'They are' : 'It is'} deleted from Telegram for good. This can’t be undone.`, sim: 'Delete now', perigo: true })) return;
    const r = await chamar(botao || null, 'apagarDoLixo', l.map((i) => i.id));
    if (r) { largar(); toast(`${oque(l)} deleted.`); } await atualizar(null, true);
  }
  async function esvaziar() {
    if (!itens.length || !await perguntar({ titulo: 'Empty the Bin?', texto: `${itens.length === 1 ? 'The item in it is' : `All ${itens.length.toLocaleString('en-US')} items in it are`} deleted from Telegram for good. This can’t be undone.`, sim: 'Empty Bin', perigo: true })) return;
    if (await chamar($('btEsvaziar'), 'esvaziarLixo')) { largar(); toast('The Bin is empty.'); } await atualizar(null, true);
  }
  $('btEsvaziar').onclick = esvaziar; $('lixoTudo').onclick = tudo;
  $('lixoVoltar').onclick = () => voltar(escolhidos(), $('lixoVoltar')); $('lixoApagar').onclick = () => apagar(escolhidos(), $('lixoApagar'));
  $('scroll').addEventListener('click', (e) => { if (naPagina() && sel.size && !e.target.closest('button')) largar(); });
  addEventListener('keydown', (e) => {
    if (!naPagina() || document.querySelector('dialog[open], .menu:popover-open')) return;
    if (e.metaKey && e.key.toLowerCase() === 'a' && itens.length) { e.preventDefault(); sel.clear(); tudo(); }
    else if (e.key === 'Escape' && sel.size) { e.preventDefault(); largar(); }
    else if (e.metaKey && e.shiftKey && e.key === 'Backspace') { e.preventDefault(); esvaziar(); }
    else if (e.metaKey && e.key === 'Backspace' && sel.size) { e.preventDefault(); voltar(escolhidos()); }   // as in Finder: the same keys put it back
    else if (e.key === 'Delete' && sel.size) { e.preventDefault(); apagar(escolhidos()); }
    else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.startsWith('Arrow') && itens.length) {
      e.preventDefault(); const els = [...$('lixoItens').children], b = vizinho(els, els.find((x) => x.dataset.p === cursor), e.key), i = b && itens.find((x) => x.id === b.dataset.p); if (!i) return;
      if (e.shiftKey && ancora) faixa(i); else so(i);
      if ($('lixoItens').contains(document.activeElement)) document.activeElement.blur(); b.scrollIntoView({ block: 'nearest' });
    }
  });
  return { atualizar, largar, sair: () => { if (sel.size) largar(); else ver('barraLixo', false); } };
}
