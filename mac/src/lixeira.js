'use strict';
// The Bin. A deleted file keeps its message in Telegram and only leaves the folder; after 30 days it is deleted for good.
//
// Mac and phone agree through small notes in the main channel: "these went in", "these came out". Telegram numbers them,
// so the newest note about a file decides, whoever wrote it. What this Mac knows is kept in index.meta.lixo:
//   key -> { on, ev, at, m, pend, nos, g, l }
//   key   "c<channel>:<message>" for a file, "c<channel>:*" for a whole folder,
//         "l:<random>" for what only the index knows (a second copy of the same message, files of the main channel)
//   ev    number of the note; `pend` when this Mac still has to write one
//   nos   the files as they were (path, size, parts, mtime)
//   g, l  the folder they were deleted with, and the same mark for everything deleted in that go
const crypto = require('crypto');
const { keyOf, norm, parentOf, baseOf, tagParte } = require('./index-store');

const MARCA = '#t2dbin1';
const TITULO = '🗑 Tele2Drive Bin. Please keep this message.';
const DIAS = 30;
const DIA = 24 * 3600 * 1000;
const POR_NOTA = 300;
// Left behind by apps while they save, and hidden files: nobody looks for these in a Bin.
const SOBRA = /^(\.|~\$|~WRL)|\.sb-[0-9a-f]+-|\.tmp$|^Word Work File|^\(A Document Being Saved/i;

const imp = (p) => keyOf(p) === '/telegram' || keyOf(p).startsWith('/telegram/');
const sorte = () => crypto.randomBytes(6).toString('hex');
const soma = (nos) => (nos || []).reduce((n, x) => n + (x.size || 0), 0);

/** @returns {{op:'in'|'out', lote:string, grupo:string, chaves:string[]}|null} */
function lerNota(texto) {
  const l = String(texto || '').split('\n').map((x) => x.trim());
  const i = l.findIndex((x) => x.startsWith(MARCA + ' '));
  if (i < 0) return null;
  const op = l[i].slice(MARCA.length + 1);
  if (op !== 'in' && op !== 'out') return null;
  const r = { op, lote: '', grupo: '', chaves: [] };
  for (const x of l.slice(i + 1)) {
    const g = /^g (\S+) (.+)$/.exec(x);
    if (g) { r.lote = g[1]; r.grupo = g[2]; continue; }
    const m = /^(\d+) ([\d* ]+)$/.exec(x);
    if (m) for (const n of m[2].split(' ')) if (n === '*' || /^\d+$/.test(n)) r.chaves.push(`c${m[1]}:${n}`);
  }
  return r.chaves.length ? r : null;
}
function escreverNota({ op, lote, grupo, chaves }) {
  const canais = new Map();
  for (const k of chaves) { const [c, n] = k.slice(1).split(':'); if (!canais.has(c)) canais.set(c, []); canais.get(c).push(n); }
  return [TITULO, `${MARCA} ${op}`, ...(lote && grupo ? [`g ${lote} ${grupo.replace(/\s+/g, ' ').slice(0, 200)}`] : []), ...[...canais].map(([c, n]) => `${c} ${n.join(' ')}`)].join('\n');
}

/** Two computers: for each entry the newest note decides, without a note the latest change. */
function mesclarLixo(a, b) {
  const out = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const x = (a || {})[k], y = (b || {})[k] && { ...b[k] };
    if (y) delete y.pend;   // the other computer writes its own notes
    const e = !x ? y : !y ? x : (x.pend || (x.ev || 0) === (y.ev || 0)) ? ((x.m || 0) >= (y.m || 0) ? x : y) : (x.ev || 0) > (y.ev || 0) ? x : y;
    const outro = e === x ? y : x;
    out[k] = e.on && !(e.nos || []).length && outro && (outro.nos || []).length ? { ...e, nos: outro.nos } : e;
  }
  return out;
}

