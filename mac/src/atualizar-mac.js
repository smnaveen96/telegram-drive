'use strict';
// Puts a newer version in place of the running app: download, check the signature, unpack, swap, reopen.
// Every package is signed with a key that is not on GitHub, so a file swapped there by someone else is refused.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const correr = promisify(execFile);

const CHAVE = 'MCowBQYDK2VwAyEAbB3JT/kuHffWEJoFtcVyRCkjK2ROOQLgNm1IeMlwHAo=';
const recado = (versao, sha) => Buffer.from(`telegram-drive ${versao} ${sha}`);

function conferir(versao, sha, assinatura, chave = CHAVE) {
  try { return crypto.verify(null, recado(versao, sha), crypto.createPublicKey({ key: Buffer.from(chave, 'base64'), format: 'der', type: 'spki' }), Buffer.from(String(assinatura).trim(), 'base64')); } catch { return false; }
}

/** Saves `url` as `para`. Goes on where a broken download stopped. Resolves to its SHA-256. */
async function baixar(url, para, { fetch, aoAndar = () => {}, tentativas = 4, pausa = 1500 }) {
  let total = 0;
  for (let vez = 1; ; vez++) {
    const tem = fs.existsSync(para) ? fs.statSync(para).size : 0;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Tele2Drive-update', ...(tem ? { Range: `bytes=${tem}-` } : {}) } });
      if (r.status === 416) break;   // all of it is already here
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const segue = tem && r.status === 206; let feito = segue ? tem : 0;
      total = feito + Number(r.headers.get('content-length') || 0);
      const f = await fs.promises.open(para, segue ? 'a' : 'w');
      try { for await (const b of r.body) { await f.write(b); feito += b.length; aoAndar(feito, total); } } finally { await f.close(); }
      if (total && feito < total) throw new Error('connection closed early');
      break;
    } catch (e) { if (vez >= tentativas) throw new Error('The download stopped. Check your connection and try again.', { cause: e }); await new Promise((ok) => setTimeout(ok, pausa)); }
  }
  const h = crypto.createHash('sha256'); for await (const b of fs.createReadStream(para)) h.update(b);
  return h.digest('hex');
}

/** The saved login opens only for an app signed like the one that saved it. So the new one gets this Mac's own signature, if the running one has it. */
async function assinarComo(atual, nova) {
  const { stderr } = await correr('/usr/bin/codesign', ['-dvv', atual]).catch(() => ({ stderr: '' }));
  const quem = (stderr.match(/^Authority=(.+)$/m) || [])[1];
  if (!quem) return false;
  const { stdout } = await correr('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning']).catch(() => ({ stdout: '' }));
  const linha = stdout.split('\n').find((l) => l.includes(`"${quem}"`)), id = linha && (linha.match(/\b[0-9A-F]{40}\b/) || [])[0];
  if (!id) return false;
  await correr('/usr/bin/codesign', ['--force', '--deep', '-s', id, '--timestamp=none', nova]);
  return true;
}

async function preparar({ pasta, versao, zip, sig, fetch, aoAndar, atual, chave }) {
  fs.rmSync(path.join(pasta, 'novo'), { recursive: true, force: true }); fs.mkdirSync(path.join(pasta, 'novo'), { recursive: true });
  const arq = path.join(pasta, `${versao}.zip`);
  for (const f of fs.readdirSync(pasta)) if (f.endsWith('.zip') && f !== `${versao}.zip`) fs.rmSync(path.join(pasta, f));
  const r = await fetch(sig, { headers: { 'User-Agent': 'Tele2Drive-update' } });
  if (!r.ok) throw new Error('The download stopped. Check your connection and try again.');
  const assinatura = await r.text(), sha = await baixar(zip, arq, { fetch, aoAndar });
  if (!conferir(versao, sha, assinatura, chave)) { fs.rmSync(arq, { force: true }); throw new Error('This update is damaged or not ours, so it was not installed. Try again later.'); }
  await correr('/usr/bin/ditto', ['-x', '-k', arq, path.join(pasta, 'novo')]);
  const nova = path.join(pasta, 'novo', 'Tele2Drive.app');
  if (!fs.existsSync(path.join(nova, 'Contents', 'Info.plist'))) throw new Error('This update is not complete. Try again later.');
  await correr('/usr/bin/xattr', ['-cr', nova]).catch(() => {});
  if (atual) await assinarComo(atual, nova).catch(() => false);
  await correr('/usr/bin/codesign', ['--verify', '--deep', nova]);
  fs.rmSync(arq, { force: true });
  return nova;
}

/** Waits for this app to close, swaps the two and opens the new one. If the swap fails the old one comes back. */
function trocar(nova, atual, pasta, pid = process.pid) {
  const script = `i=0; while kill -0 "$1" 2>/dev/null && [ $i -lt 600 ]; do sleep 0.1; i=$((i+1)); done
kill -0 "$1" 2>/dev/null && exit 1
rm -rf "$4"; mv "$3" "$4" || { open "$3"; exit 1; }
mv "$2" "$3" || { rm -rf "$3"; mv "$4" "$3"; }
open "$3"`;
  spawn('/bin/sh', ['-c', script, 'sh', String(pid), nova, atual, path.join(pasta, 'antiga.app')], { detached: true, stdio: 'ignore' }).unref();
}

module.exports = { conferir, recado, baixar, preparar, trocar, assinarComo };
