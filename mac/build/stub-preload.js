// Preload stub for build/verify-login-flow.js: the real UI, but without the engine behind it.
'use strict';
const { contextBridge } = require('electron');

const canais = [
  'estado', 'enviarCodigo', 'entrar', 'senha', 'qrIniciar', 'qrCancelar', 'pararReconexao',
  'limparPrevias', 'cancelarTransferencia', 'pausarTransferencias', 'cancelarTudo', 'descartarFalha', 'montar', 'desmontar', 'instalarWinfsp', 'abrirUnidade', 'abrirPasta', 'listarPasta', 'abrirArquivo', 'guiaChave', 'enviarArquivos', 'escolherArquivos', 'baixarItens', 'mostrarBaixado', 'apagarItens', 'listarLixo', 'voltarDoLixo', 'apagarDoLixo', 'esvaziarLixo', 'moverItens', 'renomearItem', 'novaPastaEm', 'tirarPasta', 'listarDestinos', 'novaPasta', 'renomearPasta', 'sincronizarPastas', 'letras', 'backup',
  'conversas', 'salvarSync', 'sincronizar', 'buscarMudancas', 'reativarPasta', 'esquecerPasta',
  'sair', 'abrirDados', 'opcoes', 'salvarOpcoes', 'escolherPastaCache', 'validarChaveApi',
  'salvarChaveApi', 'limparChaveApi', 'cifraLigar', 'cifraDesligar', 'cifraDesbloquear', 'cifraTrocar',
  'verificarAtualizacao', 'ignorarAtualizacao', 'abrirAtualizacao', 'instalarAtualizacao', 'copiarItens',
];

let estadoAtual = { status: 'desconectado', hasApi: false, variante: 'public', user: null, qr: null, sync: { pastas: [] }, stats: { bytes: 0, files: 0, dirs: 0 }, freeLetters: ['T', 'U'], letter: 'T', miniaturas: null, previas: null, cifra: null, apiKey: null, winfsp: true, channel: null, activity: [], log: [] };
const api = {};
const respostas = {};
const chamadas = [];
for (const k of canais) api[k] = async (...a) => { chamadas.push({ canal: k, args: a }); return (typeof respostas[k] === 'function' ? await respostas[k](...a) : respostas[k] ? respostas[k] : { ok: true, data: {} }); };
// contextBridge copies values across worlds, so the call log is handed over through functions
// (a shared array would read as a frozen snapshot inside the page).
api.__chamadas = () => chamadas.map((c) => ({ canal: c.canal, args: c.args.slice() }));
api.__limparChamadas = () => { chamadas.length = 0; };
api.estado = async () => { chamadas.push({ canal: 'estado', args: [] }); return { ok: true, data: estadoAtual }; };
api.__setEstado = (s) => { estadoAtual = s; };
api.__setResposta = (canal, r) => { respostas[canal] = r; };
api.aoMudarEstado = () => {};
api.aoErro = () => {};
api.aoTelaCheia = () => {};
let dedos = () => {}, anda = () => {}, pede = () => {};
api.moverJanela = (d) => { chamadas.push({ canal: 'moverJanela', args: [d] }); };
api.duploNoTopo = () => { chamadas.push({ canal: 'duploNoTopo', args: [] }); };
api.aoPedirAtualizacao = (fn) => { pede = fn; }; api.__pedeAtualizacao = () => pede();
api.aoMoverDedos = (fn) => { dedos = fn; }; api.__dedos = (d) => dedos(d);
api.aoAtualizar = (fn) => { anda = fn; }; api.__anda = (d) => anda(d);
api.caminhoDe = (f) => '/Users/asha/Desktop/' + f.name;
api.aoTrocarChave = () => {};

contextBridge.exposeInMainWorld('api', api);
