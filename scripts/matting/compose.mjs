// Calculs purs du remplacement d'arrière-plan (aucun fichier, aucun modèle) : testés dans scripts/test-compose.mjs.
// Convention : images entrelacées RVB ; « prémultiplié » = RVB déjà multiplié par alpha (forme exacte pour redimensionner).

import { smoothstep } from "../../web/src/lib/placement.mjs";
export { placeSubject, smoothstep } from "../../web/src/lib/placement.mjs";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** C = alpha × F + (1 − alpha) × B sur un pixel, valeurs 0..1. */
export function compositePixel(F, alpha, B) {
  if (F.length !== 3 || B.length !== 3) throw new Error("Le sujet et le décor doivent avoir 3 canaux RVB.");
  if (!Number.isFinite(alpha)) throw new Error("La transparence doit être un nombre fini.");
  const a = clamp01(alpha);
  return [0, 1, 2].map((c) => a * F[c] + (1 - a) * B[c]);
}

/** Contrôle une sortie du modèle : type, dimensions, valeurs finies, plage. Ne corrige rien en silence. */
export function checkTensor(name, t, dims, { lo = -0.01, hi = 1.01 } = {}) {
  if (!t) throw new Error(`Sortie « ${name} » absente du modèle.`);
  if (t.type !== "float32") throw new Error(`Sortie « ${name} » : type ${t.type}, float32 attendu.`);
  if (dims && (t.dims.length !== dims.length || dims.some((d, i) => d !== t.dims[i]))) throw new Error(`Sortie « ${name} » : dimensions ${t.dims.join("×")}, ${dims.join("×")} attendues.`);
  const d = t.data;
  for (let i = 0; i < d.length; i++) if (!(d[i] >= lo && d[i] <= hi)) throw new Error(`Sortie « ${name} » : valeur ${d[i]} invalide (position ${i}).`);
}

/** RVB 8 bits entrelacé → float32 0..1 par plans (NCHW), l'entrée exacte de RVM. */
export function toPlanar(rgb, N) {
  if (rgb.length !== N * 3) throw new Error(`Image de ${rgb.length} octets, ${N * 3} attendus.`);
  const x = new Float32Array(N * 3), k = 1 / 255;
  for (let i = 0, j = 0; i < N; i++, j += 3) { x[i] = rgb[j] * k; x[i + N] = rgb[j + 1] * k; x[i + 2 * N] = rgb[j + 2] * k; }
  return x;
}

/** Sujet prémultiplié RVBA 8 bits à partir du `fgr` du modèle (par plans) et de l'alpha flottant. */
export function premultiply(fgr, alpha, N, out = Buffer.allocUnsafe(N * 4)) {
  if (fgr.length !== N * 3 || alpha.length !== N) throw new Error("Sujet et transparence de tailles différentes.");
  for (let i = 0, j = 0; i < N; i++, j += 4) {
    const a = clamp01(alpha[i]) * 255;
    out[j] = clamp01(fgr[i]) * a + 0.5; out[j + 1] = clamp01(fgr[i + N]) * a + 0.5; out[j + 2] = clamp01(fgr[i + 2 * N]) * a + 0.5; out[j + 3] = a + 0.5;
  }
  return out;
}

/** Pose le sujet prémultiplié (w×h, RVBA) sur une copie du décor (W×H, RVB) au point (ox, oy). Ce qui dépasse est ignoré. */
export function compositeOver(subject, w, h, background, W, H, ox, oy, out = Buffer.allocUnsafe(W * H * 3)) {
  if (subject.length !== w * h * 4) throw new Error(`Sujet de ${subject.length} octets, ${w * h * 4} attendus (${w}×${h}).`);
  if (background.length !== W * H * 3) throw new Error(`Décor de ${background.length} octets, ${W * H * 3} attendus (${W}×${H}).`);
  if (out !== background) background.copy(out);
  const x0 = Math.max(0, -ox), x1 = Math.min(w, W - ox);
  for (let y = Math.max(0, -oy); y < Math.min(h, H - oy); y++) {
    let s = (y * w + x0) * 4, d = ((y + oy) * W + x0 + ox) * 3;
    for (let x = x0; x < x1; x++, s += 4, d += 3) {
      const a = subject[s + 3];
      if (a === 0) continue;
      const q = 255 - a;
      for (let c = 0; c < 3; c++) { const v = subject[s + c] + (q * background[d + c] + 127) / 255; out[d + c] = v > 255 ? 255 : v; }
    }
  }
  return out;
}

