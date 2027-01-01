'use strict';
// Downloads, delete, move, rename and new folders done in the window (src/baixas.js, src/itens.js).
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { Baixas } = require('../src/baixas'); const { Itens } = require('../src/itens');
const Idx = require('../src/index-store'); const Store = Idx.IndexStore || Idx.Index || Object.values(Idx).find((x) => /^class/.test(String(x)));
const ate = async (f, m) => { for (let i = 0; i < 400; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('timeout: ' + m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'itens-')), dest = path.join(dir, 'Downloads');
  const ix = new Store(path.join(dir, 'indice.json'));
  const dados = {}, por = (p, n, m) => { ix.mkdirp(path.posix.dirname(p), true); dados[p] = Buffer.alloc(n, p); ix.putFile ? ix.putFile(p, { size: n, mtime: 1.6e12, parts: [{ msgId: m, size: n }] }) : ix.put(p, { size: n, mtime: 1.6e12, parts: [{ msgId: m, size: n }] }); };
  por('/Camera/a.jpg', 300000, 1); por('/Camera/b.jpg', 10, 2); por('/Camera/Trip/c.txt', 5, 3); por('/Camera/zero.txt', 0, 4); por('/Work/b.jpg', 7, 5); por('/Telegram/Chat/x.jpg', 5, 6);
  let modo = 'ok', lidas = [];
  const orig = new Map(); for (const n of ix.nodes.values()) if (n.type === 'file') orig.set(n.parts[0].msgId, dados[n.path]);
  const bx = new Baixas({ index: () => ix, log() {}, mudou() {}, pausas: [5, 5], ler: async function* (n, a, b) {
    lidas.push(a); const d = orig.get(n.parts[0].msgId);
    for (let o = a; o <= b; o += 65536) { if (modo === 'cai' && o > 0) { modo = 'ok'; throw new Error('net'); } if (modo === 'nunca') throw new Error('net'); if (modo === 'lento') await new Promise((r) => setTimeout(r, 60)); yield d.subarray(o, Math.min(b + 1, o + 65536)); }
  } });
  const ler = (p) => fs.readFileSync(path.join(dest, p));
  await bx.adicionar(['/Camera/a.jpg'], dest); await ate(() => !bx.total(), 'one'); assert(ler('a.jpg').equals(dados['/Camera/a.jpg'])); assert.equal(fs.statSync(path.join(dest, 'a.jpg')).mtimeMs, 1.6e12);
  await bx.adicionar(['/Camera/a.jpg'], dest); await ate(() => !bx.total(), 'again'); assert(ler('a 2.jpg').equals(ler('a.jpg')));
  await bx.adicionar(['/Camera/b.jpg', '/Work/b.jpg'], dest); await ate(() => !bx.total(), 'same names'); assert.equal(ler('b.jpg').length, 10); assert.equal(ler('b 2.jpg').length, 7);
  const r = await bx.adicionar(['/Camera'], dest); assert.equal(r.novos, 4); await ate(() => !bx.total(), 'folder'); assert.equal(ler('Camera/Trip/c.txt').length, 5); assert.equal(ler('Camera/zero.txt').length, 0);
  modo = 'cai'; lidas = []; await bx.adicionar(['/Camera/a.jpg'], dest); await ate(() => !bx.total(), 'resume'); assert(ler('a 3.jpg').equals(dados['/Camera/a.jpg'])); assert(lidas[1] > 0, 'goes on where it stopped');
  modo = 'nunca'; await bx.adicionar(['/Camera/b.jpg'], dest); await ate(() => !bx.total(), 'fail'); assert.equal(bx.falhas.size, 1); assert(bx.lista()[0].id.startsWith('bxf:')); bx.descartar(bx.lista()[0].id); assert.equal(bx.lista().length, 0); assert(!fs.existsSync(path.join(dest, 'b 3.jpg')));
  modo = 'lento'; await bx.adicionar(['/Camera/a.jpg'], dest); const id = bx.lista()[0].id; assert(bx.cancelar(id)); await ate(() => !bx.total(), 'cancel'); assert(!fs.existsSync(path.join(dest, 'a 4.jpg'))); assert.equal(bx.falhas.size, 0);
  { const dorme = (ms) => new Promise((q) => setTimeout(q, ms)); lidas = []; await bx.adicionar(['/Camera/a.jpg', '/Camera/b.jpg', '/Work/b.jpg'], dest); await dorme(150); bx.pausar(true); await dorme(100); const f = bx.lista()[0].done; await dorme(200);
    assert.equal(bx.lista()[0].done, f, 'paused means still'); assert(f > 0 && f < 300000); bx.pausar(false); await ate(() => !bx.total(), 'after pause'); assert(ler('a 4.jpg').equals(dados['/Camera/a.jpg'])); assert(lidas.includes(f), 'goes on from the same byte'); assert.equal(bx.falhas.size, 0);
    await bx.adicionar(['/Camera/a.jpg'], dest); await dorme(80); bx.pausar(true); await dorme(80); assert(bx.cancelar(bx.lista()[0].id)); await ate(() => !bx.total(), 'cancel while paused'); assert(!bx.pausado, 'the next one does not start on hold');
    await bx.adicionar(['/Camera'], dest); await dorme(80); bx.pausar(true); bx.cancelarTudo(); await ate(() => !bx.total(), 'cancel all'); fs.rmSync(path.join(dest, 'a 4.jpg')); }
  assert(!fs.readdirSync(dest).some((f) => f.endsWith('.part')), 'no leftovers'); modo = 'ok';
  await assert.rejects(bx.adicionar(['/nope'], dest)); await assert.rejects(bx.adicionar(['/'], dest));
  // changes
  let levados = [], novo = 100, falha = 0;
  let orfas = [], movidos = [], subindo = [];
  const it = new Itens({ index: () => ix, server: () => ({ _deleteOrphans: async (p) => orfas.push(...p.map((x) => x.msgId)) }), pastas: () => ({ canalPara: async (p) => ({ type: 'channel', id: p.split('/')[1] }), aoMover: (a, b) => movidos.push([a, b]), antesDeApagar: () => true }), enviando: () => subindo, novaPasta: async (p) => ix.mkdirp(p, true), mudou() {}, encaminhar: async (de, ids, para) => { levados.push([de, ids, para]); return ids.map((i) => (falha && i === falha ? null : ++novo)); } });
  assert.deepEqual(it.destinos(), ['/Camera', '/Camera/Trip', '/Work']);
  await assert.rejects(it.apagar(['/Camera'])); await assert.rejects(it.apagar(['/Telegram/Chat/x.jpg'])); await assert.rejects(it.apagar(['/'])); assert.equal(orfas.length, 0);
  subindo = ['/Camera/Trip/new.jpg']; await assert.rejects(it.apagar(['/Camera/Trip']), /uploading/); await assert.rejects(it.tirar('/Camera')); subindo = [];
  await it.mover(['/Camera/b.jpg'], '/Work'); assert(ix.get('/Work/b 2.jpg') && ix.get('/Work/b.jpg') && !ix.get('/Camera/b.jpg')); assert.equal(movidos.length, 1);
  await assert.rejects(it.mover(['/Camera/Trip'], '/Camera/Trip')); await assert.rejects(it.mover(['/Camera/a.jpg'], '/Telegram')); assert.deepEqual(await it.mover(['/Camera/a.jpg'], '/Camera'), { movidos: 0, de: [] });
  { // copies: own messages, own names, folders with what is in them
    assert.deepEqual(await it.copiar(['/Camera/Trip', '/Camera/a.jpg', '/Telegram/Chat/x.jpg'], '/Work'), { copiados: 3 });
    const c = ix.get('/Work/a.jpg'); assert(c && c.size === 300000 && c.mtime === 1.6e12 && c.parts[0].msgId > 100 && c.parts[0].chat.id === 'Work'); assert(ix.get('/Work/Trip/c.txt') && ix.get('/Work/x.jpg') && ix.get('/Camera/a.jpg').parts[0].msgId === 1);
    await it.copiar(['/Work/a.jpg'], '/Work'); assert(ix.get('/Work/a 2.jpg').parts[0].msgId !== c.parts[0].msgId, 'a copy next to it'); assert.deepEqual(levados.at(-1)[0], { type: 'channel', id: 'Work' });
    await assert.rejects(it.copiar(['/Camera/Trip'], '/Camera/Trip')); await assert.rejects(it.copiar(['/Camera/a.jpg'], '/Telegram')); await assert.rejects(it.copiar(['/Camera/a.jpg'], '/'));
    falha = 3; orfas = []; const antes = ix.nodes.size; await assert.rejects(it.copiar(['/Camera/a.jpg', '/Camera/Trip'], '/Work'), /could not copy/); assert.equal(ix.nodes.size, antes, 'all or nothing'); assert.equal(orfas.length, 1, 'half a copy is cleaned up'); falha = 0;
    orfas = []; await it.apagar(['/Work/a.jpg', '/Work/a 2.jpg', '/Work/Trip', '/Work/x.jpg']); assert(orfas.every((i) => i > 100) && orfas.length === 4, 'the originals stay'); orfas = []; }
  await it.renomear('/Camera/a.jpg', 'A.jpg'); assert.equal(ix.get('/Camera/a.jpg').path, '/Camera/A.jpg'); await assert.rejects(it.renomear('/Camera/A.jpg', 'zero.txt'), /already/);
  await it.criar('/Camera', 'New'); assert(ix.get('/Camera/New')); await assert.rejects(it.criar('/Camera', 'New')); await assert.rejects(it.criar('/', 'Telegram'));
  assert.deepEqual(await it.apagar(['/Camera/Trip', '/Camera/Trip/c.txt', '/Camera/A.jpg']), { apagados: 3 }); assert.deepEqual(orfas.sort(), [1, 3]); assert(!ix.get('/Camera/Trip'));
  await it.tirar('/Work'); assert(!ix.get('/Work')); assert.deepEqual(orfas, [1, 3], 'removing a folder keeps its messages');
  fs.rmSync(dir, { recursive: true, force: true }); console.log('test-itens OK'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
