// Cadrage automatique : un toucher → le contour exact de l'objet. Tout se passe dans le téléphone.
/* global ort */
importScripts("/cadrage/ort.wasm.min.js");
ort.env.wasm.wasmPaths = "/cadrage/"; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = "error";
const S = 768, Q = 192; // taille d'image du modèle, taille des masques
let enc, dec, emb = null, job = 0, scale = 1, chain = Promise.resolve();
const say = (m, t) => postMessage(m, t ?? []);

async function get(file, from, to) { // téléchargement avec avancement (gardé ensuite par le navigateur)
  const r = await fetch(`/cadrage/${file}`); if (!r.ok) throw new Error(`téléchargement ${r.status}`);
  const total = { "image.onnx": 11095015, "toucher.onnx": 4481807 }[file], parts = []; let n = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; say({ type: "load", part: from + (to - from) * Math.min(1, n / total) }); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
async function ready() {
  if (enc) return; const a = await get("image.onnx", 0, 0.7), b = await get("toucher.onnx", 0.7, 1);
  enc = await ort.InferenceSession.create(a); dec = await ort.InferenceSession.create(b);
}
async function image({ id, pixels, width, height }) {
  await ready(); if (id !== job) return; say({ type: "study", id });
  scale = S / Math.max(width, height); const x = new Float32Array(3 * S * S), d = pixels;
  for (let y = 0; y < Math.round(height * scale); y++) { // l'image arrive déjà à la bonne taille : simple recopie, bords à zéro
    const v = Math.min(height - 1, Math.floor(y / scale)); for (let u = 0; u < Math.round(width * scale); u++) { const i = (v * width + Math.min(width - 1, Math.floor(u / scale))) * 4, o = y * S + u; x[o] = d[i]; x[o + S * S] = d[i + 1]; x[o + 2 * S * S] = d[i + 2]; } }
  const t = performance.now(), r = await enc.run({ image: new ort.Tensor("float32", x, [1, 3, S, S]) }); if (id !== job) return;
  emb = { id, t: r.emb, w: width * scale, h: height * scale }; say({ type: "ready", id, ms: Math.round(performance.now() - t) });
}
async function touch(px, py, box) { // un point, ou la boîte d'un objet nommé par l'IA
  const T = ort.Tensor, at = box ? [box.l * emb.w, box.t * emb.h, box.r * emb.w, box.b * emb.h] : [px * emb.w, py * emb.h, 0, 0], r = await dec.run({ emb: emb.t, points: new T("float32", Float32Array.from(at), [1, 2, 2]), labels: new T("float32", Float32Array.from(box ? [2, 3] : [1, -1]), [1, 2]), mask: new T("float32", new Float32Array(Q * Q), [1, 1, Q, Q]), has_mask: new T("float32", new Float32Array(1), [1]) });
  return { masks: r.masks.data.slice(Q * Q, 4 * Q * Q), scores: [...r.scores.data].slice(1) }; // les trois cadrages : partie, objet, ensemble
}
async function point({ id, ask, x, y, box }) { if (emb?.id !== id) return; const r = await touch(x, y, box); say({ type: "mask", id, ask, w: emb.w / 4, h: emb.h / 4, ...r }, [r.masks.buffer]); }
/** Repère d'avance quelques objets nets, pour afficher des points à toucher. S'arrête dès qu'on touche l'image. */
async function scan({ id, points }) {
  const found = [];
  for (const [x, y] of points) {
    if (emb?.id !== id || waiting) return; const { masks, scores } = await touch(x, y), k = scores.indexOf(Math.max(...scores)); if (scores[k] < 0.94) continue;
    const m = masks.subarray(k * Q * Q, (k + 1) * Q * Q), w = Math.round(emb.w / 4), h = Math.round(emb.h / 4); let n = 0, sx = 0, sy = 0, edge = 0; const on = new Uint8Array(Q * Q);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) if (m[v * Q + u] > 0) { on[v * Q + u] = 1; n++; sx += u; sy += v; if (u < 1 || v < 1 || u > w - 2 || v > h - 2) edge++; }
    const share = n / (w * h); if (share < 0.003 || share > 0.45 || edge > (w + h) * 0.9) continue;
    if (found.some((f) => { let a = 0; for (let i = 0; i < on.length; i++) a += on[i] & f.on[i]; return a > 0.6 * Math.min(n, f.n); })) continue;
    let bx = sx / n, by = sy / n; if (!on[Math.round(by) * Q + Math.round(bx)]) { bx = x * w; by = y * h; }
    found.push({ on, n }); say({ type: "spot", id, x: bx / w, y: by / h }); await new Promise((r) => setTimeout(r));
  }
}
let waiting = 0;
onmessage = ({ data }) => {
  if (data.type === "image") { job = data.id; emb = null; } if (data.type !== "scan") waiting++;
  chain = chain.then(async () => { if (data.type !== "scan") waiting--; await { image, point, scan }[data.type](data); }).catch((e) => say({ type: "error", id: data.id, message: String(e?.message ?? e).slice(0, 160) }));
};