class Lixeira {
  /** @param {import('./engine').Engine} engine */
  constructor(engine) { this.e = engine; this._timer = null; this._fila = Promise.resolve(); }

  get index() { return this.e.index; }
  get tg() { return this.e.tg; }
  log(...a) { this.e.log(...a); }
  mapa() { const m = this.index.meta; if (!m.lixo || typeof m.lixo !== 'object') m.lixo = {}; return m.lixo; }
  dentro(k) { const x = this.mapa()[k]; return !!(x && x.on); }
  _canal(k) { return this.e.pastas.porCanal(k.slice(1).split(':')[0]); }

  _por(k, o, pend) {
    const x = { ev: 0, ...o, m: Date.now() };
    if (pend) x.pend = true; else delete x.pend;
    this.mapa()[k] = x;
    if (pend) this._agendar();
    return x;
  }

  // ---------- into the Bin ----------
  /**
   * Takes a file or folder out of the drive. Returns {ids, sobras}: what is now in the Bin, and the parts that
   * are deleted right away because they don't belong there.
   */
  guardar(caminho, { finder = false } = {}) {
    const raiz = this.index.get(caminho), ids = new Set(), sobras = [];
    if (!raiz) throw Object.assign(new Error('Not found'), { code: 'ENOENT' });
    const pasta = raiz.type === 'dir', arquivos = [];
    const ver = (n) => { if (n.type === 'dir') for (const c of this.index.list(n.path)) ver(c); else arquivos.push(n); };
    ver(raiz);
    const topo = this.e.pastas.topo(raiz.path), g = pasta && topo && norm(raiz.path) !== topo ? norm(raiz.path).slice(topo.length + 1) : '', l = g ? sorte() : '';
    this.index.remove(raiz.path);
    const vivas = this.index.usedTags(false), agora = Date.now();
    for (const n of arquivos) {
      const partes = n.parts || [];
      if (!partes.length || imp(n.path)) continue;   // empty files, and imported chats whose originals are never touched
      if (finder && SOBRA.test(baseOf(n.path))) { sobras.push(...partes); continue; }
      const p0 = partes[0], nota = !!(p0.chat && p0.chat.type === 'channel' && p0.dono) && !partes.some((p) => vivas.has(tagParte(p)));
      const k = nota ? tagParte(p0) : 'l:' + sorte();
      this._por(k, { on: 1, at: agora, nos: [{ path: n.path, size: n.size, parts: partes, mtime: n.mtime }], g, l }, nota);
      ids.add(l || k);
    }
    if (finder && pasta && g) {   // Finder deletes what is inside first, one by one, then the folder: put them back together
      const pre = keyOf(raiz.path) + '/';
      for (const [k, x] of Object.entries(this.mapa())) {
        if (!x.on || agora - x.at > 10 * 60 * 1000 || !(x.nos || []).length || !x.nos.every((n) => keyOf(n.path).startsWith(pre))) continue;
        this._por(k, { ...x, g, l }, !k.startsWith('l:'));
      }
    }
    this.index.changed();
    return { ids: [...ids], sobras };
  }

