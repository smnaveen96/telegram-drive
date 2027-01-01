'use strict';
// Files added from the window (Upload button, or dropped on it). They go straight from where they are to
// Telegram through the local server, so nothing is copied on this Mac first and the drive need not be connected.
// The originals are only read, never moved or changed.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { norm, keyOf, parentOf, baseOf } = require('./index-store');

const LIXO = (n) => n === '.DS_Store' || n === '.localized' || n === 'Icon\r' || n.startsWith('._');
const VISTOS = 6;   // waiting files listed one by one; the rest is one line
const LEITURA = { EACCES: 'macOS did not allow reading this file. Check Privacy & Security in System Settings.', EPERM: 'macOS did not allow reading this file. Check Privacy & Security in System Settings.', ENOENT: 'The original file was moved or deleted.' };

class Envios {
  /** @param {{index:()=>object, server:()=>object, token:()=>string, log:Function, mudou:Function, ocupado?:(p:string)=>boolean, juntos?:number, pausas?:number[]}} o */
  constructor({ index, server, token, log, mudou, ocupado, juntos = 2, pausas = [3000, 12000, 30000] }) {
    Object.assign(this, { index, server, token, log, mudou, juntos, pausas });
    this.ocupado = ocupado || (() => false);
    this.fila = []; this.ativos = new Map(); this.n = 0;   // ativos: path in the drive -> item
  }

  total() { return this.fila.length + this.ativos.size; }
  _preso(p) { const k = keyOf(p); return this.fila.some((i) => keyOf(i.para) === k) || [...this.ativos.keys()].some((x) => keyOf(x) === k); }

  /** Rows for Transfers. The file being sent right now is already listed by the server. */
  lista() {
    const noAr = new Set([...(this.server() ? this.server().active.values() : [])].map((a) => a.path));
    const espera = [...[...this.ativos.values()].filter((i) => !noAr.has(i.para)), ...this.fila];
    const l = espera.slice(0, VISTOS).map((i) => ({ id: `env:${i.id}`, type: 'enviando', name: i.para.slice(1), done: 0, total: i.tam, cancelavel: true, daqui: true }));
    const resto = espera.slice(VISTOS);
    if (resto.length) l.push({ id: 'env:resto', type: 'enviando', name: `${resto.length.toLocaleString('en-US')} more ${resto.length === 1 ? 'file' : 'files'}`, done: 0, total: resto.reduce((a, i) => a + i.tam, 0), conta: resto.length, cancelavel: true, daqui: true });
    return l;
  }
  meu(p) { return this.ativos.has(p); }
  caminhos() { return [...this.ativos.keys(), ...this.fila.map((i) => i.para)]; }

  /** Queues files and whole folders. Returns how many are new and how many were there already. */
  async adicionar(destino, caminhos) {
    if (!this.server()) throw new Error('Sign in to Telegram first.');
    const para = norm(destino);
    if (keyOf(para) === '/telegram' || keyOf(para).startsWith('/telegram/')) throw new Error('This folder is for imported chats. Choose another folder.');
    const r = { novos: 0, repetidos: 0, ilegiveis: 0 };
    const lista = [...new Set((caminhos || []).map(String).filter((c) => path.isAbsolute(c)))];
    if (!lista.length) throw new Error('These items are not files on this Mac. Save them in Finder first.');
    const tipos = [];
    for (const c of lista) {
      try { tipos.push([c, await fs.promises.stat(c)]); }
      catch (e) { r.ilegiveis++; this._falha(`${para}/${path.basename(c)}`, 0, LEITURA[e.code] || e.message); }
    }
    if (para === '/' && tipos.some(([, s]) => !s.isDirectory())) throw new Error('Choose a folder for these files.');
    if (tipos.length && para !== '/') await this._pasta(para);
    const juntar = async (de, s, em) => {
      const nome = path.basename(de).normalize('NFC');
      if (LIXO(nome)) return;
      const p = norm(`${em}/${nome}`);
      if (s.isDirectory()) {
        await this._pasta(p);
        const filhos = await fs.promises.readdir(de, { withFileTypes: true }).catch((e) => { r.ilegiveis++; this._falha(p, 0, LEITURA[e.code] || e.message); return []; });
        for (const f of filhos.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
          if (!f.isDirectory() && !f.isFile()) continue;   // links and devices are left out
          const c = path.join(de, f.name);
          try { await juntar(c, await fs.promises.stat(c), p); } catch (e) { r.ilegiveis++; this._falha(`${p}/${f.name}`, 0, LEITURA[e.code] || e.message); }
        }
      } else if (s.isFile()) {
        const alvo = this._nome(p, s.size, de);
        if (!alvo) { r.repetidos++; return; }
        this.fila.push({ id: ++this.n, de, para: alvo, tam: s.size, vezes: 0 }); r.novos++;
        if (r.novos % 50 === 0) this.mudou();
      }
    };
    for (const [c, s] of tipos) await juntar(c, s, para);
    if (r.novos && this.server() && this.server().pausado) this.pausar(false);   // adding files means: go on
    this._andar(); this.mudou();
    return r;
  }

