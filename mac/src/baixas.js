'use strict';
// Downloads: files and whole folders of the drive saved on this Mac, straight from Telegram. The drive need not be connected.
// A file appears under its own name only once it is complete; nothing that is already there is replaced.
const fs = require('fs');
const path = require('path');
const { baseOf } = require('./index-store');

const VISTOS = 6;
const existe = (p) => fs.promises.lstat(p).then(() => true, () => false);
const DISCO = { ENOSPC: 'There is not enough free space on this Mac.', EACCES: 'macOS did not allow saving in this folder.', EPERM: 'macOS did not allow saving in this folder.', EROFS: 'This disk cannot be written to.' };

class Baixas {
  /** @param {{index:()=>object, ler:(n:object,a:number,b:number)=>AsyncIterable<Buffer>, log:Function, mudou:Function, juntos?:number, pausas?:number[]}} o */
  constructor({ index, ler, log, mudou, juntos = 2, pausas = [2000, 6000, 15000, 30000] }) {
    Object.assign(this, { index, ler, log, mudou, juntos, pausas });
    this.fila = []; this.ativos = new Set(); this.falhas = new Map(); this.usados = new Set(); this.n = 0; this.ultimo = null; this.avisado = 0;
    this.pausado = false; this._parados = new Set();
  }
  total() { return this.fila.length + this.ativos.size; }
  lista() {
    const linha = (i) => ({ id: `bx:${i.id}`, type: 'salvando', name: i.no.path.slice(1), done: i.feito, total: i.no.size || 0, cancelavel: true });
    const l = [...this.ativos].map(linha).concat(this.fila.slice(0, VISTOS).map(linha)), resto = this.fila.slice(VISTOS);
    if (resto.length) l.push({ id: 'bx:resto', type: 'salvando', name: `${resto.length.toLocaleString('en-US')} more ${resto.length === 1 ? 'file' : 'files'}`, done: 0, total: resto.reduce((a, i) => a + (i.no.size || 0), 0), conta: resto.length, cancelavel: true });
    for (const [id, f] of this.falhas) l.push({ id: `bxf:${id}`, type: 'falhou', name: f.nome, done: 0, total: 0, error: f.erro, cancelavel: false, descartavel: true });
    return l;
  }

  /** "name", then "name 2": never over something that exists or that is on its way. */
  async _livre(dir, nome, pasta) {
    const limpo = nome.replace(/[\/\0]/g, '_'), m = (!pasta && limpo.match(/^(.+?)(\.[^.]{1,10})$/)) || [, limpo, ''];
    for (let i = 1; ; i++) {
      const p = path.join(dir, i === 1 ? limpo : `${m[1]} ${i}${m[2]}`), k = p.normalize('NFC').toLowerCase();
      if (!this.usados.has(k) && !await existe(p)) { this.usados.add(k); return p; }
    }
  }

  async adicionar(caminhos, destino) {
    const nos = [...new Set((caminhos || []).map(String))].map((p) => this.index().get(p)).filter((n) => n && n.path !== '/');
    if (!nos.length) throw new Error('These items are no longer in the drive.');
    const novos = [], pastas = [];
    const juntar = (n, para) => {
      if (n.type !== 'dir') { novos.push({ id: ++this.n, no: n, para, dir: path.dirname(para), feito: 0, vezes: 0 }); return; }
      pastas.push(para);
      for (const c of this.index().list(n.path)) juntar(c, path.join(para, baseOf(c.path).replace(/[\/\0]/g, '_')));
    };
    await fs.promises.mkdir(destino, { recursive: true });
    for (const n of nos) { const para = await this._livre(destino, baseOf(n.path), n.type === 'dir'); juntar(n, para); this.ultimo = para; }
    const bytes = [...novos, ...this.fila].reduce((a, i) => a + (i.no.size || 0), 0);
    const livre = await fs.promises.statfs(destino).then((s) => s.bavail * s.bsize, () => Infinity);
    if (bytes > livre - 200e6) { for (const n of novos) this.usados.delete(n.para.normalize('NFC').toLowerCase()); throw new Error(DISCO.ENOSPC); }
    for (const p of pastas) await fs.promises.mkdir(p, { recursive: true });
    this.fila.push(...novos);
    if (novos.length && this.pausado) this.pausar(false);   // a new download means: go on
    this._andar(); this.mudou();
    return { novos: novos.length, bytes: novos.reduce((a, i) => a + (i.no.size || 0), 0) };
  }