  // ---------- back to where it was ----------
  _livre(pasta, nome) {
    const m = nome.match(/^(.+?)(\.[^.]{1,10})$/) || [, nome, ''];
    for (let i = 1; ; i++) { const p = norm(`${pasta}/${i === 1 ? nome : `${m[1]} ${i}${m[2]}`}`); if (!this.index.get(p)) return p; }
  }
  /** Puts the files of an entry into their folder again, and makes the folder if it is gone. */
  _devolver(x) {
    for (const n of x.nos || []) {
      let p = norm(n.path);
      const ref = n.parts[0] && n.parts[0].chat, e = ref && ref.type === 'channel' ? this.e.pastas.porCanal(ref.id) : null, topo = this.e.pastas.topo(p);
      // the main folder may have a new name, or be out of the drive. A file that waits in another folder's channel stays with its path.
      const dono = topo && this.e.pastas.entrada(topo);
      if (e && topo && (!dono || dono === e)) { if (e.off) this._voltarPasta(e); p = norm(e.path + p.slice(topo.length)); }
      let dir = parentOf(p);
      try { this.index.mkdirp(dir, true); } catch { dir = this.e.pastas.topo(p) || '/'; this.index.mkdirp(dir, true); }   // a file has the folder's name now
      if (dir !== '/') this.e.pastas.aoCriarPasta(p);
      this.index.putFile(this._livre(dir, baseOf(p)), { size: n.size, parts: n.parts, mtime: n.mtime });
    }
  }
  _voltarPasta(e) {
    const k = `c${e.ref.id}:*`, x = this.mapa()[k];
    if (x && x.on) this._por(k, { on: 0, ev: x.ev, at: Date.now() }, true);
    if (e.off) this.e.pastas.reativar(Object.keys(this.e.pastas.mapa()).find((c) => this.e.pastas.mapa()[c] === e));
  }
  /** The folder is used again some other way (brought back by hand, or made again with the same name). */
  pastaVoltou(id) { const k = `c${id}:*`, x = this.mapa()[k]; if (x && x.on) { this._por(k, { on: 0, ev: x.ev, at: Date.now() }, true); this.index.changed(); } }

  _chaves(ids) {
    const s = new Set((ids || []).map(String));
    return Object.entries(this.mapa()).filter(([k, x]) => x.on && (s.has(k) || (x.l && s.has(x.l)))).map(([k]) => k);
  }

  voltar(ids) {
    const ks = this._chaves(ids);
    if (!ks.length) throw new Error('These items are no longer in the Bin.');
    let pasta = false;
    for (const k of ks) {
      const x = this.mapa()[k];
      if (!x || !x.on) continue;
      if (k.endsWith(':*')) {
        const e = this._canal(k);
        if (e) this._voltarPasta(e);
        if (this.dentro(k)) this._por(k, { on: 0, ev: x.ev, at: Date.now() }, true);
        pasta = true; continue;
      }
      // a second copy comes back while the message itself is still marked as deleted: the mark moves to this index only
      if (k.startsWith('l:')) for (const n of x.nos || []) for (const p of n.parts) { const t = tagParte(p), y = this.mapa()[t]; if (y && y.on) { this._por('l:' + sorte(), { ...y, ev: 0 }, false); this._por(t, { on: 0, ev: y.ev, at: Date.now() }, true); } }
      this._por(k, { on: 0, ev: x.ev, at: Date.now() }, !k.startsWith('l:'));
      this._devolver(x);
    }
    this.index.changed();
    if (pasta) this.e.cicloPastas(false).catch(() => {});
    return { voltaram: new Set(ks.map((k) => this.mapa()[k] && (this.mapa()[k].l || k))).size };
  }

