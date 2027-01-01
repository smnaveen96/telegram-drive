// Moving through tiles or rows with the keyboard, as in Finder: the arrows, or typing the start of a name.
const meio = (e) => { const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, h: q.height }; };

/** The element an arrow leads to. Left and right follow the order; up and down go to the nearest one in the next line. */
export function vizinho(els, atual, tecla) {
  if (!els.length) return null;
  const n = els.indexOf(atual);
  if (n < 0) return tecla === 'ArrowUp' || tecla === 'ArrowLeft' ? els[els.length - 1] : els[0];
  if (tecla === 'ArrowLeft') return els[n - 1] || atual;
  if (tecla === 'ArrowRight') return els[n + 1] || atual;
  const baixo = tecla === 'ArrowDown', a = meio(atual); let linha = null, melhor = null, perto = Infinity;
  for (let i = n + (baixo ? 1 : -1); i >= 0 && i < els.length; i += baixo ? 1 : -1) {
    const m = meio(els[i]);
    if (Math.abs(m.y - a.y) < a.h * 0.4) continue;             // still the same line
    if (linha === null) linha = m.y;
    if (Math.abs(m.y - linha) > m.h * 0.4) break;              // one line further
    if (Math.abs(m.x - a.x) < perto) { perto = Math.abs(m.x - a.x); melhor = els[i]; }
  }
  return melhor || atual;
}

/** Collects what is typed quickly one after the other. Returns the name it leads to, or null. */
export function digitador() {
  let texto = '', quando = 0;
  return (e, nomes) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1 || (e.key === ' ' && Date.now() - quando > 900)) return null;
    texto = Date.now() - quando > 900 ? e.key : texto + e.key; quando = Date.now();
    const t = texto.toLocaleLowerCase(), k = nomes.findIndex((n) => n.toLocaleLowerCase().startsWith(t));
    return k < 0 ? null : k;
  };
}