/**
 * Taille de la petite image où RVM repère la personne (`downsample_ratio` = petit côté long / côté long).
 * Repères officiels : 0,25 en 1920×1080 cadrage buste (480 px), 0,4 en pied (768 px).
 * `coverage` = part de l'image occupée par la personne (0..1), mesurée sur la première image.
 */
export const PRESETS = { performance: 384, balanced: 512, quality: 768 };
export function chooseRatio(W, H, preset = "auto", coverage = null) {
  if (preset !== "auto" && !(preset in PRESETS)) throw new Error(`Réglage de détourage inconnu : ${preset}`);
  const side = preset === "auto" ? (coverage !== null && coverage < 0.12 ? PRESETS.quality : PRESETS.balanced) : PRESETS[preset];
  return Math.min(1, side / Math.max(W, H));
}

/** Moyenne flottante sur une grille de cellules `cell`×`cell`. */
function cells(W, H, cell, value) {
  const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), g = new Float32Array(gw * gh), n = new Float32Array(gw * gh);
  for (let y = 0, i = 0; y < H; y++) { const r = ((y / cell) | 0) * gw; for (let x = 0; x < W; x++, i++) { const k = r + ((x / cell) | 0); g[k] += value(i); n[k]++; } }
  for (let k = 0; k < g.length; k++) g[k] /= n[k];
  return { g, gw, gh };
}
function blur(g, gw, gh, r) {
  const pass = (src, w, h, sx, sy) => { const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = 0; x < Math.min(r, w); x++) { s += src[y * sy + x * sx]; n++; }
      for (let x = 0; x < w; x++) { if (x + r < w) { s += src[y * sy + (x + r) * sx]; n++; } if (x - r - 1 >= 0) { s -= src[y * sy + (x - r - 1) * sx]; n--; } out[y * sy + x * sx] = s / n; } }
    return out; };
  return pass(pass(g, gw, gh, 1, gw), gh, gw, gw, 1);
}
const sample = (g, gw, gh, u, v) => {
  const x = Math.min(gw - 1, Math.max(0, u)), y = Math.min(gh - 1, Math.max(0, v)), x0 = x | 0, y0 = y | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), a = x - x0, b = y - y0;
  return (g[y0 * gw + x0] * (1 - a) + g[y0 * gw + x1] * a) * (1 - b) + (g[y1 * gw + x0] * (1 - a) + g[y1 * gw + x1] * a) * b;
};

/**
 * Stabilisation légère : là où l'image ne bouge pas, la transparence ne doit pas clignoter. Le mouvement est mesuré par zones
 * de 16 px élargies à leurs voisines (un test pixel par pixel laissait des grains derrière les bras) : dès qu'une zone bouge,
 * plus aucune mémoire n'y est gardée, donc pas de traînée.
 */
export function stabilize(alpha, prevAlpha, rgb, prevRgb, W, H, strength = 0.6) {
  const cell = 16, { g, gw, gh } = cells(W, H, cell, (i) => { const j = i * 3; return Math.abs(rgb[j] - prevRgb[j]) + Math.abs(rgb[j + 1] - prevRgb[j + 1]) + Math.abs(rgb[j + 2] - prevRgb[j + 2]); });
  const still = new Float32Array(g.length);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let m = 0; for (let v = Math.max(0, y - 1); v <= Math.min(gh - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(gw - 1, x + 1); u++) m = Math.max(m, g[v * gw + u]);
    still[y * gw + x] = strength * (1 - smoothstep(5, 10, m)); // somme des écarts R+V+B, sur 765
  }
  for (let y = 0, i = 0; y < H; y++) { const r = ((y / cell) | 0) * gw; for (let x = 0; x < W; x++, i++) { const w = still[r + ((x / cell) | 0)]; if (w) alpha[i] += (prevAlpha[i] - alpha[i]) * w; } }
}

/**
 * Zones « fantômes » : une LARGE surface à moitié transparente (manche, meuble) mélange le sujet et le décor. On y tranche
 * progressivement. Les bords fins (cheveux, flou de mouvement) sont étroits : ils gardent leur transparence d'origine.
 */