  // ---------- for good ----------
  /** Deletes from Telegram. An entry only leaves the Bin once Telegram has confirmed it. */
  async apagar(ids, { chaves } = {}) {
    const ks = chaves || this._chaves(ids);
    if (!ks.length) return { apagados: 0 };
    if (!this.tg || !this.tg.peer) throw new Error('Telegram is not connected yet. Try again in a moment.');
    await this.enviar();   // the phone should know these are in the Bin before they disappear
    let n = 0;
    for (const k of ks.filter((c) => c.endsWith(':*'))) {
      const x = this.mapa()[k]; if (!x || !x.on) continue;
      const e = this._canal(k), ref = (e && e.ref) || x.ref;
      if (ref) await this.tg.apagarCanal(ref);
      this.canalSumiu(k.slice(1, -2)); n++;
      if (e) this.e.pastas.esquecer(Object.keys(this.e.pastas.mapa()).find((c) => this.e.pastas.mapa()[c] === e));
    }
    const vao = ks.filter((k) => this.dentro(k) && !k.endsWith(':*')), indo = new Set(vao), usadas = this.index.usedTags(false), grupos = new Map();
    for (const [k, x] of Object.entries(this.mapa())) if (x.on && !indo.has(k)) for (const no of x.nos || []) for (const p of no.parts) usadas.add(tagParte(p));
    for (const k of vao) {
      const x = this.mapa()[k], e = k.startsWith('c') && this._canal(k);
      const partes = (x.nos || []).length ? x.nos.flatMap((no) => no.parts) : e ? [{ msgId: Number(k.split(':')[1]), chat: e.ref, dono: true }] : [];
      for (const p of partes) {
        if ((p.chat && !p.dono) || usadas.has(tagParte(p))) continue;
        const c = p.chat ? JSON.stringify(p.chat) : '';
        if (!grupos.has(c)) grupos.set(c, new Set());
        grupos.get(c).add(p.msgId);
      }
    }
    for (const [c, l] of grupos) await this.tg.deleteMessages([...l], c ? JSON.parse(c) : null);
    for (const k of vao) { const x = this.mapa()[k]; if (x && x.on) { this._por(k, { on: 0, ev: x.ev, at: Date.now(), fim: 1 }, false); n++; } }
    this.index.changed();
    return { apagados: n };
  }
  esvaziar() { return this.apagar(null, { chaves: Object.keys(this.mapa()).filter((k) => this.dentro(k)) }); }

  /** What has been in the Bin for 30 days, by Telegram's clock. Only after the newest notes were read. */
  async vencer() {
    const agora = this.tg.agora ? this.tg.agora() : Date.now(), m = this.mapa();
    const velhas = Object.keys(m).filter((k) => m[k].on && !m[k].pend && m[k].at && agora - m[k].at > DIAS * DIA);
    for (const k of Object.keys(m)) if (!m[k].on && !m[k].pend && agora - (m[k].at || 0) > 60 * DIA) delete m[k];
    if (!velhas.length) return 0;
    const r = await this.apagar(null, { chaves: velhas });
    this.log(`Bin: ${r.apagados} item(s) deleted after ${DIAS} days.`);
    return r.apagados;
  }

  /** The channel is gone: so is everything of it in the Bin. */
  canalSumiu(id) {
    for (const [k, x] of Object.entries(this.mapa())) if (x.on && k.startsWith(`c${id}:`)) this._por(k, { on: 0, ev: x.ev, at: Date.now(), fim: 1 }, false);
    this.index.changed();
  }

  /** Files deleted for good on the phone, or in Telegram itself, leave the Bin. */
  async verificar() {
    const canais = new Map();
    for (const [k, x] of Object.entries(this.mapa())) if (x.on && !x.pend && k.startsWith('c') && !k.endsWith(':*')) { const c = k.split(':')[0].slice(1); if (!canais.has(c)) canais.set(c, []); canais.get(c).push(k); }
    for (const [c, ks] of canais) {
      const e = this.e.pastas.porCanal(c), x0 = this.mapa()[ks[0]], ref = (e && e.ref) || (x0.nos && x0.nos[0] && x0.nos[0].parts[0].chat);
      if (!ref) continue;
      for (let a = 0; a < ks.length; a += 100) {
        const lote = ks.slice(a, a + 100), existe = await this.tg.mensagensExistem(ref, lote.map((k) => Number(k.split(':')[1])));
        for (const [j, k] of lote.entries()) {
          const x = this.mapa()[k]; if (existe[j] || !x || !x.on) continue;
          this._por(k, { on: 0, ev: x.ev, at: Date.now(), fim: 1 }, false); this.index.changed();
          const resto = (x.nos || []).flatMap((n) => n.parts).filter((p) => tagParte(p) !== k);   // the other parts of a very large file
          if (resto.length) await this.e.apagarOrfas(resto);
        }
      }
    }
  }

