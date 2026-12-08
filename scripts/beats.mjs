// Analyse d'une musique SANS IA : durée exacte, tempo et temps forts (en secondes).
// Décodage avec ffmpeg-static en PCM mono 22 050 Hz, enveloppe d'attaques (flux spectral simplifié
// sur l'énergie par bandes), tempo par autocorrélation (70–180 BPM), puis grille de temps calée sur les attaques.
// Usage : node scripts/beats.mjs fichier.mp3   → affiche le JSON { durationSec, bpm, beats }
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const FFMPEG = require("ffmpeg-static");
const SR = 22050, HOP = 512, WIN = 1024;

export function decode(file) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-v", "error", "-i", file, "-ac", "1", "-ar", String(SR), "-f", "s16le", "-"]);
    const chunks = []; let err = "";
    p.stdout.on("data", (c) => chunks.push(c));
    p.stderr.on("data", (c) => (err += c));
    p.on("close", (code) => {
      if (code !== 0) return reject(new Error(`Décodage audio impossible : ${err.slice(0, 200)}`));
      const b = Buffer.concat(chunks);
      const out = new Float32Array(b.length >> 1);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(i * 2) / 32768;
      resolve(out);
    });
  });
}

/** Enveloppe d'attaques : hausse d'énergie (log) dans 4 bandes obtenues par filtres simples, rectifiée. */
export function onsetEnvelope(x) {
  const n = Math.max(0, Math.floor((x.length - WIN) / HOP) + 1);
  const bands = 4, prev = new Float64Array(bands), env = new Float64Array(n);
  // Filtres passe-bas en cascade : différences entre étages = bandes grossières.
  const a = [0.02, 0.08, 0.3];
  for (let f = 0; f < n; f++) {
    const e = new Float64Array(bands);
    const st = [0, 0, 0];
    for (let i = f * HOP, end = i + WIN; i < end; i++) {
      const s = x[i];
      st[0] += a[0] * (s - st[0]); st[1] += a[1] * (s - st[1]); st[2] += a[2] * (s - st[2]);
      const b0 = st[0], b1 = st[1] - st[0], b2 = st[2] - st[1], b3 = s - st[2];
      e[0] += b0 * b0; e[1] += b1 * b1; e[2] += b2 * b2; e[3] += b3 * b3;
    }
    let flux = 0;
    for (let k = 0; k < bands; k++) { const l = Math.log1p(1000 * e[k] / WIN); flux += Math.max(0, l - prev[k]); prev[k] = l; }
    env[f] = flux;
  }
  // Retire la tendance locale (moyenne glissante ~0,5 s) pour garder les attaques.
  const w = Math.round((0.5 * SR) / HOP), out = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += env[i]; if (i >= w) acc -= env[i - w];
    out[i] = Math.max(0, env[i] - acc / Math.min(i + 1, w));
  }
  return out;
}

/** Tempo (BPM) par autocorrélation de l'enveloppe, avec légère préférence autour de 120 BPM. */
export function estimateTempo(env) {
  const fps = SR / HOP;
  let best = 0, bestLag = Math.round((60 / 120) * fps);
  for (let bpm = 70; bpm <= 180; bpm += 0.1) {
    const lag = (60 / bpm) * fps;
    let s = 0;
    for (let i = Math.ceil(lag); i < env.length; i++) {
      const j = i - lag, j0 = Math.floor(j), t = j - j0;
      s += env[i] * (env[j0] * (1 - t) + (env[j0 + 1] ?? 0) * t);
    }
    s *= Math.exp(-0.5 * Math.log2(bpm / 120) ** 2 / 2); // très légère préférence (évite le double ou la moitié)
    if (s > best) { best = s; bestLag = lag; }
  }
  return { bpm: Math.round((60 * fps / bestLag) * 10) / 10, period: bestLag };
}

