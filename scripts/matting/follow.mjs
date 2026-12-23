// Suivi des objets cadrés par l'utilisateur (« Garder », « Enlever ») pendant toute la vidéo.
// L'objet est retrouvé image après image, vers l'avant puis vers l'arrière, à partir de l'instant où il a été touché.
// Même modèle que l'écran de placement : web/public/cadrage (MobileSAM, licence Apache 2.0).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { polygonMask } from "./compose.mjs";

const require = createRequire(import.meta.url);
const S = 768, Q = 192, DIR = path.resolve(import.meta.dirname, "../../web/public/cadrage");
const iou = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { const p = a[k] > 0, q = b[k] > 0; if (p && q) i++; if (p || q) u++; } return u ? i / u : 0; };
const area = (m) => { let n = 0; for (const v of m) if (v > 0) n++; return n; };

/** Boîte et point le plus au cœur du masque : ils servent de repères pour l'image suivante. */
export function anchors(m, w, h) {
  const d = new Uint16Array(Q * Q); let l = Q, t = Q, r = 0, b = 0, best = 0, at = [w / 2, h / 2];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * Q + x; if (m[i] > 0) { d[i] = 1 + Math.min(x ? d[i - 1] : 0, y ? d[i - Q] : 0); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * Q + x; if (!d[i]) continue; d[i] = Math.min(d[i], 1 + Math.min(x < w - 1 ? d[i + 1] : 0, y < h - 1 ? d[i + Q] : 0)); if (d[i] > best) { best = d[i]; at = [x, y]; } }
  return r >= l && b >= t ? { box: [l, t, r + 1, b + 1], at } : null;
}

/** Image réduite à la grille des masques (moyenne 4×4), pour comparer couleurs et mouvement. */
export function tiny(rgb, w, h) {
  const t = new Uint8Array(Q * Q * 3); for (let y = 0; y < h >> 2; y++) for (let x = 0; x < w >> 2; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) s += rgb[((y * 4 + v) * w + x * 4 + u) * 3 + c]; t[(y * Q + x) * 3 + c] = s >> 4; }
  return t;
}
const cellsOf = (m) => { const l = []; for (let i = 0; i < m.length; i++) if (m[i] > 0) l.push(i); return l; };
const colour = (m, t) => { const l = cellsOf(m), c = [0, 0, 0]; for (const i of l) for (let k = 0; k < 3; k++) c[k] += t[i * 3 + k]; return c.map((v) => v / Math.max(1, l.length)); };
/** Déplacement de l'objet entre deux images (en cases), cherché autour du déplacement précédent. */
export function shiftOf(m, from, to, w, h, guess = [0, 0], R = 14) {
  const all = cellsOf(m), step = Math.max(1, Math.floor(all.length / 400)), l = all.filter((_, i) => i % step === 0); let best = Infinity, at = [0, 0];
  const cost = (dx, dy) => { let s = 0, n = 0; for (const i of l) { const x = (i % Q) + dx, y = ((i / Q) | 0) + dy; if (x < 0 || y < 0 || x >= w || y >= h) continue; const j = (y * Q + x) * 3; s += Math.abs(from[i * 3] - to[j]) + Math.abs(from[i * 3 + 1] - to[j + 1]) + Math.abs(from[i * 3 + 2] - to[j + 2]); n++; } return n < l.length * 0.5 ? Infinity : s / n; };
  const [gx, gy] = guess.map(Math.round); for (const [cx, cy] of gx || gy ? [[0, 0], [gx, gy]] : [[0, 0]]) for (let dy = cy - R; dy <= cy + R; dy++) for (let dx = cx - R; dx <= cx + R; dx++) { const c = cost(dx, dy) + 0.15 * Math.hypot(dx - gx, dy - gy); if (c < best) { best = c; at = [dx, dy]; } }
  return at;
}
export const moved = (m, [dx, dy]) => { if (!dx && !dy) return m; const o = new Float32Array(m.length).fill(-8); for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) { const u = x - dx, v = y - dy; if (u >= 0 && v >= 0 && u < Q && v < Q) o[y * Q + x] = m[v * Q + u]; } return o; };