export function resolveGhosts(alpha, W, H, fgr, src) {
  const cell = 8, r = Math.max(1, Math.round((Math.max(W, H) * 0.02) / cell));
  const { g, gw, gh } = cells(W, H, cell, (i) => (alpha[i] > 0.05 && alpha[i] < 0.95 ? 1 : 0));
  const s = blur(g, gw, gh, r);
  let any = false; for (let k = 0; k < s.length; k++) if (s[k] > 0.5) { any = true; break; }
  if (!any) return 0;
  let changed = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const a = alpha[i]; if (a <= 0.02 || a >= 0.98) continue;
    const m = smoothstep(0.5, 0.8, sample(s, gw, gh, x / cell - 0.5, y / cell - 0.5));
    if (m <= 0) continue; const v = (alpha[i] = a + (smoothstep(0.35, 0.65, a) - a) * m); changed++;
    if (fgr && v > a) { const k = m * v, N = W * H; for (let c = 0; c < 3; c++) fgr[i + c * N] += (src[i + c * N] - fgr[i + c * N]) * k; } // zone rendue pleine : sa vraie couleur est celle de l'image
  }
  return changed;
}

/**
 * Module « objets tenus », distinct de RVM. `map` = carte S×S (0..1) d'un second modèle, `person` = alpha RVM réduit à S×S.
 * On ne garde que les morceaux (1) absents de RVM, (2) reconnus avec assurance, (3) qui touchent la personne, (4) plus petits qu'elle.
 * Renvoie une carte S×S à fusionner par maximum, ou null.
 */
export function heldObjects(map, person, S, { maxShare = 0.35, info = null, track = null } = {}) {
  const n = S * S, cand = new Uint8Array(n); let area = 0;
  for (let i = 0; i < n; i++) { if (person[i] > 0.5) area++; if (map[i] > 0.5 && person[i] < 0.5) cand[i] = 1; }
  if (!area) return null;
  const out = new Float32Array(n), seen = new Uint8Array(n), stack = new Int32Array(n), now = []; let kept = 0;
  for (let s = 0; s < n; s++) {
    if (!cand[s] || seen[s]) continue;
    let top = 0, contact = 0, sum = 0, doubt = 0; const comp = []; stack[top++] = s; seen[s] = 1;
    while (top) {
      const i = stack[--top], x = i % S; comp.push(i); sum += map[i]; doubt += person[i];
      let touch = false;
      for (const k of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, i - S, i + S]) {
        if (k < 0 || k >= n) continue;
        if (person[k] >= 0.5) touch = true;
        if (cand[k] && !seen[k]) { seen[k] = 1; stack[top++] = k; }
      }
      if (touch) contact++;
    }
    info?.push({ cells: comp.length, share: comp.length / area, contact, mean: sum / comp.length, doubt: doubt / comp.length, x: comp[0] % S, y: (comp[0] / S) | 0 });
    const share = comp.length / area, mean = sum / comp.length;
    // Seuils mesurés sur les clips d'essai : micro 0,83–0,93, ballon 0,98, bouilloire 0,76–0,88 (grande) ; voitures du fond 0,6–0,82.
    // RVM doit hésiter (alpha moyen ≥ 0,15) : micro 0,19–0,33 ; voitures derrière la personne 0,05–0,12, donc écartées.
    // Une bande collée au contour (presque tout touche la personne) n'est pas un objet : elle ramènerait l'ancien fond.
    if (comp.length < 12 || contact < 3 || comp.length < contact * 1.8 || share > maxShare || mean < (share > 0.02 ? 0.75 : 0.83) || doubt < comp.length * 0.15) continue;
    if (track) { // suivi : un objet n'apparaît qu'après 4 images de suite au même endroit ou presque
      let cx = 0, cy = 0; for (const i of comp) { cx += i % S; cy += (i / S) | 0; } cx /= comp.length; cy /= comp.length;
      const before = (track.list ?? []).find((o) => Math.hypot(o.cx - cx, o.cy - cy) < S * 0.06), streak = (before?.streak ?? 0) + 1;
      now.push({ cx, cy, streak }); if (streak < 4) continue;
    }
    kept++; for (const i of comp) out[i] = map[i];
  }
  if (track) track.list = now;
  if (!kept) return null;
  // Contour : on reprend la carte du modèle sur deux pixels autour, y compris côté personne (sinon une fente reste entre les deux).
  let cur = out;
  for (let ring = 0; ring < 2; ring++) {
    const next = cur.slice();
    for (let i = 0; i < n; i++) if (!cur[i] && map[i] > 0.05) { const x = i % S; if ((x > 0 && cur[i - 1]) || (x < S - 1 && cur[i + 1]) || cur[i - S] || cur[i + S]) next[i] = map[i]; }
    cur = next;
  }
  return cur;
}

