'use strict';
// Files added from the window: names, folders, duplicates, retries, cancelling. No Telegram, no mounted drive.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { IndexStore } = require('../src/index-store');
const { DriveServer } = require('../src/webdav');
const { Envios } = require('../src/envios');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'envios-'));
const st = { n: 1, dados: new Map(), falhar: 0, lento: 0, junto: 0, maxJunto: 0,
  novoEnvio() { const b = []; let morto = false; st.junto++; st.maxJunto = Math.max(st.maxJunto, st.junto); let fim = false; const sair = () => { if (!fim) { fim = true; st.junto--; } };
    return { escrever: async (x) => { if (st.lento) await new Promise((r) => setTimeout(r, st.lento)); if (morto) throw new Error('stopped'); b.push(Buffer.from(x)); },
      concluir: async () => { sair(); if (st.falhar-- > 0) throw new Error('CONNECTION'); const d = Buffer.concat(b), id = st.n++; st.dados.set(id, d); return { msgId: id, size: d.length }; }, cancelar() { morto = true; sair(); } }; },
  async deleteMessages() {} };
const criadas = [];
const index = new IndexStore(path.join(base, 'i.json'));
const server = new DriveServer({ index, storage: st, token: 'k', log: () => {}, ganchos: { aoCriarPasta: (p) => criadas.push(p) } });
const e = new Envios({ index: () => index, server: () => server, token: () => 'k', log: () => {}, mudou: () => {}, pausas: [30, 60] });
const pronto = async (ms = 8000) => { const t = Date.now(); while (e.total()) { if (Date.now() - t > ms) throw new Error('too slow'); await new Promise((r) => setTimeout(r, 10)); } };
const src = path.join(base, 'src'), arq = (n, c) => { const p = path.join(src, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); return p; };
const conteudo = (p) => { const n = index.get(p); return n && Buffer.concat(n.parts.map((x) => st.dados.get(x.msgId))); };
(async () => {
  await server.listen(0);
  const big = Buffer.alloc(9e6, 7); big[8999999] = 1;
  const a = arq('a.jpg', 'AAA'), b = arq('Ünï çö #1 100%.mov', big), z = arq('zero.txt', '');
  let r = await e.adicionar('/Camera', [a, b, z, a]); assert.deepStrictEqual(r, { novos: 3, repetidos: 0, ilegiveis: 0 }); await pronto();
  assert(conteudo('/Camera/a.jpg').equals(Buffer.from('AAA'))); assert(conteudo('/Camera/' + path.basename(b).normalize('NFC')).equals(big)); assert.strictEqual(index.get('/Camera/zero.txt').size, 0);
  assert.deepStrictEqual(criadas, ['/Camera'], 'a new folder gets its channel'); assert.strictEqual(fs.readFileSync(a, 'utf8'), 'AAA', 'original untouched');
  r = await e.adicionar('/Camera', [a]); assert.strictEqual(r.repetidos, 1);
  const a2 = arq('outra/a.jpg', 'BBBB'); await e.adicionar('/Camera', [a2]); await pronto(); assert(conteudo('/Camera/a 2.jpg').equals(Buffer.from('BBBB'))); assert(conteudo('/Camera/a.jpg').equals(Buffer.from('AAA')), 'nothing replaced');
  // whole folder on the drive page, with rubbish and a link inside
  arq('Trip/1.jpg', '1'); arq('Trip/Day 2/2.jpg', '22'); arq('Trip/.DS_Store', 'x'); arq('Trip/._1.jpg', 'x'); fs.mkdirSync(path.join(src, 'Trip/Empty')); fs.symlinkSync(src, path.join(src, 'Trip/loop'));
  r = await e.adicionar('/', [path.join(src, 'Trip')]); assert.strictEqual(r.novos, 2); await pronto();
  assert(conteudo('/Trip/Day 2/2.jpg').equals(Buffer.from('22'))); assert.strictEqual(index.get('/Trip/Empty').type, 'dir'); assert(!index.get('/Trip/loop') && !index.get('/Trip/.DS_Store'));
  await assert.rejects(e.adicionar('/', [a]), /Choose a folder/); await assert.rejects(e.adicionar('/Telegram/X', [a]), /imported/); await assert.rejects(e.adicionar('/Camera', ['']), /not files/);
  // a dropped connection is tried again; a lasting one ends as one clear row
  st.falhar = 2; const c = arq('c.jpg', 'CC'); await e.adicionar('/Camera', [c]); await pronto(); assert(conteudo('/Camera/c.jpg')); assert.strictEqual(server.falhas.size, 0);
  st.falhar = 99; await e.adicionar('/Camera', [arq('d.jpg', 'D')]); await pronto(); st.falhar = 0; assert.strictEqual(server.falhas.size, 1); assert(!index.get('/Camera/d.jpg'));
  await e.adicionar('/Camera', [path.join(src, 'd.jpg')]); await pronto(); assert(index.get('/Camera/d.jpg')); assert.strictEqual(server.falhas.size, 0, 'adding it again clears the failure');
  r = await e.adicionar('/Camera', [path.join(src, 'gone.jpg')]); assert.strictEqual(r.ilegiveis, 1); assert.match([...server.falhas.values()][0].error, /moved or deleted/); server.falhas.clear();
  // many files: two at a time, six rows and "more"; cancel one, the rest, and the running one
  st.lento = 25; st.maxJunto = 0; const muitos = [...Array(30)].map((_, i) => arq(`m/${i}.bin`, Buffer.alloc(3e6 + i, i)));
  await e.adicionar('/Many', muitos); await new Promise((q) => setTimeout(q, 60));
  let l = e.lista(); assert.strictEqual(l.length, 7); assert.strictEqual(l[6].conta, 22); assert.strictEqual(l[6].name, '22 more files');
  e.cancelar(l[0].id); assert.strictEqual(e.fila.length, 27); e.cancelar('env:resto'); assert.strictEqual(e.fila.length, 6);
  const voo = [...e.ativos.keys()][0]; e.cancelar(voo); await pronto(); st.lento = 0;
  assert(!index.get(voo)); assert.strictEqual(index.list('/Many').length, 7); assert.strictEqual(st.maxJunto, 2); assert.strictEqual(server.falhas.size, 0, 'cancelling is not a failure');
  await e.adicionar('/Many', [muitos[Number(path.basename(voo, '.bin'))]]); await pronto(); assert(index.get(voo), 'a cancelled file can be added again at once');
  await e.adicionar('/Many', muitos); await new Promise((q) => setTimeout(q, 5)); e.parar(); await pronto(); 
  // pause: nothing moves, everything is kept; it goes on from the same byte; cancelling works while paused; adding goes on
  const dorme = (ms) => new Promise((q) => setTimeout(q, ms)), g = [...Array(5)].map((_, i) => arq(`p/${i}.bin`, Buffer.alloc(6e6 + i, i + 1)));
  st.lento = 15; const antesN = st.n; await e.adicionar('/Pausa', g); await dorme(60); e.pausar(true); await dorme(120);
  const feito = () => [e.total(), e.fila.length, st.n, index.list('/Pausa').length].join(); const f1 = feito(); await dorme(250); assert.strictEqual(feito(), f1, 'paused means still'); assert(e.total() > 0);
  const fora = [...e.ativos.keys()][0]; e.cancelar(fora); await dorme(80); assert(!e.meu(fora), 'cancel works while paused');
  e.pausar(false); await pronto(); assert.strictEqual(index.list('/Pausa').length, 4); assert(!index.get(fora)); for (let i = 0; i < 5; i++) { const p = `/Pausa/${i}.bin`; if (p !== fora) assert(conteudo(p).equals(fs.readFileSync(g[i])), 'same bytes after a pause'); } assert(st.n > antesN && server.falhas.size === 0);
  await e.adicionar('/Pausa2', g); await dorme(40); e.pausar(true); await e.adicionar('/Pausa2', [arq('p/new.bin', 'new')]); assert(!server.pausado, 'adding goes on'); await pronto(); assert.strictEqual(index.list('/Pausa2').length, 6);
  await e.adicionar('/Pausa3', g); await dorme(40); e.pausar(true); await dorme(60); e.parar(); await dorme(80); assert.strictEqual(e.total(), 0); assert(![...server.active.values()].some((a) => a.type === 'enviando')); e.pausar(false); st.lento = 0;
  console.log('OK test-envios'); await server.close(); fs.rmSync(base, { recursive: true, force: true }); process.exit(0);
})().catch((x) => { console.error(x); process.exit(1); });