  // ---------- notes ----------
  _agendar(ms = 1500) { clearTimeout(this._timer); this._timer = setTimeout(() => this.enviar().catch((x) => { this.log('Bin:', x.errorMessage || x.message); }), ms); if (this._timer.unref) this._timer.unref(); }
  parar() { clearTimeout(this._timer); }

  /** Writes down what changed here. What fails stays marked and goes with the next round. */
  enviar() {
    const r = this._fila.then(async () => {
      if (!this.tg || !this.tg.peer || !this.tg.escreverNota) return;
      const grupos = new Map();
      for (const [k, x] of Object.entries(this.mapa())) if (x.pend) { const g = `${x.on ? 'in' : 'out'}|${x.on ? x.l || '' : ''}`; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push([k, x]); }
      for (const l of grupos.values()) for (let a = 0; a < l.length; a += POR_NOTA) {
        const lote = l.slice(a, a + POR_NOTA), x0 = lote[0][1];
        const r = await this.tg.escreverNota(escreverNota({ op: x0.on ? 'in' : 'out', lote: x0.on ? x0.l : '', grupo: x0.on ? x0.g : '', chaves: lote.map(([k]) => k) }));
        // changed again while the note was on its way: then another one follows
        for (const [k, x] of lote) if (this.mapa()[k] === x) { delete x.pend; x.ev = r.id; if (r.at) x.at = r.at; } else if (this.mapa()[k]) this.mapa()[k].ev = Math.max(this.mapa()[k].ev || 0, r.id);
        this.index.changed();
      }
    });
    this._fila = r.catch(() => {});
    return r;
  }

  /** Reads what the phone, or another computer, wrote since last time. Returns how many entries changed. */
  async ler() {
    if (!this.tg || !this.tg.lerNotas) return 0;
    const meta = this.index.meta, { notas, ate } = await this.tg.lerNotas(meta.lixoAte || 0, MARCA);
    let n = 0;
    for (const x of notas.sort((a, b) => a.id - b.id)) { const nota = lerNota(x.texto); if (nota) n += this._aplicar(nota, x.id, x.at); }
    if (ate > (meta.lixoAte || 0)) { this.index.meta.lixoAte = ate; this.index.changed(); }
    return n;
  }

  _aplicar(nota, id, at) {
    const m = this.mapa(), por = new Map(); let n = 0;
    for (const no of this.index.nodes.values()) if (no.type === 'file') for (const p of no.parts || []) { const t = tagParte(p); if (!por.has(t)) por.set(t, new Set()); por.get(t).add(no); }
    for (const k of nota.chaves) {
      const x = m[k];
      if (x && (x.pend || (x.ev || 0) >= id)) continue;
      n++;
      if (nota.op === 'out') {
        this._por(k, { on: 0, ev: id, at }, false);
        if (k.endsWith(':*')) { const e = this._canal(k); if (e && e.off && x && x.on) this._voltarPasta(e); } else if (x && x.on) this._devolver(x);
        continue;
      }
      const novo = { on: 1, ev: id, at, g: nota.grupo, l: nota.lote, nos: (x && x.on && x.nos) || [] };
      if (k.endsWith(':*')) {
        const e = this._canal(k);
        if (e) { novo.ref = e.ref; novo.titulo = e.title; novo.conta = this._conta(e.path); if (!e.off) { e.off = true; e.at = Date.now(); if (this.index.get(e.path)) this.index.remove(e.path); } }
      } else for (const no of por.get(k) || []) {
        if (!this.index.get(no.path)) continue;
        novo.nos.push({ path: no.path, size: no.size, parts: no.parts, mtime: no.mtime }); this.index.remove(no.path);
      }
      this._por(k, novo, false);
    }
    if (n) this.index.changed();
    return n;
  }
  _conta(p) { let n = 0, b = 0; const pre = keyOf(p) + '/'; for (const x of this.index.nodes.values()) if (x.type === 'file' && keyOf(x.path).startsWith(pre)) { n++; b += x.size || 0; } return { n, b }; }

