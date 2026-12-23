// Suppression des traces de l'ancien décor : liseré de couleur, voile qui suit les mouvements, petits restes isolés.
// Caméra posée : l'ancien décor est reconstitué à partir des moments où il est visible, puis SOUSTRAIT des contours.
// Caméra mobile : la couleur des contours est reprise à l'intérieur de la personne.
import { smoothstep } from "../../web/src/lib/placement.mjs";

/** Ancien décor vide, reconstitué au fil des images (moyenne des moments où la personne n'y est pas). */
export class OldScene {
  constructor(N) { this.N = N; this.mean = new Float32Array(N * 3); this.n = new Uint8Array(N); this.dev = new Float32Array(N); }
  add(rgb, alpha) {
    const { mean, n, dev } = this;
    for (let i = 0, j = 0; i < this.N; i++, j += 3) {
      if (alpha[i] > 0.01) continue; const c = n[i], d = Math.max(Math.abs(rgb[j] - mean[j]), Math.abs(rgb[j + 1] - mean[j + 1]), Math.abs(rgb[j + 2] - mean[j + 2]));
      if (c > 4 && d > 40) { dev[i] += (40 - dev[i]) / 40; continue; } // passage bref : ignoré, mais compté comme une agitation
      const k = 1 / Math.min(40, c + 1); for (let q = 0; q < 3; q++) mean[j + q] += (rgb[j + q] - mean[j + q]) * k;
      if (c) dev[i] += (d - dev[i]) / Math.min(40, c); if (c < 255) n[i]++;
    }
  }
  /** Vrai si la caméra n'a pas bougé : le décor garde les mêmes couleurs aux mêmes endroits. */
  still() { let ok = 0, all = 0; for (let i = 0; i < this.N; i += 7) if (this.n[i] > 3) { all++; if (this.dev[i] < 9) ok++; } return all > this.N / 7 * 0.15 && ok / all > 0.88; }
}

/** Couleur de l'intérieur de la personne, prolongée vers l'extérieur (grille de 4 px). */
function innerColour(fgr, alpha, W, H) {
  const cell = 4, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), N = W * H, g = new Float32Array(gw * gh * 4);
  for (let y = 0, i = 0; y < H; y++) { const r = ((y / cell) | 0) * gw; for (let x = 0; x < W; x++, i++) if (alpha[i] > 0.97) { const k = (r + ((x / cell) | 0)) * 4; g[k] += fgr[i]; g[k + 1] += fgr[i + N]; g[k + 2] += fgr[i + 2 * N]; g[k + 3]++; } }
  for (let pass = 0; pass < 5; pass++) { const src = g.slice(); // les cases vides prennent la couleur de leurs voisines
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const k = (y * gw + x) * 4; if (src[k + 3]) continue; let a = 0, b = 0, c = 0, n = 0;
      for (let v = Math.max(0, y - 1); v <= Math.min(gh - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(gw - 1, x + 1); u++) { const q = (v * gw + u) * 4, w = src[q + 3]; if (w) { a += src[q] / w; b += src[q + 1] / w; c += src[q + 2] / w; n++; } }
      if (n) { g[k] = a / n; g[k + 1] = b / n; g[k + 2] = c / n; g[k + 3] = 1; } } }
  return { g, gw, gh, cell };
}

/**
 * Nettoie une image. `alpha` et `fgr` (par plans, 0..1) sont modifiés. `scene` : ancien décor (caméra posée) ou null. `lock` : zones gardées, intactes.
 * `force` : 0 = aucun nettoyage, 1 = normal, 2 = fort.
 */
