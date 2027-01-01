'use strict';
// The updater: a broken download goes on, a changed file is refused, the apps are swapped and the old one is kept when that fails.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), assert = require('assert'), { execFileSync, spawn } = require('child_process');
const A = require('../src/atualizar-mac');
(async () => {
  if (process.platform !== 'darwin') return console.log('test-atualizar-mac skipped');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atz-')), par = crypto.generateKeyPairSync('ed25519'), chave = par.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const faz = (casa, v) => { const a = path.join(dir, casa, 'Tele2Drive.app/Contents'); fs.mkdirSync(a + '/MacOS', { recursive: true }); fs.writeFileSync(a + '/MacOS/Tele2Drive', '#!/bin/sh\nexit 0\n', { mode: 0o755 }); fs.writeFileSync(a + '/v.txt', v); fs.mkdirSync(a + '/Resources'); fs.renameSync(a + '/v.txt', a + '/Resources/v.txt'); fs.writeFileSync(a + '/Info.plist', `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>Tele2Drive</string><key>CFBundleIdentifier</key><string>t.t</string><key>LSUIElement</key><true/></dict></plist>`); execFileSync('codesign', ['--force', '-s', '-', path.join(dir, casa, 'Tele2Drive.app')], { stdio: 'ignore' }); return path.join(dir, casa, 'Tele2Drive.app'); };
  const nova = faz('fonte', 'new'), atual = faz('apps', 'old'), zip = path.join(dir, 'n.zip'); execFileSync('ditto', ['-c', '-k', '--keepParent', nova, zip]);
  let corpo = Buffer.concat([fs.readFileSync(zip)]), corta = 1, faixas = [];
  const sha = crypto.createHash('sha256').update(corpo).digest('hex'), assina = (v) => crypto.sign(null, A.recado(v, sha), par.privateKey).toString('base64'); let sig = assina('1.6.0');
  const srv = http.createServer((q, r) => {
    if (q.url === '/sig') return r.end(sig);
    const de = Number((q.headers.range || '').match(/\d+/) || 0); faixas.push(de);
    r.writeHead(de ? 206 : 200, { 'Content-Length': corpo.length - de });
    if (corta) { corta = 0; r.write(corpo.subarray(de, 900)); setTimeout(() => r.destroy(), 60); } else r.end(corpo.subarray(de));
  }); await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const casa = `http://127.0.0.1:${srv.address().port}`, pasta = path.join(dir, 'dados'), pede = (o = {}) => A.preparar({ pasta, versao: '1.6.0', zip: casa + '/zip', sig: casa + '/sig', fetch, atual, chave, aoAndar: (f, t) => { passo = [f, t]; }, ...o }); let passo;
  fs.mkdirSync(pasta); fs.writeFileSync(path.join(pasta, '1.5.0.zip'), 'old');
  const p = await pede(); assert.deepEqual(faixas, [0, 900], 'goes on where it stopped'); assert.deepEqual(passo, [corpo.length, corpo.length]); assert.equal(fs.readFileSync(p + '/Contents/Resources/v.txt', 'utf8'), 'new'); assert(!fs.readdirSync(pasta).some((f) => f.endsWith('.zip')));
  await assert.rejects(pede({ versao: '1.7.0' }), /not ours/); await assert.rejects(pede({ chave: undefined }), /not ours/, 'another key');
  const bom = corpo; corpo = Buffer.from(bom); corpo[40] ^= 1; await assert.rejects(pede(), /not ours/); assert(!fs.existsSync(path.join(pasta, '1.6.0.zip')), 'a bad file is not kept'); corpo = bom;
  const q = await pede(), vida = spawn('sleep', ['1']), le = () => { try { return fs.readFileSync(atual + '/Contents/Resources/v.txt', 'utf8'); } catch { return ''; } }; A.trocar(q, atual, pasta, vida.pid);
  await new Promise((ok) => setTimeout(ok, 400)); assert.equal(le(), 'old', 'waits for the app to close'); for (let i = 0; i < 60 && le() !== 'new'; i++) await new Promise((ok) => setTimeout(ok, 100)); assert.equal(le(), 'new');
  A.trocar(path.join(dir, 'nowhere.app'), atual, pasta, 999999); await new Promise((ok) => setTimeout(ok, 1200)); assert.equal(le(), 'new', 'a failed swap puts the app back');
  srv.close(); fs.rmSync(dir, { recursive: true, force: true }); console.log('test-atualizar-mac OK'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
