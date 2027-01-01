// Two fingers sideways: the edge swells towards them with an arrow in it, as in Arc. It follows the fingers, stays where
// they rest, and the page turns when they lift. Pulling back calls it off.
const FOLGA = 10, PRECISO = 92;   // how far before it shows, and before it counts

/** @param {{pode:(d:number)=>boolean, virar:(d:number)=>void}} o  -1 is back, 1 is forward */
export function criarDeslize(o) {
  const el = document.createElement('div'), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), onda = document.createElementNS(ns, 'path'), seta = document.createElement('span');
  el.className = 'deslize'; el.setAttribute('popover', 'manual'); el.setAttribute('aria-hidden', 'true'); svg.setAttribute('viewBox', '0 0 84 260'); seta.className = 'sym s-back';
  svg.append(onda); el.append(svg, seta); document.body.append(el);
  let baixo = false, soma = 0, lado = 0, alto = 0, travado = 0, quanto = 0, para = 0, ultimos = [], volta = 0;

  function pintar(q, d) {
    quanto = q;
    const r = q <= 1 ? q : 1 + 0.16 * (1 - Math.exp(1 - q));   // past the turning point it gives way less and less
    if (r <= 0.02) { if (el.matches(':popover-open')) el.hidePopover(); return; }
    if (!el.matches(':popover-open')) el.showPopover();   // above the photo viewer too
    const f = 62 * r, h = 130 * (0.72 + 0.28 * Math.min(1, r));
    el.classList.toggle('frente', d > 0); el.classList.toggle('cheio', q >= 1);
    onda.setAttribute('d', `M0 ${130 - h}C0 ${130 - h * 0.5} ${f} ${130 - h * 0.46} ${f} 130C${f} ${130 + h * 0.46} 0 ${130 + h * 0.5} 0 ${130 + h}Z`);
    svg.style.opacity = Math.min(1, r * 1.6); seta.style.opacity = Math.min(1, r * 1.3);
    seta.style.setProperty('--x', `${-26 + 42 * r}px`);
  }
  function recolher(espera) {
    cancelAnimationFrame(volta); const de = quanto, d = para; let t0 = 0; if (!de) return;
    const passo = (t) => { t0 ||= t + espera; const k = Math.min(1, Math.max(0, (t - t0) / 200)); pintar(de * (1 - k * k * (3 - 2 * k)), d); if (k < 1) volta = requestAnimationFrame(passo); };
    volta = requestAnimationFrame(passo);
  }
  return ({ fase, dx, dy }) => {
    if (fase === 1) { cancelAnimationFrame(volta); pintar(0, 1); baixo = true; soma = lado = alto = travado = 0; ultimos = []; }
    if (!baixo) return;
    if (fase === 1 || fase === 4) {
      // fingers never move perfectly straight: which way it goes is decided early and then kept
      if (!travado) { lado += Math.abs(dx); alto += Math.abs(dy); if (lado + alto < 6) return; travado = lado > alto * 1.2 ? 1 : 2; }
      if (travado === 2) { lado = lado * 0.85 + Math.abs(dx); alto = alto * 0.85 + Math.abs(dy); if (lado > alto * 2.5 && lado > 24) travado = 1; else return; }
      soma += dx; const agora = performance.now(); ultimos.push([agora, dx]); while (agora - ultimos[0][0] > 90) ultimos.shift();
      const d = soma > 0 ? -1 : 1, longe = Math.abs(soma) - FOLGA;
      if (longe <= 0 || !o.pode(d)) return pintar(0, d);
      para = d; return pintar(longe / PRECISO, d);
    }
    if (fase !== 8 && fase !== 16) return;
    baixo = false; if (!quanto) return;
    const agora = performance.now(), fim = ultimos.filter((x) => agora - x[0] < 90).reduce((n, x) => n + x[1], 0) * -para;   // a flick counts for more than its length
    if (fase === 16 || fim < -8 || (quanto < 1 && quanto + fim / PRECISO < 1)) return recolher(0);
    if (quanto < 1) pintar(1, para);
    recolher(90); o.virar(para);
  };
}