export function cleanEdges(alpha, fgr, rgb, W, H, scene, force = 1, lock = null) {
  if (!force) return; if (scene) dropPatches(alpha, rgb, W, H, scene, lock);
  const N = W * H, { g, gw, gh, cell } = innerColour(fgr, alpha, W, H), lo = force > 1 ? 12 : 7, hi = force > 1 ? 40 : 26, cut = force > 1 ? 0.12 : 0.05;
  const B = scene?.mean, seen = scene?.n, near = scene ? new Float32Array(N) : null;
  if (scene) for (let i = 0, j = 0; i < N; i++, j += 3) near[i] = seen[i] > 2 ? Math.max(Math.abs(rgb[j] - B[j]), Math.abs(rgb[j + 1] - B[j + 1]), Math.abs(rgb[j + 2] - B[j + 2])) : 255;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    let a = alpha[i]; if (a <= 0.004 || a >= 0.995 || (lock && lock[i] > 0.5)) { if (a <= 0.004) alpha[i] = 0; continue; }
    const j = i * 3, known = scene && seen[i] > 2;
    if (known) { // le pixel ressemble à l'ancien décor vide : c'est une trace, pas la personne
      let s = near[i], n = 1; if (x) { s += near[i - 1]; n++; } if (x < W - 1) { s += near[i + 1]; n++; } if (y) { s += near[i - W]; n++; } if (y < H - 1) { s += near[i + W]; n++; }
      a *= 1 - (1 - smoothstep(lo, hi, s / n)) * (1 - smoothstep(force > 1 ? 0.8 : 0.6, 0.97, a));
// Et l'inverse, un morceau du corps effacé à tort : sa vraie proportion se lit entre le décor vide et la couleur voisine du corps.
      const q = (((y / cell) | 0) * gw + ((x / cell) | 0)) * 4, w = g[q + 3];
      if (a > 0.15 && w) { let dot = 0, len = 0; for (let c = 0; c < 3; c++) { const v = (255 * g[q + c]) / w - B[j + c]; dot += (rgb[j + c] - B[j + c]) * v; len += v * v; }
        const real = len > 1600 ? Math.min(1, dot / len) : 0; if (real > a) a += (real - a) * smoothstep(38, 85, s / n) * smoothstep(0.15, 0.55, a); }
    }
    const k = (((y / cell) | 0) * gw + ((x / cell) | 0)) * 4, inner = g[k + 3] > 0;
    for (let c = 0; c < 3; c++) {
      const f = i + c * N, solid = inner ? g[k + c] / g[k + 3] : fgr[f]; let v = fgr[f];
      if (known && a > 0.2) { const exact = Math.min(1, Math.max(0, (rgb[j + c] - (1 - a) * B[j + c]) / 255 / a)), t = smoothstep(0.25, 0.85, a); v = exact * t + solid * (1 - t); } // couleur vraie = image − ancien décor
      else v += (solid - v) * (1 - a) * 0.85;
      fgr[f] = v;
    }
    alpha[i] = a <= cut ? 0 : Math.min(1, (a - cut) / (1 - cut - 0.02));
  }
  dropCrumbs(alpha, W, H, lock);
}

/**
 * Morceaux d'ancien décor restés PLEINS (entre un bras et le corps, sous une anse) : la zone est identique au décor vide,
 * et nettement différente de la personne autour. Si les deux se ressemblent (chemise blanche, mur blanc), on n'y touche pas.
 */
