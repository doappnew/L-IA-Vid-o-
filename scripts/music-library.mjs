// Bibliothèque de musiques ORIGINALES, synthétisées ici par calcul (aucun échantillon externe) :
// elles sont donc libres de droits. Usage : node scripts/music-library.mjs → web/public/music/*.mp3
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ffmpeg from "ffmpeg-static";

const SR = 44100;
export const TRACKS = [
  { id: "elan", title: "Élan", mood: "dynamique", bpm: 118, bars: 20, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], drums: "full", wave: "saw" },
  { id: "douceur", title: "Douceur", mood: "calme", bpm: 84, bars: 14, chords: [[48, 52, 55, 59], [45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 53]], drums: "soft", wave: "sine" },
  { id: "fete", title: "Fête", mood: "festive", bpm: 126, bars: 22, chords: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]], drums: "full", wave: "square" },
  { id: "prestige", title: "Prestige", mood: "élégante", bpm: 92, bars: 15, chords: [[50, 53, 57, 60], [55, 58, 62, 65], [48, 52, 55, 58], [53, 57, 60, 64]], drums: "soft", wave: "tri" },
];

const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const osc = { sine: (p) => Math.sin(2 * Math.PI * p), saw: (p) => 2 * (p % 1) - 1, square: (p) => (p % 1 < 0.5 ? 0.6 : -0.6), tri: (p) => 1 - 4 * Math.abs((p % 1) - 0.5) };

function render(t) {
  const beat = 60 / t.bpm, bar = beat * 4, dur = t.bars * bar;
  const n = Math.round(dur * SR), L = new Float32Array(n), R = new Float32Array(n);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const add = (i, l, r = l) => { if (i >= 0 && i < n) { L[i] += l; R[i] += r; } };
  for (let b = 0; b < t.bars; b++) {
    const ch = t.chords[b % t.chords.length], t0 = b * bar;
    // Nappe : accord tenu, attaque et relâche douces, léger désaccord stéréo.
    for (const m of ch) for (let i = 0; i < bar * SR; i++) {
      const x = i / SR, env = Math.min(1, x / 0.25) * Math.min(1, (bar - x) / 0.3);
      const v = 0.05 * env * osc[t.wave](hz(m + 12) * x), w = 0.05 * env * osc[t.wave](hz(m + 12) * 1.003 * x);
      add(Math.round((t0 + x) * SR), t.wave === "saw" ? v * 0.6 : v, t.wave === "saw" ? w * 0.6 : w);
    }
    // Basse sur chaque temps.
    for (let k = 0; k < 4; k++) for (let i = 0; i < beat * 0.9 * SR; i++) {
      const x = i / SR, env = Math.exp(-x * 3) * Math.min(1, x / 0.01);
      add(Math.round((t0 + k * beat + x) * SR), 0.16 * env * Math.sin(2 * Math.PI * hz(ch[0] - 12) * x));
    }
    // Arpège léger (croches).
    for (let k = 0; k < 8; k++) {
      const m = ch[k % ch.length] + 24;
      for (let i = 0; i < beat * 0.45 * SR; i++) {
        const x = i / SR, env = Math.exp(-x * 9) * Math.min(1, x / 0.005), v = 0.035 * env * Math.sin(2 * Math.PI * hz(m) * x);
        add(Math.round((t0 + k * beat / 2 + x) * SR), v * (k % 2 ? 0.6 : 1), v * (k % 2 ? 1 : 0.6));
      }
    }
    // Batterie.
    for (let k = 0; k < 4; k++) {
      const tb = t0 + k * beat;
      if (t.drums === "full" || k % 2 === 0) for (let i = 0; i < 0.35 * SR; i++) { // grosse caisse
        const x = i / SR, f = 50 + 90 * Math.exp(-x * 30);
        add(Math.round((tb + x) * SR), (t.drums === "full" ? 0.5 : 0.3) * Math.exp(-x * 9) * Math.sin(2 * Math.PI * f * x));
      }
      if (k % 2 === 1) for (let i = 0; i < 0.18 * SR; i++) { const x = i / SR; add(Math.round((tb + x) * SR), (t.drums === "full" ? 0.16 : 0.07) * Math.exp(-x * 22) * rnd()); } // claquement
      if (t.drums === "full") for (const off of [0.5]) for (let i = 0; i < 0.04 * SR; i++) { const x = i / SR; const v = 0.05 * Math.exp(-x * 90) * rnd(); add(Math.round((tb + off * beat + x) * SR), v, v * 0.8); } // charleston
    }
  }
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.85 / peak, pcm = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { pcm.writeInt16LE(Math.round(Math.tanh(L[i] * g) * 32767), i * 4); pcm.writeInt16LE(Math.round(Math.tanh(R[i] * g) * 32767), i * 4 + 2); }
  return { pcm, dur };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = path.resolve(import.meta.dirname, "../web/public/music");
  fs.mkdirSync(out, { recursive: true });
  const list = [];
  for (const t of TRACKS) {
    const { pcm, dur } = render(t);
    const r = spawnSync(ffmpeg, ["-v", "error", "-y", "-f", "s16le", "-ar", String(SR), "-ac", "2", "-i", "pipe:0", "-b:a", "128k", path.join(out, `${t.id}.mp3`)], { input: pcm });
    if (r.status !== 0) throw new Error(r.stderr.toString());
    list.push({ id: t.id, title: t.title, mood: t.mood, bpm: t.bpm, durationSec: Math.round(dur * 100) / 100 });
    console.log(t.id, dur.toFixed(1), "s", Math.round(fs.statSync(path.join(out, `${t.id}.mp3`)).size / 1024), "Ko");
  }
  fs.writeFileSync(path.join(out, "library.json"), JSON.stringify(list, null, 2) + "\n");
}