/** Fusionne la carte d'objets S×S dans l'alpha : là où l'objet l'emporte, la couleur vient de l'image d'origine. */
export function mergeObjects(alpha, fgr, src, objects, S, W, H) {
  const N = W * H; let added = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    if (alpha[i] >= 0.98) continue;
    const o = smoothstep(0.3, 0.7, sample(objects, S, S, ((x + 0.5) * S) / W - 0.5, ((y + 0.5) * S) / H - 0.5));
    if (o <= alpha[i]) continue;
    const k = (o - alpha[i]) / o; // part de l'image d'origine dans la couleur
    for (let c = 0; c < 3; c++) fgr[i + c * N] += (src[i + c * N] - fgr[i + c * N]) * k;
    alpha[i] = o; added++;
  }
  return added;
}

/** Réduit une carte W×H à S×S par moyenne. */
export function shrink(alpha, W, H, S) {
  const g = new Float32Array(S * S), n = new Float32Array(S * S);
  for (let y = 0, i = 0; y < H; y++) { const r = ((y * S / H) | 0) * S; for (let x = 0; x < W; x++, i++) { const k = r + ((x * S / W) | 0); g[k] += alpha[i]; n[k]++; } }
  for (let k = 0; k < g.length; k++) if (n[k]) g[k] /= n[k];
  return g;
}

/** Zone occupée par le sujet : lignes et colonnes contenant assez de pixels opaques (le bruit isolé est ignoré). */
export function subjectBox(alpha, W, H) {
  const col = new Uint32Array(W), row = new Uint32Array(H);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (alpha[i] > 0.5) { col[x]++; row[y]++; }
  const mc = Math.max(3, H * 0.008), mr = Math.max(3, W * 0.008);
  let l = 0, r = W - 1, t = 0, b = H - 1;
  while (l < W && col[l] < mc) l++; while (r > l && col[r] < mc) r--;
  while (t < H && row[t] < mr) t++; while (b > t && row[b] < mr) b--;
  return l >= W || t >= H ? null : { l, t, r: r + 1, b: b + 1 };
}
export const unionBox = (a, b) => (!a ? b : !b ? a : { l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) });

/** Adoucit un bras ou une tête coupés par le bord de la prise quand ce bord tombe au milieu de la sortie. */
export function featherSides(subject, w, h, { left, right, top }) {
  const n = Math.round(w * 0.03), m = Math.round(h * 0.06), fade = (o, f) => { for (let c = 0; c < 4; c++) subject[o + c] = subject[o + c] * f + 0.5; };
  if (left || right) for (let y = 0; y < h; y++) for (let k = 0; k < n; k++) { const f = smoothstep(0, 1, (k + 0.5) / n); if (left) fade((y * w + k) * 4, f); if (right) fade((y * w + w - 1 - k) * 4, f); }
  if (top) for (let y = 0; y < m; y++) { const f = smoothstep(0, 1, (y + 0.5) / m); for (let x = 0; x < w; x++) fade((y * w + x) * 4, f); }
}

/** Luminosité moyenne (0..255) sur une grille S×S. */
export function shrinkGray(rgb, W, H, S) {
  const v = new Float32Array(W * H); for (let i = 0, j = 0; i < v.length; i++, j += 3) v[i] = (rgb[j] + rgb[j + 1] + rgb[j + 2]) / 3;
  return shrink(v, W, H, S);
}

/** Masque W×H (0..1) d'une liste de polygones en fractions d'image, avec un bord progressif de `soft` pixels. */
export function polygonMask(polys, W, H, soft = 3) {
  const m = new Float32Array(W * H);
  for (const poly of polys) {
    const P = poly.map(([x, y]) => [x * W, y * H]);
    let y0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])))), y1 = Math.min(H - 1, Math.ceil(Math.max(...P.map((p) => p[1]))));
    for (let y = y0; y <= y1; y++) { // remplissage ligne par ligne (règle pair-impair)
      const xs = []; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx, by] = P[i], yc = y + 0.5; if (ay > yc !== by > yc) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax)); }
      xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.round(xs[k])); x < Math.min(W, Math.round(xs[k + 1])); x++) m[y * W + x] = 1;
    }
  }
  if (soft < 1) return m;
  // Bord adouci sans toucher aux bords de l'image : une table coupée par le cadre reste pleine jusqu'au cadre.
  return blur(m, W, H, Math.round(soft));
}

