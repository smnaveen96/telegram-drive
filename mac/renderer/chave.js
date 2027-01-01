import './cor.js';
const $ = (id) => document.getElementById(id), ver = (id, sim) => $(id).classList.toggle('oculto', !sim);
const PASSO = { phone: 1, code: 1, create: 2, found: 3, saving: 3, saved: 4 };
function texto(id, t, p) { $(id).querySelector('b').textContent = t; $(id).querySelector('p').textContent = p; }
function mostrar(s) {
  const n = PASSO[s.fase], tinha = s.tinha;
  $('intro').textContent = tinha ? 'You already have a key. Save it and you are done.' : 'You do this once. The page on the right moves along with you.';
  texto('p1', s.fase === 'code' ? 'Type the code' : 'Sign in to Telegram', s.fase === 'code' ? 'Telegram sent you a message in the Telegram app, not by SMS. Type its code on the right.' : 'Type your phone number on the right and press Next.');
  texto('p2', tinha ? 'You already have a key' : 'Create your key', 'Everything is filled in. Just press Create on the right.');
  texto('p3', s.fase === 'saved' ? 'Your key is saved' : s.fase === 'saving' ? 'Saving…' : 'Save it here',
    s.fase === 'saved' ? 'Next, sign in to your account.' : s.mesma ? 'This Mac already uses this key.' : s.entrou && s.fase === 'found' ? 'Changing the key signs you out. Your files stay in Telegram.' : 'Nothing to copy. It is taken from the page.');
  for (const k of [1, 2, 3]) { const li = $('p' + k); li.classList.toggle('agora', k === n); li.classList.toggle('feito', k < n); li.querySelector('.num').textContent = k < n ? '' : k; if (k === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); }
  ver('btTelegram', s.fase === 'code'); ver('btUsar', s.fase === 'found' && !s.mesma);
  const aviso = s.escondida ? 'Your key can’t be read from this page. Copy api_id and api_hash there, close this window and choose “I already have a key”.'
    : s.demora ? `${s.erro ? `Telegram says: ${s.erro}. ` : ''}If Telegram refuses, turn off your VPN and try again, or wait a few hours.` : s.erro ? (s.fase === 'found' ? s.erro : `Telegram says: ${s.erro}`) : '';
  $('erro').textContent = aviso; ver('erro', !!aviso);
  ver('semRede', s.semRede); ver('pronto', s.fase === 'saved');
}
$('btTelegram').onclick = () => guia.fazer('telegram'); $('btUsar').onclick = () => guia.fazer('guardar'); $('btDeNovo').onclick = () => guia.fazer('denovo');
addEventListener('keydown', (e) => { if (e.key === 'Escape') guia.fazer('fechar'); });
guia.aoMudar(mostrar);
mostrar({ fase: 'phone' });
guia.fazer('pronta');