  /** A free name. Same name and size: it is there already (null). Same name, other size: "photo 2.jpg", so nothing is replaced. */
  _nome(p, tam, de) {
    const m = baseOf(p).match(/^(.+?)(\.[^.]{1,10})?$/) || [, baseOf(p), ''];
    for (let i = 1; ; i++) {
      const q = i === 1 ? p : norm(`${parentOf(p)}/${m[1]} ${i}${m[2] || ''}`);
      const n = this.index().get(q);
      if (n && n.type === 'file' && n.size === tam) return null;
      const f = [...this.fila, ...this.ativos.values()].find((x) => keyOf(x.para) === keyOf(q));
      if (f && f.de === de) return null;
      if (!n && !f && !this.ocupado(q)) return q;
    }
  }

  async _pasta(p) {
    const n = this.index().get(p);
    if (n && n.type === 'dir') return;
    if (n) throw new Error(`There is already a file called “${baseOf(p)}”.`);
    if (parentOf(p) !== '/') await this._pasta(parentOf(p));
    const s = await this._pedir('MKCOL', p);
    if (s !== 201 && s !== 405) throw new Error(`The folder “${baseOf(p)}” could not be created.`);
  }

  _pedir(metodo, p, item) {
    return new Promise((ok, falha) => {
      const srv = this.server();
      if (!srv) return falha(new Error('Not connected.'));
      const req = http.request({ host: '127.0.0.1', port: srv.port, method: metodo, agent: false, path: p.split('/').map(encodeURIComponent).join('/'), headers: { Authorization: `Bearer ${this.token()}`, 'Content-Length': item ? item.tam : 0 } }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); res.on('error', falha); });
      req.on('error', falha);
      if (!item || !item.tam) return req.end();
      let lido = 0;
      const f = fs.createReadStream(item.de, { end: item.tam - 1, highWaterMark: 512 * 1024 });
      const parar = (e) => { e.leitura = true; falha(e); req.destroy(); };
      f.on('data', (b) => { lido += b.length; });
      f.on('error', parar);
      f.on('end', () => { if (lido < item.tam) parar(new Error('The original file changed while it was being sent.')); else req.end(); });
      req.on('close', () => f.destroy());
      f.pipe(req, { end: false });
    });
  }

  /** Holds the uploads, or lets them go on from where they were. */
  pausar(sim) { const s = this.server(); if (!s) return; s.pausar(sim); if (!sim) this._andar(); }

  _andar() { while (!(this.server() && this.server().pausado) && this.ativos.size < this.juntos && this.fila.length) this._enviar(this.fila.shift()); }

  async _enviar(i) {
    const srv = this.server();
    this.ativos.set(i.para, i);
    try {
      for (;;) {
        let erro = null;
        srv.cancelados.delete(i.para);   // that refusal is meant for the drive's own retries
        try {
          const s = await fs.promises.stat(i.de);   // it may have waited a while
          i.tam = s.size;
          const c = await this._pedir('PUT', i.para, i);
          if (c >= 200 && c < 300) return;
          erro = new Error(`The server answered ${c}`);
        } catch (e) { erro = e; }
        if (i.cancelado || this.server() !== srv) return;
        const daqui = erro.leitura || LEITURA[erro.code];
        if (daqui || i.vezes >= this.pausas.length) {
          this.log(`Upload failed: ${i.para}: ${erro.message}`);
          if (daqui || ![...srv.falhas.values()].some((f) => f.name === baseOf(i.para))) this._falha(i.para, i.tam, LEITURA[erro.code] || (erro.leitura ? erro.message : 'The upload did not go through. Add the file again.'));
          return;
        }
        for (const [id, f] of srv.falhas) if (f.name === baseOf(i.para)) srv.falhas.delete(id);   // not given up yet
        this.mudou();
        await new Promise((r) => { i.acordar = r; i.espera = setTimeout(r, this.pausas[i.vezes++]); });
        if (i.cancelado || this.server() !== srv) return;
      }
    } finally {
      this.ativos.delete(i.para);
      if (i.cancelado) setTimeout(() => { if (!this._preso(i.para)) srv.cancelados.delete(i.para); }, 500).unref();
      this._andar(); this.mudou();
    }
  }

  _falha(p, tam, texto) { const s = this.server(); if (s) s._registrarFalha(p, tam, 0, texto); }

  /** A row of Transfers was cancelled: 'env:12', 'env:resto', or the path of the one being sent. */
  cancelar(qual) {
    const largar = (i) => { i.cancelado = true; clearTimeout(i.espera); if (i.acordar) i.acordar(); };
    if (qual === 'env:resto') { const antes = [...this.ativos.values()].filter((i) => i.espera).length; this.fila.splice(Math.max(0, VISTOS - antes)).forEach(largar); }
    else {
      const id = Number(String(qual).slice(4)), k = this.fila.findIndex((i) => i.id === id);
      if (k >= 0) largar(this.fila.splice(k, 1)[0]);
      else {
        const i = this.ativos.get(qual) || [...this.ativos.values()].find((x) => x.id === id);
        if (!i) return false;
        largar(i);
        const t = [...this.server().active.values()].find((a) => a.path === i.para && a.cancelar);
        if (t) t.cancelar();
      }
    }
    this.mudou();
    return true;
  }
  parar() { this.fila = []; for (const i of [...this.ativos.values()]) this.cancelar(i.para); }
}

module.exports = { Envios };