/** Grille de temps : phase choisie pour maximiser l'énergie d'attaque, puis petits recalages (±70 ms). */
export function beatGrid(env, period, durationSec) {
  const fps = SR / HOP;
  let bestPhase = 0, best = -1;
  for (let ph = 0; ph < period; ph += 0.25) {
    let s = 0;
    for (let t = ph; t < env.length; t += period) s += env[Math.round(t)] ?? 0;
    if (s > best) { best = s; bestPhase = ph; }
  }
  // Suivi : chaque temps est cherché autour du temps précédent + une période (suit les petites dérives).
  const tol = Math.max(1, Math.round(0.07 * fps)), beats = [];
  for (let t = bestPhase; t < env.length; ) {
    let k = Math.round(t), m = env[k] ?? 0;
    for (let d = -tol; d <= tol; d++) if ((env[Math.round(t) + d] ?? -1) > m) { m = env[Math.round(t) + d]; k = Math.round(t) + d; }
    if (m <= 0) k = Math.round(t); // pas d'attaque nette : on garde la grille
    t = 0.75 * (k + period) + 0.25 * (t + period); // recalage doux
    const sec = Math.round(((k * HOP + WIN / 2) / SR) * 1000) / 1000;
    if (sec < durationSec && (!beats.length || sec - beats[beats.length - 1] > 0.2)) beats.push(sec);
  }
  return beats;
}

/** Droite de régression sur les temps trouvés (tempo moyen exact), puis recalage ±50 ms sur les attaques. */
export function refine(env, beats, durationSec) {
  if (beats.length < 8) return beats;
  const n = beats.length, xs = beats.map((_, i) => i);
  const mx = (n - 1) / 2, my = beats.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (beats[i] - my); den += (xs[i] - mx) ** 2; }
  const P = num / den; let a = my - P * mx;
  while (a - P > 0) a -= P; // premier temps
  const fps = SR / HOP, tol = Math.max(1, Math.round(0.05 * fps)), out = [];
  for (let t = a; t < durationSec; t += P) {
    if (t < 0) continue;
    const f0 = Math.round((t * SR - WIN / 2) / HOP);
    let k = f0, m = env[f0] ?? 0;
    for (let d = -tol; d <= tol; d++) if ((env[f0 + d] ?? -1) > m * 1.5) { m = env[f0 + d]; k = f0 + d; }
    const sec = Math.round(((k * HOP + WIN / 2) / SR) * 1000) / 1000;
    if (sec >= 0 && sec < durationSec) out.push(sec);
  }
  return out;
}

export async function analyzeBeats(file) {
  const x = await decode(file);
  const durationSec = Math.round((x.length / SR) * 1000) / 1000;
  if (durationSec < 1) throw new Error("Musique trop courte.");
  const env = onsetEnvelope(x);
  const { bpm, period } = estimateTempo(env);
  const first = beatGrid(env, period, durationSec);
  const beats = refine(env, first, durationSec);
  const bpm2 = beats.length > 8 ? Math.round((60 * (beats.length - 1) / (beats[beats.length - 1] - beats[0])) * 10) / 10 : bpm;
  return { durationSec, bpm: bpm2, beats };
}

/**
 * Coupes calées sur les temps : chaque média dure `beatsPerCut` temps (ou sa propre valeur),
 * les médias reviennent en boucle jusqu'à la fin de la musique. Une vidéo plus courte que sa coupe
 * est raccourcie au nombre de temps entiers qui tient dans sa durée (au moins 1).
 */
export function buildCuts({ beats, durationSec, items, beatsPerCut }) {
  const grid = beats.filter((b) => b > 0.05 && b < durationSec - 0.05);
  const marks = [0, ...grid];
  const cuts = [];
  let bi = 0, n = 0;
  while (bi < marks.length && items.length) {
    const it = items[n % items.length];
    let want = Math.max(1, it.beats ?? beatsPerCut);
    const start = marks[bi];
    if (it.media.type === "video" && it.media.durationSec) {
      while (want > 1 && (marks[bi + want] ?? durationSec) - start > it.media.durationSec) want--;
    }
    const end = marks[bi + want] ?? durationSec;
    cuts.push({ media: it.media, startSec: Math.round(start * 1000) / 1000, durationSec: Math.round((end - start) * 1000) / 1000, volume: it.volume ?? 0, ...(it.caption ? { caption: it.caption } : {}) });
    bi += want; n++;
  }
  return cuts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const r = await analyzeBeats(process.argv[2]);
  console.log(JSON.stringify({ ...r, beats: r.beats.length, first: r.beats.slice(0, 6), last: r.beats.slice(-3) }, null, 0));
}
