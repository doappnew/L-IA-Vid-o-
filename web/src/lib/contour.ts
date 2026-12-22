// Contour d'un masque de cadrage automatique → polygone simple, en fractions de l'image.
export type Pt = [number, number];

/** Valeur du masque entre les points de la grille. */
const val = (m: Float32Array, W: number, x: number, y: number, w: number, h: number) => {
  const cx = Math.min(w - 1, Math.max(0, x)), cy = Math.min(h - 1, Math.max(0, y)), x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), a = cx - x0, b = cy - y0;
  return (m[y0 * W + x0] * (1 - a) + m[y0 * W + x1] * a) * (1 - b) + (m[y1 * W + x0] * (1 - a) + m[y1 * W + x1] * a) * b;
};

/** Simplification de Douglas-Peucker sur un contour fermé. */
export function simplify(p: Pt[], eps: number): Pt[] {
  if (p.length < 4) return p;
  const keep = new Uint8Array(p.length); let far = 0, best = -1; p.forEach((q, i) => { const d = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]); if (d > best) { best = d; far = i; } });
  keep[0] = keep[far] = 1; const stack: [number, number][] = [[0, far], [far, p.length]];
  while (stack.length) {
    const [a, b] = stack.pop()!, A = p[a], B = p[b % p.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1e-9; let k = -1, m = eps;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((B[0] - A[0]) * (A[1] - p[i][1]) - (A[0] - p[i][0]) * (B[1] - A[1])) / L; if (d > m) { m = d; k = i; } }
    if (k > 0) { keep[k] = 1; stack.push([a, k], [k, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

/**
 * Contour extérieur du plus grand morceau du masque `m` (grille W de large, partie utile w×h, > 0 = objet).
 * Les bords de l'objet sont interpolés ; un objet coupé par le cadre va jusqu'au cadre.
 */
export function maskPolygon(m: Float32Array, W: number, w: number, h: number, maxPoints: number): { p: Pt[]; share: number } | null {
  const K = 2, gw = Math.round(w * K), gh = Math.round(h * K), on = new Uint8Array((gw + 2) * (gh + 2)), G = gw + 2;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (val(m, W, (x + 0.5) / K - 0.5, (y + 0.5) / K - 0.5, Math.floor(w), Math.floor(h)) > 0) on[(y + 1) * G + x + 1] = 1;
  const lab = new Int32Array(on.length); let n = 0, big = 0, size = 0; const st: number[] = [];
  for (let i = 0; i < on.length; i++) { if (!on[i] || lab[i]) continue; n++; let c = 0; st.push(i); lab[i] = n; while (st.length) { const k = st.pop()!; c++; for (const j of [k - 1, k + 1, k - G, k + G]) if (on[j] && !lab[j]) { lab[j] = n; st.push(j); } } if (c > size) { size = c; big = n; } }
  if (size < 20) return null;
  // Suivi du bord sur les coins des cases (sens horaire, objet à droite).
  const inside = (x: number, y: number) => lab[(y + 1) * G + x + 1] === big; let sx = 0, sy = 0; outer: for (sy = 0; sy < gh; sy++) for (sx = 0; sx < gw; sx++) if (inside(sx, sy)) break outer;
  const D: Pt[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]; let x = sx, y = sy, d = 0; const path: Pt[] = [];
  const right = (px: number, py: number, k: number) => [inside(px, py), inside(px - 1, py), inside(px - 1, py - 1), inside(px, py - 1)][k], left = (px: number, py: number, k: number) => [inside(px, py - 1), inside(px, py), inside(px - 1, py), inside(px - 1, py - 1)][k];
  for (let i = 0; i < 4 * on.length; i++) { path.push([x, y]); x += D[d][0]; y += D[d][1]; if (x === sx && y === sy) break; if (left(x, y, d)) d = (d + 3) % 4; else if (!right(x, y, d)) d = (d + 1) % 4; }
  // Lissage léger des marches d'escalier (les points posés sur le cadre n'y perdent rien).
  const q: Pt[] = path.map((p, i) => { const e = (v: number, max: number) => v <= 0 || v >= max; if (e(p[0], gw) || e(p[1], gh)) return [p[0] / gw, p[1] / gh]; let a = 0, b = 0; for (let k = -3; k <= 3; k++) { const r = path[(i + k + path.length) % path.length]; a += r[0]; b += r[1]; } return [a / 7 / gw, b / 7 / gh]; });
  let eps = 0.0016, p = simplify(q, eps); while (p.length > maxPoints) p = simplify(q, (eps *= 1.4));
  return p.length < 3 ? null : { p: p.map(([a, b]) => [Math.round(Math.min(1, Math.max(0, a)) * 1e4) / 1e4, Math.round(Math.min(1, Math.max(0, b)) * 1e4) / 1e4]), share: size / (gw * gh) };
}
export const contains = (p: Pt[], x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