export function dropPatches(alpha, rgb, W, H, scene, lock = null) {
  const cell = 6, gw = Math.floor(W / cell), gh = Math.floor(H / cell), n = gw * gh, hit = new Uint8Array(n), full = new Uint8Array(n), col = new Float32Array(n * 3), old = new Float32Array(n * 3), { mean: B, n: seen } = scene; let body = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const k = y * gw + x; let a = 0, same = 0, known = 0, kept = 0;
    for (let v = 0; v < cell; v++) for (let u = 0; u < cell; u++) { const i = (y * cell + v) * W + x * cell + u, j = i * 3; a += alpha[i]; if (lock && lock[i] > 0.5) kept++; for (let c = 0; c < 3; c++) { col[k * 3 + c] += rgb[j + c] / 36; old[k * 3 + c] += B[j + c] / 36; }
      if (seen[i] > 4) { known++; if (Math.max(Math.abs(rgb[j] - B[j]), Math.abs(rgb[j + 1] - B[j + 1]), Math.abs(rgb[j + 2] - B[j + 2])) < 11) same++; } }
    if (a > 9) { full[k] = 1; body++; if (known > 30 && same > 30 && !kept) hit[k] = 1; }
  }
  const mark = new Int32Array(n), st = []; let id = 0, gone = 0;
  for (let s = 0; s < n; s++) {
    if (!hit[s] || mark[s]) continue; id++; const part = [], ring = new Set(); st.push(s); mark[s] = id;
    while (st.length) { const k = st.pop(), x = k % gw; part.push(k); for (const q of [x ? k - 1 : -1, x < gw - 1 ? k + 1 : -1, k - gw, k + gw]) if (q >= 0 && q < n) { if (hit[q]) { if (!mark[q]) { mark[q] = id; st.push(q); } } else if (full[q]) ring.add(q); } }
    if (part.length < 3 || part.length > body * 0.08) continue;
    const m = [0, 0, 0]; for (const k of part) for (let c = 0; c < 3; c++) m[c] += old[k * 3 + c] / part.length;
    let far = 0; for (const q of ring) if (Math.hypot(col[q * 3] - m[0], col[q * 3 + 1] - m[1], col[q * 3 + 2] - m[2]) > 45) far++;
    if (ring.size && far < ring.size * 0.75) continue;
    gone++; const wide = new Set(part); for (const k of part) { const x = k % gw; for (const q of [x ? k - 1 : -1, x < gw - 1 ? k + 1 : -1, k - gw, k + gw]) if (q >= 0 && q < n) wide.add(q); }
    for (const k of wide) for (let v = 0; v < cell; v++) for (let u = 0; u < cell; u++) { const i = (((k / gw) | 0) * cell + v) * W + (k % gw) * cell + u, j = i * 3; if (seen[i] < 3 || (lock && lock[i] > 0.5)) continue;
      alpha[i] *= smoothstep(9, 30, Math.max(Math.abs(rgb[j] - B[j]), Math.abs(rgb[j + 1] - B[j + 1]), Math.abs(rgb[j + 2] - B[j + 2]))); }
  }
  return gone;
}

/** Petits morceaux isolés, loin de la personne : effacés. */
export function dropCrumbs(alpha, W, H, lock = null) {
  const cell = 8, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), on = new Float32Array(gw * gh); let total = 0;
  for (let y = 0, i = 0; y < H; y++) { const r = ((y / cell) | 0) * gw; for (let x = 0; x < W; x++, i++) { const a = alpha[i]; if (a > on[r + ((x / cell) | 0)]) on[r + ((x / cell) | 0)] = a; total += a; } }
  const lab = new Int32Array(gw * gh), parts = [], st = []; const kill = new Set();
  for (let s = 0; s < on.length; s++) { if (on[s] < 0.02 || lab[s]) continue; const id = parts.length + 1; let n = 0; st.push(s); lab[s] = id;
    while (st.length) { const k = st.pop(), x = k % gw; n++; for (const q of [x ? k - 1 : -1, x < gw - 1 ? k + 1 : -1, k - gw, k + gw]) if (q >= 0 && q < on.length && on[q] >= 0.02 && !lab[q]) { lab[q] = id; st.push(q); } } parts.push(n); }
  const limit = Math.max(2, (total / 64) * 0.004); parts.forEach((n, i) => { if (n < limit) kill.add(i + 1); });
  if (!kill.size) return 0;
  for (let y = 0, i = 0; y < H; y++) { const r = ((y / cell) | 0) * gw; for (let x = 0; x < W; x++, i++) if (alpha[i] && kill.has(lab[r + ((x / cell) | 0)]) && !(lock && lock[i] > 0.5)) alpha[i] = 0; }
  return kill.size;
}