/** Applique les contraintes de l'utilisateur : ce qui est « enlevé » disparaît, ce qui est « gardé » reste avec ses couleurs d'origine. */
export function applyZones(alpha, fgr, src, keep, erase, N) {
  if (erase) for (let i = 0; i < N; i++) if (erase[i]) alpha[i] *= 1 - erase[i];
  if (keep) for (let i = 0; i < N; i++) { const k = keep[i]; if (!k) continue; for (let c = 0; c < 3; c++) fgr[i + c * N] += (src[i + c * N] - fgr[i + c * N]) * k; if (k > alpha[i]) alpha[i] = k; } // couleurs d'origine dans toute la zone : là où RVM voyait du décor, son `fgr` n'a pas de sens
}

/** Fond progressif des bords de la prise qui tombent dans la sortie. */
export function fadeEdges(alpha, W, H, e, part) {
  const nx = Math.max(1, Math.round(W * part)), ny = Math.max(1, Math.round(H * part));
  for (let y = 0; y < H; y++) { const fy = Math.min(e.top ? smoothstep(0, 1, (y + 0.5) / ny) : 1, e.bottom ? smoothstep(0, 1, (H - y - 0.5) / ny) : 1);
    for (let x = 0; x < W; x++) { const f = fy * (e.left && x < nx ? smoothstep(0, 1, (x + 0.5) / nx) : 1) * (e.right && x >= W - nx ? smoothstep(0, 1, (W - x - 0.5) / nx) : 1); if (f < 1) alpha[y * W + x] *= f; } }
}

/** Ombre de la personne sur le décor : ombre douce derrière elle et ombre de contact sous les pieds. Écrit dans `out` (RVB, copie du décor). */
export function castShadow(out, W, H, subject, w, h, ox, oy, S, feet, memory) {
  const cell = 8, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), g = new Float32Array(gw * gh);
  for (let y = 4; y < H; y += cell) { const v = y - oy; if (v < 0 || v >= h) continue; for (let x = 4; x < W; x += cell) { const u = x - ox; if (u >= 0 && u < w) g[((y / cell) | 0) * gw + ((x / cell) | 0)] = subject[(v * w + u) * 4 + 3] / 255; } }
  const r = Math.max(1, Math.round((H * S.blur) / cell)), s = blur(blur(g, gw, gh, r), gw, gh, r);
  let contact = null;
  if (feet) { // ligne la plus basse du corps et sa largeur, lissées dans le temps
    let low = -1; for (let y = gh - 1; y >= 0 && low < 0; y--) { let n = 0; for (let x = 0; x < gw; x++) if (g[y * gw + x] > 0.5) n++; if (n >= 2) low = y; }
    if (low >= 0) { let l = gw, q = 0; for (let y = Math.max(0, low - Math.round(gh * 0.04)); y <= low; y++) for (let x = 0; x < gw; x++) if (g[y * gw + x] > 0.5) { l = Math.min(l, x); q = Math.max(q, x); }
      const now = { x: ((l + q + 1) / 2) * cell, y: (low + 0.7) * cell, r: Math.max(12, ((q - l + 1) / 2) * cell * 1.25) }, p = memory.contact;
      contact = memory.contact = p ? { x: p.x + (now.x - p.x) * 0.35, y: p.y + (now.y - p.y) * 0.35, r: p.r + (now.r - p.r) * 0.35 } : now; }
  }
  const dx = W * S.dx, dy = H * S.dy;
  for (let y = 0, i = 0; y < H; y++) { const ey = contact ? (y - contact.y) / (contact.r * 0.2) : 9;
    for (let x = 0; x < W; x++, i += 3) {
      let k = 1 - S.ambient * sample(s, gw, gh, (x - dx) / cell - 0.5, (y - dy) / cell - 0.5);
      if (ey > -3 && ey < 3) { const ex = (x - contact.x) / contact.r, d = ex * ex + ey * ey; if (d < 6) k *= 1 - S.contact * Math.exp(-d * 1.3); }
      if (k < 0.998) { out[i] *= k; out[i + 1] *= k; out[i + 2] *= k; }
    } }
}

/** Remet le premier plan du décor devant la personne. */
export function restoreFront(out, decor, front) { for (let i = 0, j = 0; i < front.length; i++, j += 3) { const f = front[i]; if (f) for (let c = 0; c < 3; c++) out[j + c] += (decor[j + c] - out[j + c]) * f; } }
