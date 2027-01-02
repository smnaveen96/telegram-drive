'use strict';
// What the window does with files and folders inside the drive: delete, move, rename, new folder.
// Folders at the top are Telegram channels and have their own rules (see pastas.js and renomearPasta in main.js).
const { norm, keyOf, parentOf, baseOf } = require('./index-store');

const importado = (p) => keyOf(p) === '/telegram' || keyOf(p).startsWith('/telegram/');

class Itens {
  /** @param {{index:()=>object, server:()=>object, pastas:()=>object, enviando:()=>string[], novaPasta:(p:string)=>Promise, mudou:Function}} o */
  constructor(o) { Object.assign(this, o); }

  /** Every folder that can receive files, parents before children. */
  destinos() {
    const l = [], ix = this.index();
    const ver = (p) => { for (const n of ix.list(p).filter((x) => x.type === 'dir').sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }))) { if (importado(n.path)) continue; l.push(n.path); ver(n.path); } };
    ver('/');
    return l;
  }

  /** `vendo`: only read, so imported chats are fine too. */
  _nos(caminhos, vendo) {
    if (!this.server()) throw new Error('Sign in to Telegram first.');
    const nos = [...new Set((caminhos || []).map(String))].map((p) => this.index().get(p)).filter(Boolean);
    if (!nos.length) throw new Error('These items are no longer in the drive.');
    for (const n of nos) {
      if (importado(n.path) && !vendo) throw new Error('Imported chats can only be viewed and downloaded here.');
      if (parentOf(n.path) === '/' || n.path === '/') throw new Error('Choose files inside a folder.');
      const k = keyOf(n.path);
      if (this.enviando().some((e) => keyOf(e) === k || keyOf(e).startsWith(k + '/'))) throw new Error(`“${baseOf(n.path)}” is still uploading. Wait until it finishes.`);
    }
    return nos;
  }

  /** Into the Bin. Without one (tests) it is for good, in Telegram too. */
  async apagar(caminhos) {
    const nos = this._nos(caminhos), partes = [];
    if (this.lixeira) {
      const lixo = new Set(); let n = 0;
      for (const no of nos) if (this.index().get(no.path)) { for (const id of this.lixeira().guardar(no.path).ids) lixo.add(id); n++; }
      this.mudou();
      return { apagados: n, lixo: [...lixo] };
    }
    for (const n of nos) if (this.index().get(n.path)) partes.push(...this.index().remove(n.path));
    this.mudou();
    await this.server()._deleteOrphans(partes);
    return { apagados: nos.length };
  }

  _livre(pasta, nome, ehPasta, de) {
    const m = (!ehPasta && nome.match(/^(.+?)(\.[^.]{1,10})$/)) || [, nome, ''];
    for (let i = 1; ; i++) {
      const p = norm(`${pasta}/${i === 1 ? nome : `${m[1]} ${i}${m[2]}`}`), n = this.index().get(p);
      if (!n || n === de) return p;
    }
  }

  async mover(caminhos, destino) {
    const nos = this._nos(caminhos), d = this.index().get(String(destino));
    if (!d || d.type !== 'dir' || d.path === '/' || importado(d.path)) throw new Error('Choose a folder in the drive.');
    for (const n of nos) if (n.type === 'dir' && (keyOf(d.path) + '/').startsWith(keyOf(n.path) + '/')) throw new Error(`“${baseOf(n.path)}” cannot be moved into itself.`);
    const de = [];
    for (const n of nos) if (keyOf(parentOf(n.path)) !== keyOf(d.path)) { const era = n.path, para = this._livre(d.path, baseOf(n.path), n.type === 'dir'); this._mover(n, para); de.push([era, para]); }
    this.mudou();
    return { movidos: de.length, de };   // `de`: where each one was and is now, for Undo
  }

  /**
   * Copies are made by Telegram itself, nothing is uploaded again. Each copy gets its own message, so deleting
   * one never touches the other, also on the phone. Nothing appears in the drive before Telegram has all of it.
   */
  async copiar(caminhos, destino) {
    const nos = this._nos(caminhos, true), ix = this.index(), d = ix.get(String(destino));
    if (!d || d.type !== 'dir' || d.path === '/' || importado(d.path)) throw new Error('Choose a folder in the drive.');
    for (const n of nos) if (n.type === 'dir' && (keyOf(d.path) + '/').startsWith(keyOf(n.path) + '/')) throw new Error(`“${baseOf(n.path)}” cannot be copied into itself.`);
    const arquivos = [], ver = (n) => { if (n.type === 'dir') for (const x of ix.list(n.path)) ver(x); else arquivos.push(n); };
    nos.forEach(ver);
    const ref = arquivos.length ? await this.pastas().canalPara(`${d.path}/x`) : null, grupos = new Map(), novas = new Map(), feitas = [];
    for (const n of arquivos) { novas.set(n, []); (n.parts || []).forEach((p, i) => { const k = p.chat ? JSON.stringify(p.chat) : ''; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push({ n, i, p }); }); }
    try {
      for (const [k, l] of grupos) for (let a = 0; a < l.length; a += 100) {
        const lote = l.slice(a, a + 100), ids = await this.encaminhar(k ? JSON.parse(k) : null, lote.map((x) => x.p.msgId), ref);
        lote.forEach((x, j) => { if (Number.isInteger(ids[j])) { const p = { ...x.p, msgId: ids[j], chat: ref, dono: true }; novas.get(x.n)[x.i] = p; feitas.push(p); } });
        if (ids.some((x) => !Number.isInteger(x))) throw new Error('Telegram could not copy some of these files.');
      }
    } catch (e) { if (feitas.length) await this.server()._deleteOrphans(feitas).catch(() => {}); throw e; }
    const por = (n, para) => {
      if (n.type === 'dir') { ix.mkdirp(para, true); for (const x of ix.list(n.path)) por(x, `${para}/${baseOf(x.path)}`); } else if (novas.has(n)) ix.putFile(para, { size: n.size, parts: novas.get(n), mtime: n.mtime });
    };
    for (const n of nos) por(n, this._livre(d.path, baseOf(n.path), n.type === 'dir'));
    this.mudou();
    return { copiados: nos.length };
  }
  _mover(n, para) { const de = n.path; this.index().move(de, para, false); this.pastas().aoMover(de, para, false); }

  async renomear(p, nome) {
    const [n] = this._nos([p]), para = norm(`${parentOf(n.path)}/${nome}`), outro = this.index().get(para);
    if (para === n.path) return true;
    if (outro && outro !== n) throw new Error('Something with this name is already here.');
    this._mover(n, para); this.mudou();
    return true;
  }

  async criar(em, nome) {
    const d = this.index().get(String(em)), p = norm(`${em}/${nome}`);
    if (!d || d.type !== 'dir' || importado(p)) throw new Error('This folder is no longer in the drive.');
    if (this.index().get(p)) throw new Error('Something with this name is already here.');
    await this.novaPasta(p); this.mudou();
    return true;
  }

  /** A top folder leaves the drive. Its channel and files stay on Telegram, and it can be brought back. */
  async tirar(p) {
    const n = this.index().get(String(p));
    if (!n || n.type !== 'dir' || parentOf(n.path) !== '/' || n.path === '/' || importado(n.path)) throw new Error('This folder is no longer in the drive.');
    const k = keyOf(n.path);
    if (this.enviando().some((e) => keyOf(e).startsWith(k + '/'))) throw new Error('Files are still uploading to this folder. Wait until they finish.');
    const fica = this.pastas().antesDeApagar(n.path);
    if (!fica && this.index().list(n.path).length) throw new Error('This folder is still being set up in Telegram. Try again in a minute.');
    this.index().remove(n.path); this.mudou();
    return true;
  }
}

module.exports = { Itens };