/** Choisit, parmi les cadrages proposés, celui qui prolonge l'objet ; null s'il est perdu (caché, sorti) ou s'il change trop. */
export function pickNext(masks, scores, prev, seedArea, look = null, seen = null) {
  let best = null, top = 0;
  masks.forEach((m, k) => { const v = iou(m, prev), g = area(m) / Math.max(1, seedArea), hue = look ? Math.hypot(...colour(m, look).map((c, i) => c - seen[i])) : 0, q = v * Math.min(1, Math.max(0, scores[k])) * Math.exp(-((hue / 45) ** 2)); // la couleur doit rester celle de l'objet
    if (v > 0.45 && g > 0.3 && g < 2.5 && q > top) { top = q; best = m; } });
  return top > 0.35 ? best : null;
}

export class Follower {
  constructor(enc, dec, ort) { this.enc = enc; this.dec = dec; this.ort = ort; }
  static async load() { const ort = require("onnxruntime-node"), o = { graphOptimizationLevel: "all" }; return new Follower(await ort.InferenceSession.create(path.join(DIR, "image.onnx"), o), await ort.InferenceSession.create(path.join(DIR, "toucher.onnx"), o), ort); }
  async embed(rgb, w, h) { const x = new Float32Array(3 * S * S); for (let y = 0; y < h; y++) for (let u = 0; u < w; u++) { const i = (y * w + u) * 3, o = y * S + u; x[o] = rgb[i]; x[o + S * S] = rgb[i + 1]; x[o + 2 * S * S] = rgb[i + 2]; } return (await this.enc.run({ image: new this.ort.Tensor("float32", x, [1, 3, S, S]) })).emb; }
  async ask(emb, prev, w, h) {
    const a = anchors(prev, w, h); if (!a) return { masks: [], scores: [] }; const T = this.ort.Tensor, [l, t, r, b] = a.box, hint = prev.map((v) => Math.max(-8, Math.min(8, v)));
    const o = await this.dec.run({ emb, points: new T("float32", Float32Array.of((a.at[0] + 0.5) * 4, (a.at[1] + 0.5) * 4, l * 4 - 2, t * 4 - 2, r * 4 + 2, b * 4 + 2), [1, 3, 2]), labels: new T("float32", Float32Array.of(1, 2, 3), [1, 3]), mask: new T("float32", hint, [1, 1, Q, Q]), has_mask: new T("float32", Float32Array.of(1), [1]) });
    return { masks: [0, 1, 2, 3].map((k) => o.masks.data.slice(k * Q * Q, (k + 1) * Q * Q)), scores: [...o.scores.data] };
  }
  async close() { await this.enc.release?.(); await this.dec.release?.(); }
}

/**
 * @param o.zones   [{ p, at, t }]   @param o.read(i) image réduite n° i (RVB, w×h)   @param o.count nombre d'images   @param o.fps leur cadence
 * @returns par zone, un masque réduit (Int8, Q×Q, ±) par image, et le nombre d'images où l'objet a été perdu
 */
export async function follow({ zones, read, count, fps, w, h, signal, onProgress = () => {} }) {
  const F = await Follower.load(), qw = Math.ceil(w / 4), qh = Math.ceil(h / 4), start = zones.map((z) => Math.min(count - 1, Math.max(0, Math.round((z.t ?? 0) * fps))));
  const out = zones.map(() => new Array(count)), lost = zones.map(() => 0), motion = zones.map(() => new Array(count).fill(null)), pack = (m) => Int8Array.from(m, (v) => Math.max(-127, Math.min(127, Math.round(v * 12))));
  const seed = zones.map((z) => { const f = polygonMask([z.p.map(([x, y]) => [(x * w) / 4 / Q, (y * h) / 4 / Q])], Q, Q, 0); return f.map((v) => (v ? 8 : -8)); });
  const size = seed.map(area); let done = 0;
  try {
    const first = Math.min(...start), last = Math.max(...start), order = [[], []];
    for (let i = first; i < count; i++) order[0].push(i); for (let i = last; i >= 0; i--) order[1].push(i);
    for (const [way, list] of order.entries()) {
      const cur = seed.map((s) => s), speed = seed.map(() => [0, 0]), seen = seed.map(() => null); let still = null, emb = null, before = null;
      for (const i of list) {
        if (signal?.aborted) throw new Error("Traitement annulé.");
        const live = zones.map((_, z) => z).filter((z) => (way ? i <= start[z] : i >= start[z])); const img = await read(i);
        // Image immobile (table, caméra posée) : l'étude précédente reste valable, on gagne beaucoup de temps.
        let same = false; if (still) { let d = 0, n = 0, bad = 0; for (let k = 0; k < img.length; k += 96) { const e = Math.abs(img[k] - still[k]); d += e; n++; if (e > 14) bad++; } same = d / n < 1.2 && bad / n < 0.0015; }
        if (!same || !emb) { emb = await F.embed(img, w, h); still = Buffer.from(img); }
        const now = tiny(img, w, h);
        for (const z of live) {
          if (!seen[z]) seen[z] = colour(cur[z], now);
          if (same && out[z][i + (way ? 1 : -1)]) { out[z][i] = out[z][i + (way ? 1 : -1)]; continue; }
          const d = before && i !== start[z] ? shiftOf(cur[z], before, now, qw, qh, speed[z]) : [0, 0], guess = moved(cur[z], d);
          const r = await F.ask(emb, guess, qw, qh), m = pickNext(r.masks, r.scores, guess, size[z], now, seen[z]);
          if (m) { cur[z] = m; speed[z] = d; seen[z] = seen[z].map((v, k) => v * 0.9 + colour(m, now)[k] * 0.1); if (way) motion[z][i] = [-d[0], -d[1]]; else if (i) motion[z][i - 1] = d; }
          else { lost[z]++; speed[z] = [0, 0]; } // perdu un instant : on garde sa dernière position
          out[z][i] = pack(cur[z]);
        }
        before = now; onProgress(++done / (order[0].length + order[1].length));
      }
    }
  } finally { await F.close().catch(() => {}); }
  return { masks: out, lost, motion };
}

