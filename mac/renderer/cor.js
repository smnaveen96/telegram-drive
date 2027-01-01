// The theme colour. One choice drives buttons, switches, folders and the light behind the glass.
export const CORES = [['azul', 'Blue'], ['roxo', 'Purple'], ['rosa', 'Pink'], ['vermelho', 'Red'], ['laranja', 'Orange'], ['verde', 'Green'], ['mar', 'Teal'], ['grafite', 'Graphite']];
export const corAtual = () => { const c = localStorage.getItem('cor'); return CORES.some(([k]) => k === c) ? c : 'azul'; };
export function pintar(c = corAtual()) { document.documentElement.dataset.cor = c; }
pintar();
