// ANCIEN MOTEUR (secours : variable MATTING_ENGINE=ancien). Le moteur actuel est dans job.mjs.
// Détourage gratuit de la personne, image par image, avec Robust Video Matting (licence GPL-3.0),
// exécuté sur le serveur de rendu : aucune clé, aucun coût, la vidéo ne part chez aucun prestataire de plus.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const FFMPEG = require("ffmpeg-static");
const MODEL_URL = "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx";
const MODEL_SHA256 = "88d4531297118f595bf2fd60f6f566aec2e559393802d1f436c380f0cbbd2828";
const MAX_SIDE = 1280, FPS = 30;

/** Télécharge le modèle une fois et vérifie son empreinte. */
async function model(cacheDir) {
  const file = path.join(cacheDir, "rvm_mobilenetv3_fp32.onnx");
  const ok = (b) => createHash("sha256").update(b).digest("hex") === MODEL_SHA256;
  if (fs.existsSync(file) && ok(fs.readFileSync(file))) return file;
  const r = await fetch(MODEL_URL, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`Modèle de détourage indisponible (${r.status}). Relancez la vidéo.`);
  const b = Buffer.from(await r.arrayBuffer());
  if (!ok(b)) throw new Error("Modèle de détourage non conforme : vidéo arrêtée.");
  fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(file, b);
  return file;
}

/** Taille affichée de la vidéo (rotation du téléphone comprise), lue sur la première image décodée. */
function displaySize(source) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-v", "error", "-i", source, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"]);
    const out = []; p.stdout.on("data", (c) => out.push(c)); p.stderr.resume();
    p.on("close", () => { const b = Buffer.concat(out); b.length > 24 ? resolve([b.readUInt32BE(16), b.readUInt32BE(20)]) : reject(new Error("Vidéo source illisible.")); });
  });
}

/** Écrit dans `out` le masque noir et blanc de la personne (30 images/s). `onProgress` reçoit de 0 à 1. */
export async function createMask({ source, out, durationSec, cacheDir, onProgress = () => {} }) {
  const ort = require("onnxruntime-node");
  const [w0, h0] = await displaySize(source);
  const k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
  const W = Math.round((w0 * k) / 2) * 2, H = Math.round((h0 * k) / 2) * 2, N = W * H;
  const session = await ort.InferenceSession.create(await model(cacheDir));
  // Le repérage se fait sur une petite image (512 px au plus), les contours sur la grande.
  const ratio = new ort.Tensor("float32", Float32Array.of(Math.min(1, 512 / Math.max(W, H))), [1]);
  let rec = Array.from({ length: 4 }, () => new ort.Tensor("float32", new Float32Array(1), [1, 1, 1, 1]));

  const dec = spawn(FFMPEG, ["-v", "error", "-i", source, "-t", String(durationSec), "-vf", `fps=${FPS},scale=${W}:${H}`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
  const enc = spawn(FFMPEG, ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "10", "-pix_fmt", "yuv420p", out]);
  dec.stderr.resume(); let encErr = ""; enc.stderr.on("data", (c) => (encErr += c)); enc.stdin.on("error", () => {});
  const encoded = new Promise((resolve, reject) => enc.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`Masque non enregistré : ${encErr.slice(0, 200)}`)))));
  encoded.catch(() => {});

  const total = Math.max(1, Math.round(durationSec * FPS)), size = N * 3;
  let pending = [], have = 0, frames = 0, seen = 0;
  async function frame(rgb) {
    const x = new Float32Array(size);
    for (let i = 0, j = 0; i < N; i++, j += 3) { x[i] = rgb[j] / 255; x[i + N] = rgb[j + 1] / 255; x[i + 2 * N] = rgb[j + 2] / 255; }
    const r = await session.run({ src: new ort.Tensor("float32", x, [1, 3, H, W]), r1i: rec[0], r2i: rec[1], r3i: rec[2], r4i: rec[3], downsample_ratio: ratio });
    rec = [r.r1o, r.r2o, r.r3o, r.r4o];
    const a = r.pha.data, g = Buffer.allocUnsafe(N); let sum = 0;
    for (let i = 0; i < N; i++) { g[i] = Math.min(255, Math.max(0, ((a[i] - 0.1) / 0.85) * 255 + 0.5)); sum += a[i]; } // contours légèrement resserrés : moins de reflets de l'ancien fond
    if (sum / N > 0.03) seen++; // au moins 3 % de l'image : une personne, pas seulement des mains
    if (!enc.stdin.write(g)) await Promise.race([new Promise((res) => enc.stdin.once("drain", res)), encoded]);
    onProgress(Math.min(1, ++frames / total));
  }
  for await (const c of dec.stdout) {
    pending.push(c); have += c.length;
    if (have < size) continue;
    let b = Buffer.concat(pending);
    while (b.length >= size) { await frame(b.subarray(0, size)); b = b.subarray(size); }
    pending = [b]; have = b.length;
  }
  enc.stdin.end(); await encoded;
  if (!frames) throw new Error("Vidéo source illisible.");
  if (seen < frames * 0.6) throw new Error("Aucune personne visible pendant la plus grande partie de la vidéo. Ce studio garde la personne filmée et remplace tout le reste : utilisez une vidéo où quelqu'un parle face à la caméra.");
  return { frames, width: W, height: H };
}
