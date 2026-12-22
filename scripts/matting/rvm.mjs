// Modèles du détourage : RVM (personnes) et U²-Net léger (objets tenus). Exécutés sur ce serveur, sans prestataire.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { checkTensor, toPlanar } from "./compose.mjs";

const require = createRequire(import.meta.url);
export const MODELS = {
  // RVM complet (licence GPL-3.0) : même dépôt officiel et mêmes entrées/sorties que la version légère « mobilenetv3 » utilisée avant,
  // qui trouait les objets tenus devant le corps (tests comparatifs du 22/12/2026).
  rvm: { file: "rvm_resnet50_fp32.onnx", url: "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_resnet50_fp32.onnx", sha256: "25db300fcb6ee27f941a1b52c97856e8d1f13c7f35817f81a612f89af0e8a85c" },
  // U²-Net léger (licence Apache 2.0), 4,6 Mo.
  objects: { file: "u2netp.onnx", url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx", sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8" },
};

/** Télécharge un modèle une seule fois et vérifie son empreinte. */
export async function fetchModel({ file, url, sha256 }, dir) {
  const target = path.join(dir, file), ok = (b) => createHash("sha256").update(b).digest("hex") === sha256;
  if (fs.existsSync(target) && ok(fs.readFileSync(target))) return target;
  const r = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`Modèle de détourage indisponible (${r.status}). Relancez la vidéo.`);
  const b = Buffer.from(await r.arrayBuffer());
  if (!ok(b)) throw new Error("Modèle de détourage non conforme : vidéo arrêtée.");
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(target, b);
  return target;
}

const IN = ["src", "r1i", "r2i", "r3i", "r4i", "downsample_ratio"], OUT = ["fgr", "pha", "r1o", "r2o", "r3o", "r4o"];

/**
 * Une vidéo = une instance : les quatre états récurrents lui appartiennent et ne sont jamais partagés.
 * Les images sont traitées une par une, dans l'ordre ; un second appel simultané est refusé.
 */
export class RvmEngine {
  constructor(session, ort) {
    for (const n of IN) if (!session.inputNames.includes(n)) throw new Error(`Modèle inattendu : entrée « ${n} » absente.`);
    for (const n of OUT) if (!session.outputNames.includes(n)) throw new Error(`Modèle inattendu : sortie « ${n} » absente.`);
    this.session = session; this.ort = ort; this.busy = false; this.reset();
  }
  static async load(file) {
    const ort = require("onnxruntime-node");
    return new RvmEngine(await ort.InferenceSession.create(file), ort);
  }
  /** À appeler à chaque nouvelle vidéo, ou après une rupture dans la suite des images. */
  reset() {
    this.release();
    this.states = Array.from({ length: 4 }, () => new this.ort.Tensor("float32", new Float32Array(1), [1, 1, 1, 1]));
    this.size = null; this.frame = 0;
  }
  release() { for (const t of this.states ?? []) t.dispose?.(); this.states = []; }
  /** `rgb` : image RVB 8 bits. Renvoie { src, fgr, pha } en flottant, par plans. */
  async run(rgb, W, H, ratio) {
    if (this.busy) throw new Error("Deux images d'une même vidéo ne peuvent pas être traitées en même temps.");
    if (!(ratio > 0 && ratio <= 1)) throw new Error(`downsample_ratio invalide : ${ratio}`);
    const key = `${W}x${H}@${ratio}`;
    if (this.size && this.size !== key) this.reset(); // autre définition : la mémoire n'est plus valable
    this.size = key; this.busy = true;
    try {
      const T = this.ort.Tensor, src = toPlanar(rgb, W * H), s = this.states;
      const r = await this.session.run({ src: new T("float32", src, [1, 3, H, W]), r1i: s[0], r2i: s[1], r3i: s[2], r4i: s[3], downsample_ratio: new T("float32", Float32Array.of(ratio), [1]) });
      checkTensor("pha", r.pha, [1, 1, H, W]); checkTensor("fgr", r.fgr, [1, 3, H, W]);
      this.release(); this.states = [r.r1o, r.r2o, r.r3o, r.r4o]; this.frame++;
      return { src, fgr: r.fgr.data, pha: r.pha.data };
    } finally { this.busy = false; }
  }
  async close() { this.release(); await this.session.release?.(); }
}

/** Carte 320×320 (0..1) des objets mis en avant dans l'image. */
export class ObjectFinder {
  static SIZE = 320;
  constructor(session, ort) { this.session = session; this.ort = ort; }
  static async load(file) { const ort = require("onnxruntime-node"); return new ObjectFinder(await ort.InferenceSession.create(file), ort); }
  async run(src, W, H) {
    const S = ObjectFinder.SIZE, N = W * H, x = new Float32Array(S * S * 3), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    let top = 1e-6;
    for (let c = 0; c < 3; c++) for (let y = 0; y < S; y++) {
      const y0 = Math.floor((y * H) / S), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * H) / S));
      for (let i = 0; i < S; i++) {
        const x0 = Math.floor((i * W) / S), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * W) / S)); let s = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) s += src[c * N + yy * W + xx];
        const v = s / ((y1 - y0) * (x1 - x0)); x[c * S * S + y * S + i] = v; if (v > top) top = v;
      }
    }
    for (let c = 0, k = 0; c < 3; c++) for (let i = 0; i < S * S; i++, k++) x[k] = (x[k] / top - mean[c]) / std[c];
    const name = this.session.outputNames[0];
    const r = await this.session.run({ [this.session.inputNames[0]]: new this.ort.Tensor("float32", x, [1, 3, S, S]) }, [name]);
    checkTensor("objets", r[name], [1, 1, S, S]);
    return Float32Array.from(r[name].data);
  }
  async close() { await this.session.release?.(); }
}