  /** Holds the downloads, or lets them go on from where they were. */
  pausar(sim) { this.pausado = !!sim; if (!sim) { this._soltar(); this._andar(); } this.mudou(); }
  _soltar() { const l = [...this._parados]; this._parados.clear(); for (const r of l) r(); }
  async _segurar(i) { while (this.pausado && !i.cancelado) await new Promise((r) => this._parados.add(r)); }

  _andar() { while (!this.pausado && this.ativos.size < this.juntos && this.fila.length) this._baixar(this.fila.shift()); }

  async _baixar(i) {
    this.ativos.add(i);
    const parte = path.join(i.dir, `.${path.basename(i.para).slice(0, 180)}.${process.pid}-${i.id}.part`);
    let fh = null;
    try {
      fh = await fs.promises.open(parte, 'wx', 0o644);
      const tam = i.no.size || 0;
      while (i.feito < tam) {
        if (this.pausado) { await this._segurar(i); if (i.cancelado) return; }
        const antes = i.feito;
        try {
          for await (const b of this.ler(i.no, i.feito, tam - 1)) {
            if (i.cancelado) return;
            try { await fh.write(b, 0, b.length, i.feito); } catch (e) { e.disco = true; throw e; }
            i.feito += b.length;
            if (Date.now() - this.avisado > 250) { this.avisado = Date.now(); this.mudou(); }
            if (this.pausado) break;   // let go of the connection; it goes on from this byte
          }
          if (i.feito < tam && this.pausado) continue;
          if (i.feito < tam) throw new Error('The connection ended early');
        } catch (e) {
          if (i.cancelado) return;
          if (i.feito > antes) i.vezes = 0;   // it moved on, so it is worth more tries; it goes on where it stopped
          if (e.disco || /password|encrypt/i.test(e.message) || i.vezes >= this.pausas.length) throw e;
          await new Promise((r) => { i.acordar = r; i.espera = setTimeout(r, this.pausas[i.vezes++]); });
          if (i.cancelado) return;
        }
      }
      if (i.feito !== tam) throw new Error('The size does not match');
      await fh.sync(); await fh.close(); fh = null;
      if (i.no.mtime) await fs.promises.utimes(parte, new Date(), new Date(i.no.mtime)).catch(() => {});
      if (await existe(i.para)) i.para = await this._livre(i.dir, path.basename(i.para), false);
      await fs.promises.rename(parte, i.para);
      i.pronto = true;
      this.log(`Downloaded: ${i.no.path}`);
    } catch (e) {
      this.log(`Download failed: ${i.no.path}: ${e.message}`);
      this.falhas.set(String(i.id), { nome: baseOf(i.no.path), erro: DISCO[e.code] || (/password|encrypt/i.test(e.message) ? 'This file is encrypted. Unlock encryption in Settings first.' : 'The download did not finish. Download it again.') });
    } finally {
      if (fh) await fh.close().catch(() => {});
      if (!i.pronto) await fs.promises.rm(parte, { force: true }).catch(() => {});
      this.usados.delete(i.para.normalize('NFC').toLowerCase());
      this.ativos.delete(i);
      if (!this.total()) this.pausado = false;
      this._andar(); this.mudou();
    }
  }

  cancelar(id) {
    const largar = (i) => { i.cancelado = true; clearTimeout(i.espera); if (i.acordar) i.acordar(); this.usados.delete(i.para.normalize('NFC').toLowerCase()); };
    if (id === 'bx:resto') this.fila.splice(VISTOS).forEach(largar);
    else {
      const n = Number(String(id).slice(3)), k = this.fila.findIndex((i) => i.id === n);
      if (k >= 0) largar(this.fila.splice(k, 1)[0]);
      else { const i = [...this.ativos].find((x) => x.id === n); if (!i) return false; largar(i); }
    }
    this._soltar();
    if (!this.total()) this.pausado = false;
    this.mudou();
    return true;
  }
  descartar(id) { const ok = this.falhas.delete(String(id).slice(4)); this.mudou(); return ok; }
  cancelarTudo() { for (const i of this.fila) this.usados.delete(i.para.normalize('NFC').toLowerCase()); for (const i of [...this.fila, ...this.ativos]) { i.cancelado = true; clearTimeout(i.espera); if (i.acordar) i.acordar(); } this.fila = []; this.pausado = false; this._soltar(); this.mudou(); }
  parar() { this.cancelarTudo(); this.falhas.clear(); }
}

module.exports = { Baixas };
