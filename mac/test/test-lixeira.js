'use strict';
// The Bin: two Macs and a phone on one pretend Telegram, with the real index, folders, drive server and joining of indexes.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { IndexStore } = require('../src/index-store'); const { DriveServer } = require('../src/webdav'); const { Pastas } = require('../src/pastas');
const { Lixeira, lerNota, escreverNota, MARCA } = require('../src/lixeira'); const { Itens } = require('../src/itens'); const { mesclarIndices } = require('../src/sync');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lixo-')), DIA = 864e5;

class TG {
  constructor() { this.canais = new Map(); this.main = { msgs: new Map(), n: 1 }; this.prox = 100; this.desvio = 0; this.fora = false; this.peer = {}; }
  agora() { return Date.now() + this.desvio; }
  _b(r) { const b = r ? this.canais.get(String(r.id)) : this.main; if (!b) throw new Error('CHANNEL_INVALID'); return b; }
  _rede() { if (this.fora) throw new Error('offline'); }
  novo(t) { const id = String(this.prox++); this.canais.set(id, { id, hash: 'h', title: t, msgs: new Map(), n: 1 }); return { type: 'channel', id, hash: 'h' }; }
  postar(r, nome, legenda = '') { const b = this._b(r), id = b.n++; b.msgs.set(id, { id, date: Math.floor(this.agora() / 1000), message: legenda, media: 1, info: { name: nome, size: 4 } }); return id; }
  async criarCanal(t) { return this.novo(t); } async renomearCanal(r, t) { this._b(r).title = t; }
  async deleteMessages(ids, r) { this._rede(); ids.forEach((i) => this._b(r).msgs.delete(i)); }
  async apagarCanal(r) { this._rede(); this.canais.delete(String(r.id)); }
  async encaminhar(de, ids, para) { const d = this._b(para); return ids.map((i) => { const id = d.n++; d.msgs.set(id, { ...this._b(de).msgs.get(i), id }); return id; }); }
  async mensagensExistem(r, ids) { return ids.map((i) => this._b(r).msgs.has(i)); }
  async canalExiste(r) { return this.canais.has(String(r.id)); }
  async meusCanais() { return [...this.canais.values()].map(({ id, hash, title }) => ({ id, hash, title })); }
  async *varrerCanal(r, min) { for (const m of [...this._b(r).msgs.values()].reverse()) if (m.id > min) yield { msg: m, info: m.info }; }
  async escreverNota(texto) { this._rede(); const id = this.main.n++; this.main.msgs.set(id, { id, date: Math.floor(this.agora() / 1000), message: texto }); return { id, at: Math.floor(this.agora() / 1000) * 1000 }; }
  async lerNotas(desde) { this._rede(); const l = [...this.main.msgs.values()].filter((m) => m.id > desde); return { notas: l.filter((m) => m.message.includes(MARCA)).map((m) => ({ id: m.id, at: m.date * 1000, texto: m.message })), ate: Math.max(desde, ...l.map((m) => m.id)) }; }
  async notasVelhas(_m, d) { return [...this.main.msgs.values()].filter((m) => m.date * 1000 < this.agora() - d * DIA).map((m) => ({ id: m.id, texto: m.message })); }
}
function mac(tg, nome) {
  const e = { tg, index: new IndexStore(path.join(tmp, nome + '.json')), log() {}, apagarOrfas: (p) => e.server._deleteOrphans(p), cicloPastas: () => e.ciclo() };
  e.pastas = new Pastas(e); e.pastas._agendar = () => {}; e.lixeira = new Lixeira(e); e.lixeira._agendar = () => {};
  e.server = new DriveServer({ index: e.index, storage: tg, tmpDir: tmp, token: 't', log() {}, ganchos: { canalPara: (p) => e.pastas.canalPara(p), antesDeApagar: (p) => e.pastas.antesDeApagar(p), descartar: (p) => e.lixeira.guardar(p, { finder: true }).sobras } });
  e.itens = new Itens({ index: () => e.index, server: () => e.server, pastas: () => e.pastas, lixeira: () => e.lixeira, enviando: () => [], mudou() {} });
  e.ciclo = async () => { await e.lixeira.enviar(); await e.lixeira.ler(); await e.pastas.processarPendentes(); await e.pastas.detectar(); await e.pastas.importar(); await e.pastas.verificarApagados(); await e.lixeira.verificar(); await e.lixeira.vencer(); await e.lixeira.arrumar(); };
  e.por = (p, ref, id, x = {}) => { e.index.mkdirp(path.posix.dirname(p), true); e.index.putFile(p, { size: 4, mtime: 1.6e12, parts: [{ msgId: id, size: 4, ...(ref ? { chat: ref, dono: true } : {}), ...x }] }); };
  e.nomes = () => e.lixeira.lista().map((x) => x.nome).sort();
  return e;
}
(async () => {
  // notes
  const n0 = { op: 'in', lote: 'ab', grupo: 'Trip/Day 1', chaves: ['c12:3', 'c12:4', 'c9:*'] };
  assert.deepEqual(lerNota(escreverNota(n0)), n0); assert.equal(lerNota('hello'), null); assert.equal(lerNota(`${MARCA} in`), null); assert.equal(lerNota(`x\n${MARCA} drop\n1 2`), null);

  const tg = new TG(), a = mac(tg, 'a'), cam = tg.novo('Camera');
  const nomes = ['1.jpg', '2.jpg', '3.jpg', '4.jpg']; for (const n of nomes) tg.postar(cam, n);
  await a.ciclo(); assert.equal(a.index.stats().files, 4);

  // in, and back to the same place, with Telegram untouched
  await a.itens.mover(['/Camera/1.jpg'], '/Camera').catch(() => {}); a.index.mkdirp('/Camera/Trip', true); a.index.move('/Camera/1.jpg', '/Camera/Trip/one.jpg');
  let r = await a.itens.apagar(['/Camera/Trip/one.jpg', '/Camera/2.jpg']); assert.equal(r.lixo.length, 2);
  assert(!a.index.get('/Camera/2.jpg')); await a.ciclo(); assert.deepEqual(a.nomes(), ['2.jpg', 'one.jpg']); assert.equal(tg._b(cam).msgs.size, 4, 'nothing leaves Telegram'); assert.equal(a.lixeira.lista()[0].dias, 30);
  assert.equal(a.lixeira.lista().find((x) => x.nome === 'one.jpg').de, 'Camera/Trip');
  a.index.remove('/Camera/Trip'); a.lixeira.voltar(r.lixo); assert(a.index.get('/Camera/Trip/one.jpg') && a.index.get('/Camera/2.jpg'), 'the folder is made again'); assert.equal(a.index.get('/Camera/2.jpg').mtime, 1e3 * tg._b(cam).msgs.get(2).date);
  await a.ciclo(); assert.deepEqual(a.nomes(), []); assert(a.index.get('/Camera/2.jpg')); assert.throws(() => a.lixeira.voltar(r.lixo), /no longer/);

  // a name that is taken in the meantime, and a main folder with a new name
  r = await a.itens.apagar(['/Camera/3.jpg']); a.por('/Camera/3.jpg', cam, tg.postar(cam, '3.jpg')); a.index.move('/Camera', '/Photos'); a.pastas.aoMover('/Camera', '/Photos', false);
  a.lixeira.voltar(r.lixo); assert(a.index.get('/Photos/3 2.jpg') && !a.index.get('/Camera')); await a.ciclo(); a.index.move('/Photos', '/Camera'); a.pastas.aoMover('/Photos', '/Camera', false);

  // a folder is one thing in the Bin
  a.por('/Camera/Set/x.jpg', cam, tg.postar(cam, 'x')); a.por('/Camera/Set/In/y.jpg', cam, tg.postar(cam, 'y'));
  r = await a.itens.apagar(['/Camera/Set']); let l = a.lixeira.lista(); assert.equal(l.length, 1); assert.equal(l[0].n, 2); assert.equal(l[0].nome, 'Set'); assert.equal(l[0].de, 'Camera'); a.lixeira.voltar(r.lixo); assert(a.index.get('/Camera/Set/In/y.jpg'));

  // the phone: its note hides the file here, and its other note brings it back; older news never wins
  await a.ciclo(); const nota = (op, k, mais = {}) => tg.escreverNota(escreverNota({ op, lote: '', grupo: '', chaves: k, ...mais }));
  await nota('in', [`c${cam.id}:4`]); await a.ciclo(); assert(!a.index.get('/Camera/4.jpg')); assert.deepEqual(a.nomes(), ['4.jpg']);
  await nota('out', [`c${cam.id}:4`]); await a.ciclo(); assert(a.index.get('/Camera/4.jpg')); assert.deepEqual(a.nomes(), []);
  await a.ciclo(); assert(a.index.get('/Camera/4.jpg'));
  // sent and deleted on the phone before this Mac looked, then put back
  let id = tg.postar(cam, 'late.jpg'); await nota('in', [`c${cam.id}:${id}`]); await a.ciclo(); assert(!a.index.get('/Camera/late.jpg')); assert.deepEqual(a.nomes(), ['late.jpg']); await nota('out', [`c${cam.id}:${id}`]); await a.ciclo(); assert(a.index.get('/Camera/late.jpg'));
  // deleted for good on the phone
  await nota('in', [`c${cam.id}:${id}`]); await a.ciclo(); await tg.deleteMessages([id], cam); await a.ciclo(); assert.deepEqual(a.nomes(), []);

  // without a connection: remembered, and sent later; an older note of the phone does not undo it
  r = await a.itens.apagar(['/Camera/4.jpg']); tg.fora = true; await assert.rejects(a.lixeira.enviar()); await assert.rejects(a.lixeira.apagar(r.lixo)); assert.deepEqual(a.nomes(), ['4.jpg']); tg.fora = false; await nota('out', [`c${cam.id}:4`]); await a.ciclo(); assert.deepEqual(a.nomes(), ['4.jpg']); assert.equal(Object.values(a.lixeira.mapa()).filter((x) => x.pend).length, 0);
  // for good, by hand
  assert.equal((await a.lixeira.apagar(r.lixo)).apagados, 1); assert(!tg._b(cam).msgs.has(4)); assert.deepEqual(a.nomes(), []);

  // copies that share one message: the other one keeps working
  a.index.copy('/Camera/2.jpg', '/Camera/2 copy.jpg'); r = await a.itens.apagar(['/Camera/2 copy.jpg']); assert(r.lixo[0].startsWith('l:')); await a.lixeira.apagar(r.lixo); assert(tg._b(cam).msgs.has(2)); assert(a.index.get('/Camera/2.jpg'));
  a.index.copy('/Camera/2.jpg', '/Camera/2 copy.jpg'); r = await a.itens.apagar(['/Camera/2 copy.jpg']); const r2 = await a.itens.apagar(['/Camera/2.jpg']); await a.ciclo(); a.lixeira.voltar(r.lixo); await a.ciclo();
  assert(a.index.get('/Camera/2 copy.jpg') && !a.index.get('/Camera/2.jpg')); assert.deepEqual(a.nomes(), ['2.jpg']); await a.lixeira.esvaziar(); assert(tg._b(cam).msgs.has(2), 'still used by the copy'); void r2;
  a.index.move('/Camera/2 copy.jpg', '/Camera/2.jpg');

  // 30 days by Telegram's clock, not a day earlier
  await a.itens.apagar(['/Camera/2.jpg']); await a.ciclo(); tg.desvio = 29.9 * DIA; await a.ciclo(); assert(tg._b(cam).msgs.has(2)); assert.equal(a.lixeira.lista()[0].dias, 1); tg.desvio = 30.1 * DIA; await a.ciclo(); assert(!tg._b(cam).msgs.has(2)); assert.deepEqual(a.nomes(), []);
  const antes = tg.main.msgs.size; tg.desvio = 80 * DIA; a.lixeira._arrumado = 0; await a.ciclo(); assert(tg.main.msgs.size < antes, 'old notes go'); tg.desvio = 0;

  // a whole folder deleted on the phone
  const via = tg.novo('Viagem'); tg.postar(via, 'v.jpg'); tg.postar(via, 'w.jpg'); await a.ciclo(); assert(a.index.get('/Viagem/v.jpg'));
  await nota('in', [`c${via.id}:*`]); await a.ciclo(); await a.ciclo(); assert(!a.index.get('/Viagem')); l = a.lixeira.lista(); assert.equal(l[0].nome, 'Viagem'); assert.equal(l[0].n, 2); assert(a.pastas.lista().find((p) => p.title === 'Viagem').lixo);
  a.lixeira.voltar([l[0].id]); await a.ciclo(); await a.ciclo(); assert(a.index.get('/Viagem/v.jpg') && a.index.get('/Viagem/w.jpg')); assert.deepEqual(a.nomes(), []);
  await nota('in', [`c${via.id}:*`]); await a.ciclo(); await a.lixeira.esvaziar(); assert(!tg.canais.has(via.id)); assert(!a.pastas.lista().some((p) => p.title === 'Viagem')); await a.ciclo(); assert.deepEqual(a.nomes(), []);
  // deleted on the phone before this Mac ever saw the folder
  const nova = tg.novo('Nova'); tg.postar(nova, 'n.jpg'); await nota('in', [`c${nova.id}:*`]); await a.ciclo(); assert(!a.index.get('/Nova')); assert.deepEqual(a.nomes(), ['Nova']); a.lixeira.voltar([`c${nova.id}:*`]); await a.ciclo(); await a.ciclo(); assert(a.index.get('/Nova/n.jpg'));
  // a file from a folder that was taken out of the drive brings the folder back
  r = await a.itens.apagar(['/Nova/n.jpg']); await a.itens.tirar('/Nova'); a.lixeira.voltar(r.lixo); assert(a.index.get('/Nova/n.jpg')); await a.ciclo(); assert(a.index.get('/Nova/n.jpg')); assert.equal(a.index.list('/Nova').length, 1);

  // Finder: file by file, then the folder. Leftovers of saving are not kept.
  const port = await a.server.listen(0), dav = (m, p) => new Promise((ok, no) => http.request({ host: '127.0.0.1', port, method: m, path: encodeURI(p), headers: { Authorization: 'Bearer t' } }, (x) => { x.resume(); x.on('end', () => ok(x.statusCode)); }).on('error', no).end());
  for (const n of ['a', 'b']) a.por(`/Camera/Fin/Sub/${n}.jpg`, cam, tg.postar(cam, n)); a.por('/Camera/Fin/c.jpg', cam, tg.postar(cam, 'c')); const tid = tg.postar(cam, 't'); a.por('/Camera/~$doc.docx', cam, tid);
  for (const p of ['/Camera/~$doc.docx', '/Camera/Fin/Sub/a.jpg', '/Camera/Fin/Sub/b.jpg', '/Camera/Fin/Sub', '/Camera/Fin/c.jpg', '/Camera/Fin']) assert.equal(await dav('DELETE', p), 204);
  assert(!tg._b(cam).msgs.has(tid)); l = a.lixeira.lista(); assert.equal(l.length, 1); assert.equal(l[0].nome, 'Fin'); assert.equal(l[0].n, 3); a.lixeira.voltar([l[0].id]); assert(a.index.get('/Camera/Fin/Sub/a.jpg') && a.index.get('/Camera/Fin/c.jpg')); await a.ciclo();
  // imported chats only leave the list, as before
  a.por('/Telegram/Chat/i.jpg', { type: 'user', id: '5' }, 1, { dono: false }); assert.equal(await dav('DELETE', '/Telegram/Chat/i.jpg'), 204); assert.deepEqual(a.nomes(), []);

  // a second Mac, with the index as the only other link
  const b = mac(tg, 'b'); let base = a.index.toJSON(); const copia = (j) => JSON.parse(JSON.stringify(j)); base = copia(base); b.index.fromJSON(copia(base));
  const juntar = (de, para) => { const x = mesclarIndices(copia(base), para.index.toJSON(), copia(de.index.toJSON())); para.index.fromJSON(copia(x.json)); para.lixeira.conferir(); base = copia(de.index.toJSON()); return x; };
  r = await a.itens.apagar(['/Camera/Fin/c.jpg']); await a.ciclo(); juntar(a, b); assert(!b.index.get('/Camera/Fin/c.jpg')); assert.deepEqual(b.nomes(), ['c.jpg']); await b.server._deleteOrphans(r && Object.values(b.lixeira.mapa()).filter((x) => x.on).flatMap((x) => x.nos[0].parts)); assert.equal(tg._b(cam).msgs.has(Number(r.lixo[0].split(':')[1])), true, 'joining never deletes what is in the Bin');
  b.lixeira.voltar(r.lixo); await b.ciclo(); assert(b.index.get('/Camera/Fin/c.jpg')); juntar(b, a); await a.ciclo(); assert(a.index.get('/Camera/Fin/c.jpg'), 'back on the other Mac too'); assert.deepEqual(a.nomes(), []);
  assert.equal(juntar(a, b).igualAoRemoto, true, 'both end up the same');
  await a.server.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('test-lixeira OK'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
