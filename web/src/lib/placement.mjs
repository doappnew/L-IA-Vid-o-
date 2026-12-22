// Géométrie et lumière du placement de la personne sur le décor. Module partagé par l'aperçu (navigateur)
// et le moteur de rendu (scripts/matting/job.mjs) : ce que l'utilisateur voit est ce qui est calculé.
// Placement : { x, y } = centre de l'image d'origine dans la sortie (0..1) ; w = largeur de l'image d'origine / largeur de la sortie ;
//             rot = degrés (sens horaire) ; flip = miroir. Zones : polygones [[x, y], …] en fractions de l'image (0..1).

/** @typedef {{ x: number, y: number, w: number, rot: number, flip: boolean }} Placement */
/** @typedef {{ x: number, y: number, zoom: number }} DecorView */
/** @typedef {{ l: number, t: number, r: number, b: number }} Box */
/** @typedef {{ label: string, pose: "sitting"|"standing"|"lying"|"bust", x: number, y: number, h: number, front?: number[][][], note?: string }} Spot */

/** @param {number} a @param {number} b @param {number} v */
export const smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Cadrage automatique : place la source w×h dans la sortie W×H sans jamais couper le corps visible.
 * @param {number} w @param {number} h @param {number} W @param {number} H @param {Box | null} [box]
 */
export function placeSubject(w, h, W, H, box) {
  const cover = Math.max(W / w, H / h), contain = Math.min(W / w, H / h);
  const b = box ?? { l: 0, t: 0, r: w, b: h }, tol = 0.015;
  const at = { left: b.l <= w * tol, right: b.r >= w * (1 - tol), top: b.t <= h * tol, bottom: b.b >= h * (1 - tol) };
  if (cover / contain < 1.01) return { scale: cover, width: W, height: H, x: 0, y: 0, feather: { left: false, right: false, top: false } };
  const mx = (at.left || at.right ? 0 : 0.03) * W, my = (at.top || at.bottom ? 0 : 0.02) * H; // petite marge si le sujet est entier
  const s = Math.max(contain, Math.min(cover, (W - 2 * mx) / (b.r - b.l), (H - my) / (b.b - b.t)));
  const width = Math.max(2, Math.round((w * s) / 2) * 2), height = Math.max(2, Math.round((h * s) / 2) * 2);
  /** @param {number} v @param {number} full @param {number} lo @param {number} hi */
  const keep = (v, full, lo, hi) => Math.round(Math.min(Math.max(v, -lo), Math.max(-lo, full - hi))); // le sujet entier reste visible
  const kx = width / w, ky = height / h, lo = b.l * kx, hi = b.r * kx;
  const want = at.right && !at.left ? W - width : at.left && !at.right ? 0 : at.left && at.right ? (W - width) / 2 : ((b.l + b.r) / 2 / w) * W - (lo + hi) / 2;
  const x = keep(want, W, lo, hi);
  // Corps coupé par le bas de l'image : posé sur le bas de la sortie. Pieds visibles : même hauteur relative qu'à la prise.
  const y = keep(at.bottom ? H - height : (b.b / h) * H - b.b * ky, H, b.t * ky, b.b * ky);
  return { scale: s, width, height, x, y, feather: { left: at.left && x > 0, right: at.right && x + width < W, top: at.top && y > 0 } };
}

/** Placement équivalent au cadrage automatique. @param {number} w @param {number} h @param {number} W @param {number} H @param {Box | null} box @returns {Placement} */
export function autoPlacement(w, h, W, H, box) {
  const L = placeSubject(w, h, W, H, box);
  return { x: (L.x + L.width / 2) / W, y: (L.y + L.height / 2) / H, w: L.width / W, rot: 0, flip: false };
}

/** Rectangle de la source dans la sortie, en pixels (avant rotation autour du centre). @param {Placement} p @param {number} w @param {number} h @param {number} W @param {number} H */
export function placementRect(p, w, h, W, H) {
  const width = p.w * W, height = (width * h) / w;
  return { width, height, cx: p.x * W, cy: p.y * H, angle: (p.rot * Math.PI) / 180 };
}

/** Bords de la prise qui tombent à l'intérieur de la sortie : ils sont adoucis au lieu de faire une coupe nette.
 * @param {Placement} p @param {number} w @param {number} h @param {number} W @param {number} H */