  /** A file the phone sent and deleted before this Mac ever saw it. True: it stays out of the folder. */
  reter(k, no) { const x = this.mapa()[k]; if (!x || !x.on) return false; if (!(x.nos || []).length) { x.nos = [no]; x.m = Date.now(); this.index.changed(); } return true; }

  /** After joining with another computer's index: what is in the Bin is not in a folder as well. */
  conferir() {
    const m = this.mapa();
    for (const no of [...this.index.nodes.values()]) {
      if (no.type !== 'file' || !(no.parts || []).length) continue;
      const x = m[tagParte(no.parts[0])];
      if (x && x.on) { if (!(x.nos || []).length) x.nos = [{ path: no.path, size: no.size, parts: no.parts, mtime: no.mtime }]; this.index.remove(no.path); }
    }
  }

  /** Old notes are not needed once nothing in the Bin refers to them. */
  async arrumar() {
    if (!this.tg.notasVelhas || Date.now() - (this._arrumado || 0) < DIA) return;
    this._arrumado = Date.now();
    const usados = new Set(Object.values(this.mapa()).filter((x) => x.on).map((x) => x.ev));
    const velhas = (await this.tg.notasVelhas(MARCA, 45)).filter((x) => lerNota(x.texto) && !usados.has(x.id)).map((x) => x.id);
    if (velhas.length) await this.tg.deleteMessages(velhas, null);
  }

  // ---------- for the window ----------
  no(k) { const x = this.mapa()[k]; return (x && x.on && x.nos && x.nos[0]) || null; }
  resumo() { let bytes = 0, m = 0; const l = new Set(); for (const [k, x] of Object.entries(this.mapa())) { m = Math.max(m, x.m || 0); if (x.on) { l.add(x.l || k); bytes += x.conta ? x.conta.b : soma(x.nos); } } return { n: l.size, bytes, m }; }

  lista() {
    const agora = this.tg && this.tg.agora ? this.tg.agora() : Date.now(), out = new Map();
    for (const [k, x] of Object.entries(this.mapa())) {
      if (!x.on) continue;
      const e = k.startsWith('c') ? this._canal(k) : null;
      if (k.endsWith(':*')) { out.set(k, { id: k, tipo: 'pasta', nome: (e && e.title) || x.titulo || 'Folder', de: '', n: (x.conta && x.conta.n) || 0, bytes: (x.conta && x.conta.b) || 0, at: x.at }); continue; }
      const no = (x.nos || [])[0];
      if (!no) continue;   // not seen here yet
      const topo = this.e.pastas.topo(no.path) || '', casa = e && topo ? e.path : topo;
      if (x.l && x.g) {
        const r = out.get(x.l) || { id: x.l, tipo: 'pasta', nome: x.g.split('/').pop(), de: [casa.slice(1), ...x.g.split('/').slice(0, -1)].filter(Boolean).join('/'), n: 0, bytes: 0, at: x.at };
        r.n += x.nos.length; r.bytes += soma(x.nos); r.at = Math.min(r.at, x.at); out.set(x.l, r);
      } else out.set(k, { id: k, tipo: 'arquivo', nome: baseOf(no.path), de: parentOf(no.path) === '/' ? '' : (casa + parentOf(no.path).slice(topo.length)).replace(/^\//, ''), path: no.path, mtime: no.mtime, size: no.size, n: 1, bytes: soma(x.nos), at: x.at });
    }
    return [...out.values()].map((x) => ({ ...x, dias: Math.max(0, Math.min(DIAS, Math.ceil((x.at + DIAS * DIA - agora) / DIA))) })).sort((a, b) => b.at - a.at || a.nome.localeCompare(b.nome, undefined, { numeric: true }));
  }
}

module.exports = { Lixeira, lerNota, escreverNota, mesclarLixo, MARCA, DIAS };
