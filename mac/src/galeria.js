'use strict';
// Folders inside the app: what is in a folder, small pictures, and the files themselves for viewing.
// The page asks for drive://mini/<path>, drive://foto/<path> and drive://arquivo/<path>. Only files of the index are served.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const FOTO = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.avif': 'image/avif', '.heic': 'image/heic', '.heif': 'image/heif', '.tif': 'image/tiff', '.tiff': 'image/tiff' };
// .mov is the same container as .mp4; the page refuses the name "quicktime", not the file
const VIDEO = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.3gp': 'video/3gpp', '.avi': 'video/x-msvideo' };
const CONVERTER = new Set(['.heic', '.heif', '.tif', '.tiff']);   // the page cannot draw these, macOS can
// Opened with their usual app. Anything else is only shown in Finder, so a click never starts a program.
const ABRIR = new Set(['.pdf', '.txt', '.md', '.rtf', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pages', '.numbers', '.key', '.epub', '.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus', '.srt', ...Object.keys(FOTO), ...Object.keys(VIDEO)]);
const MAIOR_FOTO = 60 * 1024 * 1024;

const ext = (p) => path.extname(p).toLowerCase();
const tipoDe = (n) => (n.type === 'dir' ? 'pasta' : FOTO[ext(n.path)] ? 'foto' : VIDEO[ext(n.path)] ? 'video' : 'arquivo');

class Galeria {
  /** @param {{index:()=>object, tg:()=>object, dir:()=>string, tmp:string}} o */
  constructor({ index, tg, dir, tmp, lixo }) {
    Object.assign(this, { index, tg, dir, tmp, lixo });
    this.fila = []; this.rodando = 0; this.pedidos = new Map();
  }

  listar(p) {
    const n = this.index().get(String(p));
    if (!n || n.type !== 'dir') throw new Error('This folder is no longer in the drive.');
    return {
      path: n.path,
      itens: this.index().list(n.path).map((c) => {
        const tipo = tipoDe(c), r = { path: c.path, nome: c.path.split('/').pop(), tipo, data: c.mtime || 0 };
        if (tipo === 'pasta') { r.dentro = this.index().list(c.path).length; r.tamanho = this._soma(c.path); } else { r.bytes = c.size || 0; r.v = this._chave(c).slice(0, 8); }
        return r;
      }),
    };
  }

  /** What is in the Bin, with the kind of each file and a mark for its small picture. */
  listarLixo() { return this.lixo().lista().map(({ path: p, mtime, size, ...x }) => (x.tipo === 'pasta' ? x : { ...x, tipo: tipoDe({ path: p }), v: this._chave({ path: p, mtime, size }).slice(0, 8) })); }

  _soma(p) { return this.index().list(p).reduce((n, c) => n + (c.type === 'dir' ? this._soma(c.path) : c.size || 0), 0); }
  _chave(n) { return crypto.createHash('sha1').update(`${n.path}|${n.mtime}|${n.size}`).digest('hex'); }
  _arquivo(p) {
    const n = p.startsWith('bin:') && this.lixo ? this.lixo().no(p.slice(4)) : this.index().get(p);   // small pictures of what is in the Bin
    if (!n || (n.type && n.type !== 'file')) throw Object.assign(new Error('not in the drive'), { status: 404 });
    return n;
  }

  /** Bytes start..end of a file, over all its parts. */
  async *_ler(n, start, end) {
    let inicio = 0;
    for (const part of n.parts || []) {
      const fim = inicio + part.size - 1;
      if (fim >= start && inicio <= end) yield* this.tg().readRange(part, Math.max(start, inicio) - inicio, Math.min(end, fim) - inicio);
      inicio += part.size;
    }
  }
  async _tudo(n) { const b = []; for await (const x of this._ler(n, 0, n.size - 1)) b.push(x); return Buffer.concat(b); }

  /** Newest request first, four at a time: after a long scroll the visible pictures come before the ones that went by. */
  _naVez(fn) {
    return new Promise((ok, falha) => {
      this.fila.push(() => fn().then(ok, falha));
      const seguir = () => { while (this.rodando < 4 && this.fila.length) { this.rodando++; this.fila.pop()().finally(() => { this.rodando--; seguir(); }); } };
      seguir();
    });
  }

  async _converter(dados, nome, lado) {
    const base = path.join(this.tmp, crypto.randomBytes(8).toString('hex')), de = base + ext(nome), para = base + '.out.jpg';
    await fs.promises.mkdir(this.tmp, { recursive: true, mode: 0o700 });
    try {
      await fs.promises.writeFile(de, dados, { mode: 0o600 });
      await new Promise((ok, falha) => execFile('/usr/bin/sips', [...(lado ? ['-Z', String(lado)] : []), '-s', 'format', 'jpeg', '-s', 'formatOptions', lado ? '75' : '92', de, '--out', para], { timeout: 60000 }, (e) => (e ? falha(e) : ok())));
      return await fs.promises.readFile(para);
    } finally { for (const f of [de, para]) fs.promises.rm(f, { force: true }).catch(() => {}); }
  }

  async _mini(n) {
    const arq = path.join(this.dir(), this._chave(n) + '.jpg');
    try { return await fs.promises.readFile(arq); } catch { /* not made yet */ }
    if (this.pedidos.has(arq)) return this.pedidos.get(arq);
    const p = this._naVez(async () => {
      let b = n.parts && n.parts.length ? await this.tg().miniatura(n.parts[0]).catch(() => null) : null;
      if (!b && tipoDe(n) === 'foto' && n.size <= MAIOR_FOTO && process.platform === 'darwin') b = await this._converter(await this._tudo(n), n.path, 480);
      if (!b) throw Object.assign(new Error('no small picture'), { status: 404 });   // for a video the page then shows its first frame
      const protegido = (n.parts || []).some((x) => x.cx);   // pictures of encrypted files never stay on the disk
      if (!protegido) { await fs.promises.mkdir(this.dir(), { recursive: true }); await fs.promises.writeFile(arq, b).catch(() => {}); }
      return b;
    });
    this.pedidos.set(arq, p);
    try { return await p; } finally { this.pedidos.delete(arq); }
  }

  async atender(req) {
    const cab = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=600' };
    try {
      const u = new URL(req.url), n = this._arquivo(decodeURIComponent(u.pathname.slice(1))), e = ext(n.path);
      if (!this.tg()) return new Response(null, { status: 503 });
      if (u.hostname === 'mini') return new Response(await this._mini(n), { headers: { ...cab, 'Content-Type': 'image/jpeg' } });
      if (u.hostname === 'foto' && CONVERTER.has(e) && n.size <= MAIOR_FOTO) return new Response(await this._converter(await this._tudo(n), n.path), { headers: { ...cab, 'Content-Type': 'image/jpeg' } });
      const tipo = FOTO[e] || VIDEO[e];
      if (!tipo || !['foto', 'arquivo'].includes(u.hostname)) return new Response(null, { status: 404 });
      let a = 0, b = n.size - 1, status = 200;
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
      if (m && (m[1] || m[2])) {
        if (!m[1]) a = Math.max(0, n.size - Number(m[2])); else { a = Number(m[1]); if (m[2]) b = Math.min(b, Number(m[2])); }
        if (a > b) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${n.size}` } });
        status = 206;
      }
      const it = this._ler(n, a, b);
      const corpo = new ReadableStream({
        async pull(c) { try { const { value, done } = await it.next(); if (done) c.close(); else c.enqueue(new Uint8Array(value)); } catch (x) { c.error(x); } },
        cancel() { return it.return(); },
      }, { highWaterMark: 1 });
      return new Response(corpo, { status, headers: { ...cab, 'Content-Type': tipo, 'Accept-Ranges': 'bytes', 'Content-Length': String(b - a + 1), ...(status === 206 ? { 'Content-Range': `bytes ${a}-${b}/${n.size}` } : {}) } });
    } catch (e) { return new Response(null, { status: e.status || 500 }); }
  }

  limpar() { return fs.promises.rm(this.dir(), { recursive: true, force: true }); }
}

module.exports = { Galeria, podeAbrir: (p) => ABRIR.has(ext(p)) };