export function innerEdges(p, w, h, W, H) {
  const r = placementRect(p, w, h, W, H);
  if (Math.abs(p.rot) > 0.5) return { left: true, right: true, top: true, bottom: true };
  const e = { left: r.cx - r.width / 2 > 2, right: r.cx + r.width / 2 < W - 2, top: r.cy - r.height / 2 > 2, bottom: r.cy + r.height / 2 < H - 2 };
  return p.flip ? { ...e, left: e.right, right: e.left } : e;
}
export const EDGE = 0.02; // part de la largeur (ou hauteur) adoucie

/** Partie visible du décor (en pixels du décor) pour une sortie W×H. x, y : 0 = gauche/haut, 1 = droite/bas ; zoom ≥ 1.
 * @param {number} bw @param {number} bh @param {number} W @param {number} H @param {DecorView} [v] */
export function decorCrop(bw, bh, W, H, v = { x: 0.5, y: 0.5, zoom: 1 }) {
  const s = Math.max(W / bw, H / bh) * v.zoom, sw = W / s, sh = H / s;
  return { x: (bw - sw) * v.x, y: (bh - sh) * v.y, w: sw, h: sh, scale: s };
}
/** Polygone du décor → fractions de la sortie. @param {number[][]} poly @param {number} bw @param {number} bh @param {ReturnType<typeof decorCrop>} c */
export const decorToOutput = (poly, bw, bh, c) => poly.map(([x, y]) => [(x * bw - c.x) / c.w, (y * bh - c.y) / c.h]);

/**
 * Installe la personne à une place du décor : `spot.x`, `spot.y` = point d'appui (pieds, bas du corps) et `spot.h` = hauteur
 * de la personne, en fractions du décor. `box` = zone occupée par la personne dans sa vidéo (0..1).
 * @param {Spot} spot @param {Box} box @param {number} w @param {number} h @param {number} W @param {number} H @param {number} bw @param {number} bh
 * @returns {{ placement: Placement, decor: DecorView }}
 */
export function placeAtSpot(spot, box, w, h, W, H, bw, bh) {
  const c0 = decorCrop(bw, bh, W, H); // on centre le décor sur la place choisie quand le format le coupe
  const free = bw - c0.w, vx = free > 1 ? clamp((spot.x * bw - c0.w / 2) / free, 0, 1) : 0.5;
  const decor = { x: vx, y: 0.5, zoom: 1 }, c = decorCrop(bw, bh, W, H, decor);
  const px = ((spot.x * bw - c.x) / c.w) * W, py = ((spot.y * bh - c.y) / c.h) * H, ph = ((spot.h * bh) / c.h) * H;
  const lying = spot.pose === "lying", bodyW = (box.r - box.l) * w, bodyH = (box.b - box.t) * h;
  const scale = ph / (lying ? bodyW : bodyH), rot = lying ? -90 : 0; // couché : `h` est l'épaisseur du corps vue de côté
  const width = w * scale, height = h * scale, dx = ((box.l + box.r) / 2 - 0.5) * width, dy = (lying ? (box.t + box.b) / 2 - 0.5 : box.b - 0.5) * height;
  const a = (rot * Math.PI) / 180, ox = dx * Math.cos(a) - dy * Math.sin(a), oy = dx * Math.sin(a) + dy * Math.cos(a);
  const base = lying ? py - ph / 2 : py;
  return { placement: { x: clamp((px - ox) / W, -0.5, 1.5), y: clamp((base - oy) / H, -0.5, 1.5), w: clamp(width / W, 0.05, 6), rot, flip: false }, decor };
}

/** Accord de lumière : léger gain par couche pour rapprocher la personne de l'ambiance du décor, sans dénaturer la peau.
 * @param {number[]} decor moyenne RVB 0..255 @param {number[]} subject moyenne RVB 0..255 */
export function lightGain(decor, subject) {
  /** @param {number[]} c */
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 6;
  const ld = lum(decor), ls = lum(subject), ex = clamp((ld / ls) ** 0.22, 0.8, 1.08);
  return [0, 1, 2].map((i) => ex * clamp(((decor[i] + 6) / ld / ((subject[i] + 6) / ls)) ** 0.16, 0.9, 1.1));
}
export const SHADOW = { ambient: 0.3, contact: 0.42, blur: 0.022, dx: 0.006, dy: 0.01 };
