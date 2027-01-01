// node build/sign-update.js <version> <zip> <private key>: writes <zip>.sig, which the app checks before it installs anything.
const fs = require('fs'), crypto = require('crypto'), { recado, conferir } = require('../src/atualizar-mac');
const [versao, zip, chave] = process.argv.slice(2), sha = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
const sig = crypto.sign(null, recado(versao, sha), fs.readFileSync(chave, 'utf8')).toString('base64');
if (!conferir(versao, sha, sig)) { console.error('The key does not match the one in the app.'); process.exit(1); }
fs.writeFileSync(`${zip}.sig`, sig); console.log('signed', sha);