const sampleAt = (c, u, v) => { const x0 = u | 0, y0 = v | 0, x1 = Math.min(Q - 1, x0 + 1), y1 = Math.min(Q - 1, y0 + 1), a = u - x0, b = v - y0; return (c[y0 * Q + x0] * (1 - a) + c[y0 * Q + x1] * a) * (1 - b) + (c[y1 * Q + x0] * (1 - a) + c[y1 * Q + x1] * a) * b; };
/** Masque W×H (0..1) d'un instant, interpolé entre deux images suivies. `grow` élargit un peu le contour (objets à enlever). */
export function expandMask(a, b, k, w, h, W, H, grow = 0, into, d = null) {
  const m = into ?? new Float32Array(W * H), qw = w / 4, qh = h / 4;
  const xs = new Float32Array(W); for (let x = 0; x < W; x++) xs[x] = Math.min(qw - 1.001, Math.max(0, ((x + 0.5) * qw) / W - 0.5));
  for (let y = 0, i = 0; y < H; y++) {
    const v = Math.min(qh - 1.001, Math.max(0, ((y + 0.5) * qh) / H - 0.5)), y0 = v | 0, fy = v - y0, r0 = y0 * Q, r1 = Math.min(Q - 1, y0 + 1) * Q;
    for (let x = 0; x < W; x++, i++) {
      if (m[i] >= 1) continue; const u = xs[x];
      if (d) { const at = (c, du, dv) => sampleAt(c, Math.min(qw - 1.001, Math.max(0, u + du)), Math.min(qh - 1.001, Math.max(0, v + dv))); // objet en mouvement : chaque masque est d'abord amené à sa position du moment
        const l = (at(a, -k * d[0], -k * d[1]) * (1 - k) + at(b, (1 - k) * d[0], (1 - k) * d[1]) * k) / 12 + grow, f = l <= -1 ? 0 : l >= 1 ? 1 : (l + 1) / 2; if (f > m[i]) m[i] = f; continue; }
      const x0 = u | 0, fx = u - x0, x1 = Math.min(Q - 1, x0 + 1);
      const s = (c) => (c[r0 + x0] * (1 - fx) + c[r0 + x1] * fx) * (1 - fy) + (c[r1 + x0] * (1 - fx) + c[r1 + x1] * fx) * fy;
      const l = (a === b || !k ? s(a) : s(a) * (1 - k) + s(b) * k) / 12 + grow, f = l <= -1 ? 0 : l >= 1 ? 1 : (l + 1) / 2; if (f > m[i]) m[i] = f;
    }
  }
  return m;
}
/** Images réduites écrites sur le disque : lecture directe d'une image, dans les deux sens, sans tout garder en mémoire. */
export function frameFile(file, w, h) { const size = w * h * 3, fd = fs.openSync(file, "r"), count = Math.floor(fs.fstatSync(fd).size / size); return { count, read: async (i) => { const b = Buffer.allocUnsafe(size); fs.readSync(fd, b, 0, size, i * size); return b; }, close: () => fs.closeSync(fd) }; }
export const FOLLOW_SIDE = S;
