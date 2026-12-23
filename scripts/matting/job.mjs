// Remplacement d'arrière-plan d'une vidéo, de bout en bout :
//   1. décodage dans l'ordre (ffmpeg) → RVM image par image (alpha + sujet reconstruit) → module objets → stabilisation
//      → sujet prémultiplié enregistré SANS PERTE (ffv1) ;
//   2. cadrage calculé sur toutes les positions du sujet → composition C = αF + (1−α)B → encodage H.264 + son d'origine.
// Une seule image est en mémoire à la fois ; tout est arrêté et nettoyé en cas d'erreur ou d'annulation (`signal`).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { MODELS, ObjectFinder, RvmEngine, fetchModel } from "./rvm.mjs";
import { EDGE, SHADOW, decorCrop, decorToOutput, innerEdges, lightGain, placementRect } from "../../web/src/lib/placement.mjs";
import { OldScene, cleanEdges } from "./clean.mjs";
import { FOLLOW_SIDE, expandMask, follow, frameFile } from "./follow.mjs";
import { applyZones, castShadow, chooseRatio, compositeOver, fadeEdges, polygonMask, restoreFront, featherSides, heldObjects, mergeObjects, placeSubject, premultiply, resolveGhosts, shrink, shrinkGray, stabilize, subjectBox, unionBox } from "./compose.mjs";

const FFMPEG = createRequire(import.meta.url)("ffmpeg-static");
const MAX_SIDE = 1920, MAX_FPS = 30, WARMUP = 4;
export const NO_PERSON = "Aucune personne visible pendant la plus grande partie de la vidéo. Ce studio garde la personne filmée et remplace tout le reste : utilisez une vidéo où quelqu'un parle face à la caméra.";
const aborted = () => new Error("Traitement annulé.");

/** Informations réelles du fichier : cadence, durée, son, couleurs. */
export async function probe(file) {
  const e = await new Promise((res, rej) => { const p = spawn(FFMPEG, ["-hide_banner", "-i", file]); let s = ""; p.stderr.on("data", (c) => (s += c)); p.on("error", rej); p.on("close", () => res(s)); });
  const v = /Stream #\S+.*?: Video: (.+)/.exec(e)?.[1], d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(e);
  if (!v) throw new Error("Vidéo source illisible.");
  return {
    durationSec: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : null, fps: Number(/([\d.]+) fps/.exec(v)?.[1]) || Number(/([\d.]+)k? tbr/.exec(v)?.[1]) || 30,
    audio: /Stream #\S+.*?: Audio:/.test(e), hdr: /arib-std-b67|smpte2084/.test(v), matrix: /bt709/.test(v) ? "bt709" : /bt2020/.test(v) ? "bt2020" : /smpte170m|bt470bg/.test(v) ? "bt601" : null,
  };
}
/** Cadence de travail : 24, 25 ou 30 comme la source ; au-dessus, ramenée à 30 (signalé à l'utilisateur dans le journal). */
export const workFps = (fps) => (Math.abs(fps - 24) < 0.6 ? 24 : Math.abs(fps - 25) < 0.4 ? 25 : MAX_FPS);

/** Taille affichée (rotation du téléphone et pixels non carrés compris), lue sur la première image décodée. */
async function displaySize(source) {
  const b = await new Promise((res) => { const p = spawn(FFMPEG, ["-v", "error", "-i", source, "-frames:v", "1", "-vf", "scale=iw*sar:ih,setsar=1", "-f", "image2pipe", "-c:v", "png", "-"]); const o = []; p.stdout.on("data", (c) => o.push(c)); p.stderr.resume(); p.on("close", () => res(Buffer.concat(o))); });
  if (b.length < 24) throw new Error("Vidéo source illisible.");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

/** Processus ffmpeg attachés à un traitement : tous tués si l'un échoue ou si l'utilisateur annule. */
class Pipes {
  constructor(signal) { this.all = []; this.signal = signal; this.kill = () => this.all.forEach((p) => p.exitCode === null && p.kill("SIGKILL")); signal?.addEventListener("abort", this.kill); }
  start(args, stdin) {
    const p = spawn(FFMPEG, ["-y", "-v", "error", ...args], { stdio: [stdin ? "pipe" : "ignore", "pipe", "pipe"] }); this.all.push(p);
    let err = ""; p.stderr.on("data", (c) => { if (err.length < 4000) err += c; }); p.stdin?.on("error", () => {});
    p.done = new Promise((res, rej) => { p.on("error", rej); p.on("close", (c) => (c === 0 ? res() : rej(this.signal?.aborted ? aborted() : new Error(`ffmpeg : ${err.trim().split("\n").slice(-2).join(" ").slice(0, 300) || `arrêt ${c}`}`)))); });
    p.done.catch(() => {}); return p;
  }
  /** Écrit une image ; attend que l'encodeur l'ait prise (le décodage ne s'accumule jamais en mémoire). */
  async write(p, buf) { if (!p.stdin.write(buf)) await Promise.race([new Promise((r) => p.stdin.once("drain", r)), p.done.then(() => { throw new Error("Encodage arrêté trop tôt."); })]); }
  async end(p) { p.stdin.end(); await p.done; }
  close() { this.kill(); this.signal?.removeEventListener("abort", this.kill); }
}
/** Découpe la sortie brute de ffmpeg en images entières. */
async function* rawFrames(p, size) {
  let parts = [], have = 0;
  for await (const c of p.stdout) {
    parts.push(c); have += c.length; if (have < size) continue;
    let b = Buffer.concat(parts); while (b.length >= size) { yield b.subarray(0, size); b = b.subarray(size); }
    parts = b.length ? [b] : []; have = b.length;
  }
}
// Petits chiffres dessinés à la main (3×5) : ffmpeg-static n'a pas de fonction de texte.
const DIGITS = { 0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001001001", 8: "111101111101111", 9: "111101111001111", ".": "000000000000010", " ": "000000000000000", s: "011100010001110" };
function label(buf, rowW, text, scale) {
  const put = (x, y, v) => { for (let c = 0; c < 3; c++) buf[(y * rowW + x) * 3 + c] = v; };
  for (let y = 0; y < 7 * scale; y++) for (let x = 0; x < (text.length * 4 + 1) * scale; x++) put(x, y, 0);
  [...text].forEach((ch, n) => { const g = DIGITS[ch] ?? DIGITS[" "]; for (let i = 0; i < 15; i++) if (g[i] === "1") for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) put((1 + n * 4 + (i % 3)) * scale + x, (1 + ((i / 3) | 0)) * scale + y, 255); });
}

/** Mode contrôle : source | alpha brut | sujet reconstruit × alpha final sur fond uni | résultat, avec numéro d'image et instant. */
class DebugWriter {
  constructor(pipes, file, W, H, fps) {
    const h = 540, w = Math.round((W * h) / H / 2) * 2; Object.assign(this, { file, W, H, w, h, fps, tmp: `${file}.vues.mkv`, res: `${file}.resultat.mkv` });
    this.left = pipes.start(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W * 3}x${H}`, "-r", String(fps), "-i", "-", "-vf", `scale=${w * 3}:${h}`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", this.tmp], true);
    this.pipes = pipes; this.row = Buffer.allocUnsafe(W * H * 9);
  }
  async push(rgb, alpha, fgr, n) {
    const { W, H } = this, N = W * H, o = this.row;
    for (let y = 0, i = 0; y < H; y++) { let a = y * W * 9, b = a + W * 3, c = b + W * 3;
      for (let x = 0; x < W; x++, i++) { const v = alpha[i] * 255, on = alpha[i] > 0.02 ? 255 : 0;
        for (let k = 0; k < 3; k++) { o[a++] = rgb[i * 3 + k]; o[b++] = v; o[c++] = on ? fgr[i + k * N] * 255 : 40; } } }
    label(o, W * 3, `${n} ${(n / this.fps).toFixed(2)}s`, Math.max(2, Math.round(H / 200))); // numéro d'image et instant
    await this.pipes.write(this.left, Buffer.from(o));
  }
  async final(img, W, H) {
    this.right ??= this.pipes.start(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(this.fps), "-i", "-", "-vf", `scale=-2:${this.h}`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", this.res], true);
    await this.pipes.write(this.right, Buffer.from(img));
  }
  async finish(pipes) {
    await pipes.end(this.left); await pipes.end(this.right);
    await pipes.start(["-i", this.tmp, "-i", this.res, "-filter_complex", `[0:v][1:v]hstack=shortest=1[v]`, "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", this.file]).done;
  }
  cleanup() { for (const f of [this.tmp, this.res]) fs.rmSync(f, { force: true }); }
}

/**
 * @param o.source, o.background, o.out  fichiers
 * @param o.width, o.height              taille de la vidéo finale
 * @param o.quality                      auto | quality | balanced | performance
 * @param o.keepObjects                  active le module « objets tenus »
 * @param o.placement                    position choisie par l'utilisateur (sinon cadrage automatique)
 * @param o.decorView                    partie du décor à montrer { x, y, zoom }
 * @param o.keep, o.erase, o.front       zones à garder / à enlever dans la vidéo, éléments du décor à mettre devant (polygones)
 * @param o.clean                        traces de l'ancien décor : normal | strong | off
 * @param o.light, o.shadow              accord de lumière et ombre
 * @param o.maxSec                       limite de durée (aperçu)
 * @param o.debugFile                    vidéo de contrôle à quatre vues (facultatif)
 * @param o.budgetSec                    temps de calcul visé ; au-delà, le mode auto allège le travail
 * @returns { fps, frames, durationSec, layout, stats, notes }
 */
export async function replaceBackground({ source, background, out, width, height, workDir, modelsDir, quality = "auto", keepObjects = false, stabilise = true, debugFile = null, budgetSec = 2700, maxSide = MAX_SIDE, placement = null, decorView, keep: keepZones = [], erase: eraseZones = [], front: frontZones = [], light = false, shadow = false, clean = "normal", maxSec = Infinity, signal, onProgress = () => {} }) {
  const info = await probe(source), notes = [], pipes = new Pipes(signal);
  if (!info.durationSec) throw new Error("Durée de la vidéo source illisible.");
  const fps = workFps(info.fps), clip = Math.min(info.durationSec, maxSec), total = Math.max(1, Math.round(clip * fps));
  if (info.fps > 31) notes.push(`Vidéo source à ${info.fps} images/s : la vidéo finale est à ${fps} images/s.`);
  if (!info.audio) notes.push("La vidéo source n'a pas de son.");
  const [w0, h0] = await displaySize(source), k = Math.min(1, maxSide / Math.max(w0, h0));
  const W = Math.max(16, Math.round((w0 * k) / 2) * 2), H = Math.max(16, Math.round((h0 * k) / 2) * 2), N = W * H;
  const TOP = clean === "off" ? 0.9 : 0.75; // avancement à la fin du détourage
  const share0 = keepZones.concat(eraseZones).some((z) => z.at) ? 0.25 : 0; // part de l'avancement prise par le suivi
  const subject = path.join(workDir, `sujet-${process.pid}-${Date.now()}.mkv`), partial = `${out}.partiel.mp4`;
  // Zones : simple contour (dessin au doigt), ou { p, at, t } pour un objet cadré automatiquement, à suivre dans la vidéo.
  const zone = (z) => (Array.isArray(z) ? { p: z } : z), all = [keepZones.map(zone), eraseZones.map(zone)], [keep, erase] = all.map((l) => l.filter((z) => !z.at).map((z) => z.p)), front = frontZones.map((z) => zone(z).p);
  const tracked = all.flatMap((l, kind) => l.filter((z) => z.at).map((z) => ({ ...z, kind }))), small = `${subject}.images.raw`; let followed = null, tf = 10, sw = 0, sh = 0;
  let engine, finder, debugFrame = null, ok = false;
  try {
    if (tracked.length) {
      // ---- 0. Suivi des objets cadrés ----
      const q = FOLLOW_SIDE / Math.max(w0, h0); sw = Math.round(w0 * q); sh = Math.round(h0 * q); const every = clip > 40 ? 5 : 3; tf = fps / every; // une image sur 3 (ou 5), exactement celles du détourage
      await pipes.start(["-i", source, "-an", "-t", String(clip), "-vf", `fps=${fps}:start_time=0,select=not(mod(n\\,${every})),scale=${sw}:${sh}:flags=area`, "-fps_mode", "passthrough", "-pix_fmt", "rgb24", "-f", "rawvideo", small]).done;
      const file = frameFile(small, sw, sh); try { followed = await follow({ zones: tracked, ...file, fps: tf, w: sw, h: sh, signal, onProgress: (v) => onProgress(v * share0) }); } finally { file.close(); fs.rmSync(small, { force: true }); }
      followed.lost.forEach((n, i) => { if (n > followed.masks[i].length * 0.4) notes.push("Un objet cadré n'est pas visible pendant une partie de la vidéo : sa dernière position est gardée."); });
    }
    engine = await RvmEngine.load(await fetchModel(MODELS.rvm, modelsDir));
    if (keepObjects) finder = await ObjectFinder.load(await fetchModel(MODELS.objects, modelsDir));

    // ---- 1. Détourage ----
    // Couleurs : HDR ramené en SDR ; une vidéo HD sans étiquette est en bt709 (sinon les teintes de peau changent).
    const matrix = info.matrix ?? (Math.min(w0, h0) >= 720 ? "bt709" : "bt601");
    const tone = info.hdr ? "zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p," : "";
    const decode = `${tone}fps=${fps}:start_time=0,scale=${W}:${H}:in_color_matrix=${info.hdr ? "bt709" : matrix}:flags=bicubic+accurate_rnd`;
    const dec = pipes.start(["-i", source, "-an", "-t", String(clip), "-vf", decode, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
    const store = ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(fps), "-i", "-", "-c:v", "ffv1", "-level", "3", "-slices", "16", "-pix_fmt", "bgra"], second = `${subject}.net.mkv`;
    const enc = pipes.start([...store, subject], true);
    const soft = Math.max(1, Math.max(W, H) * 0.002), keepMask = keep.length ? polygonMask(keep, W, H, soft) : null, eraseMask = erase.length ? polygonMask(erase, W, H, soft) : null;
    const edges = placement ? innerEdges(placement, W, H, width, height) : null, mean = [0, 0, 0, 0];
    const zonesAt = (n) => {
      let km = keepMask, em = eraseMask;
      if (followed) { // masques suivis de cet instant, ajoutés aux zones dessinées au doigt
        const pos = (n / fps) * tf; tracked.forEach((z, i) => { const l = followed.masks[i], a = Math.min(l.length - 1, Math.floor(pos)), b = Math.min(l.length - 1, a + 1), base = z.kind ? em : km;
          const m = expandMask(l[a], l[b], pos - a, sw, sh, W, H, z.kind ? 1.5 : 0, base && base !== (z.kind ? eraseMask : keepMask) ? base : base ? Float32Array.from(base) : undefined, a !== b && followed.motion[i][a]?.some(Boolean) ? followed.motion[i][a] : null); if (z.kind) em = m; else km = m; });
      }
      return { km, em };
    };
    const force = { off: 0, normal: 1, strong: 2 }[clean] ?? 1, scene = force ? new OldScene(N) : null;
    let ratio = 0, side, every = 1, map = null, track = {}, lastLook = null, prevA = null, prevRgb = null, box = null, frames = 0, seen = 0, ghosts = 0, added = 0, change = 0, tRvm = 0, tObj = 0; const t0 = Date.now(); let peak = 0;
    for await (const view of rawFrames(dec, N * 3)) {
      if (signal?.aborted) throw aborted();
      const rgb = Buffer.from(view);
      if (!frames) {
        // Mise en route : la première image est montrée plusieurs fois au réseau, dont la mémoire est vide au départ.
        ratio = chooseRatio(W, H, quality === "auto" ? "balanced" : quality); let r;
        let light = 0; for (let i = 0; i < rgb.length; i += 97) light += rgb[i]; light /= Math.ceil(rgb.length / 97) * 255;
        if (light < 0.15) notes.push("Vidéo sombre : contours moins précis. Filmez avec plus de lumière pour un meilleur résultat.");
        for (let i = 0; i < WARMUP; i++) r = await engine.run(rgb, W, H, ratio);
        if (quality === "auto") {
          let s = 0; for (let i = 0; i < N; i++) s += r.pha[i];
          ratio = chooseRatio(W, H, "auto", s / N);
          for (let i = 0; i < 2; i++) await engine.run(rgb, W, H, ratio);
          const t = Date.now(); await engine.run(rgb, W, H, ratio); let one = Date.now() - t;
          if (finder) { const u = Date.now(); await finder.run(r.src, W, H); one += Date.now() - u; }
          if ((one * 1.35 * total) / 1000 > budgetSec) { ratio = chooseRatio(W, H, "balanced"); every = 2; notes.push("Vidéo longue : détourage allégé pour rester dans le temps de calcul disponible."); engine.reset(); for (let i = 0; i < WARMUP; i++) await engine.run(rgb, W, H, ratio); }
        }
        side = Math.round(ratio * Math.max(W, H));
      }
      let t = Date.now();
      const { src, fgr, pha } = await engine.run(rgb, W, H, ratio); tRvm += Date.now() - t;
      const raw = debugFile ? Float32Array.from(pha) : null;
      ghosts += resolveGhosts(pha, W, H, fgr, src) / N;
      if (finder) {
        t = Date.now();
        if (frames % every === 0) {
          const S = ObjectFinder.SIZE, held = heldObjects(await finder.run(src, W, H), shrink(pha, W, H, S), S, { track });
          // Mémoire courte, seulement là où l'image est immobile : un objet reconnu ne clignote pas, sans laisser de traînée.
          const look = shrinkGray(rgb, W, H, S);
          if (map) for (let i = 0; i < map.length; i++) { const v = held ? held[i] : 0; map[i] = Math.abs(look[i] - lastLook[i]) < 6 ? 0.5 * (map[i] + v) : v; } else map = held;
          lastLook = look;
        }
        if (map) added += mergeObjects(pha, fgr, src, map, ObjectFinder.SIZE, W, H) / N;
        tObj += Date.now() - t;
      }
      if (stabilise && prevA) stabilize(pha, prevA, rgb, prevRgb, W, H);
      let sum = 0; for (let i = 0; i < N; i++) sum += pha[i];
      if (prevA) { let c = 0; for (let i = 0; i < N; i++) c += Math.abs(pha[i] - prevA[i]); change += c / N; }
      if (sum / N > 0.03) seen++; // au moins 3 % de l'image : une personne, pas seulement des mains
      scene?.add(rgb, pha);
      const { km, em } = zonesAt(frames);
      if (km || em) applyZones(pha, fgr, src, km, em, N);
      if (sum / N > 0.03 || km) { box = unionBox(box, subjectBox(pha, W, H)); }
      if (light && frames % 5 === 0) for (let i = 0; i < N; i += 37) { const a = pha[i]; if (a > 0.5) { mean[0] += a * fgr[i]; mean[1] += a * fgr[i + N]; mean[2] += a * fgr[i + 2 * N]; mean[3] += a; } }
      const kept = edges && !force ? Float32Array.from(pha) : pha; if (edges && !force) fadeEdges(kept, W, H, edges, EDGE);
      await pipes.write(enc, premultiply(fgr, kept, N));
      if (debugFile) { debugFrame ??= new DebugWriter(pipes, debugFile, W, H, fps); await debugFrame.push(rgb, raw, fgr, frames); }
      prevA = pha; prevRgb = rgb; frames++; peak = Math.max(peak, process.memoryUsage().rss);
      onProgress(Math.min(TOP, share0 + ((TOP - share0) * frames) / total));
    }
    await dec.done; await pipes.end(enc);
    if (!frames) throw new Error("Vidéo source illisible.");
    if (seen < frames * 0.6 && !keepZones.length) throw new Error(NO_PERSON);

    // ---- 1 bis. Traces de l'ancien décor ----
    // Le décor vide n'est connu qu'une fois toute la vidéo vue : les contours sont donc repris dans un second passage.
    const fixed = Boolean(scene?.still()); let cleaned = subject;
    if (force) {
      const again = pipes.start(["-i", source, "-an", "-t", String(clip), "-vf", decode, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]), was = pipes.start(["-i", subject, "-pix_fmt", "rgba", "-f", "rawvideo", "-"]);
      const next = pipes.start([...store, second], true), other = rawFrames(was, N * 4)[Symbol.asyncIterator](), al = new Float32Array(N), co = new Float32Array(N * 3); let n = 0;
      for await (const view of rawFrames(again, N * 3)) {
        if (signal?.aborted) throw aborted(); const q = await other.next(); if (q.done) break; const v = q.value;
        for (let i = 0, j = 0; i < N; i++, j += 4) { const a = v[j + 3]; al[i] = a / 255; if (a) { co[i] = v[j] / a; co[i + N] = v[j + 1] / a; co[i + 2 * N] = v[j + 2] / a; } else co[i] = co[i + N] = co[i + 2 * N] = 0; }
        const { km, em } = zonesAt(n); cleanEdges(al, co, view, W, H, fixed ? scene : null, force, km);
        if (em) for (let i = 0; i < N; i++) if (em[i] && !(km && km[i])) al[i] *= 1 - em[i];
        if (edges) fadeEdges(al, W, H, edges, EDGE);
        await pipes.write(next, premultiply(co, al, N)); onProgress(Math.min(0.9, TOP + ((0.9 - TOP) * ++n) / total));
      }
      await again.done; await was.done; await pipes.end(next); if (!n) throw new Error("Vidéo source illisible."); cleaned = second;
      if (!fixed) notes.push("Caméra mobile ou décor agité : traces de l'ancien décor réduites, mais moins qu'avec un téléphone posé.");
    }

    // ---- 2. Composition et export ----
    const d = await new Promise((res, rej) => { const p = pipes.start(["-i", background, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"]), o = []; p.stdout.on("data", (c) => o.push(c)); p.done.then(() => res(Buffer.concat(o)), rej); }).catch(() => Buffer.alloc(0));
    if (d.length < 24) throw new Error("Image de décor illisible.");
    const bw = d.readUInt32BE(16), bh = d.readUInt32BE(20), crop = decorCrop(bw, bh, width, height, decorView);
    const bgPipe = pipes.start(["-i", background, "-frames:v", "1", "-vf", `crop=${crop.w.toFixed(3)}:${crop.h.toFixed(3)}:${crop.x.toFixed(3)}:${crop.y.toFixed(3)}:exact=1,scale=${width}:${height}:flags=lanczos,setsar=1`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
    let bg = null; for await (const b of rawFrames(bgPipe, width * height * 3)) bg = Buffer.from(b);
    if (!bg) throw new Error("Image de décor illisible.");
    const frontMask = front.length ? polygonMask(front.map((p) => decorToOutput(p, bw, bh, crop)), width, height, 2) : null;
    // Géométrie : cadrage automatique, ou position exacte choisie à l'écran (miroir, taille, rotation, puis partie visible).
    let L, chain;
    if (placement) {
      const r = placementRect(placement, W, H, width, height), rw = Math.max(2, Math.round(r.width)), rh = Math.max(2, Math.round(r.height));
      const tw = Math.ceil(Math.abs(rw * Math.cos(r.angle)) + Math.abs(rh * Math.sin(r.angle)) - 1e-6), th = Math.ceil(Math.abs(rw * Math.sin(r.angle)) + Math.abs(rh * Math.cos(r.angle)) - 1e-6);
      const x = Math.round(r.cx - tw / 2), y = Math.round(r.cy - th / 2), cx = Math.max(0, -x), cy = Math.max(0, -y), cw = Math.min(tw, width - x) - cx, ch = Math.min(th, height - y) - cy;
      if (cw < 2 || ch < 2) throw new Error("La personne est placée hors de l'image : replacez-la sur le décor.");
      chain = `${placement.flip ? "hflip," : ""}scale=${rw}:${rh}:flags=bicubic${r.angle ? `,format=rgba,rotate=${r.angle}:ow=${tw}:oh=${th}:c=black@0` : ""},format=rgba,crop=${cw}:${ch}:${cx}:${cy}:exact=1`;
      L = { width: cw, height: ch, x: x + cx, y: y + cy, feather: {} };
    } else { L = placeSubject(W, H, width, height, box); chain = `scale=${L.width}:${L.height}:flags=bicubic`; }
    let gain = null;
    if (light && mean[3]) { const m = [0, 0, 0]; let n = 0; for (let i = 0; i < bg.length; i += 3 * 101) { for (let c = 0; c < 3; c++) m[c] += bg[i + c]; n++; } gain = lightGain(m.map((v) => v / n), mean.slice(0, 3).map((v) => (255 * v) / mean[3])); }
    const feet = shadow && box && box.b < H * 0.985, memory = {};
    const rd = pipes.start(["-i", cleaned, "-vf", chain, "-pix_fmt", "rgba", "-f", "rawvideo", "-"]);
    const wr = pipes.start(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-r", String(fps), "-i", "-", ...(info.audio ? ["-i", source, "-map", "0:v", "-map", "1:a:0", "-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-b:a", "192k"] : []),
      "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
      "-t", String(total / fps), "-movflags", "+faststart", partial], true);
    const img = Buffer.allocUnsafe(width * height * 3); let n = 0;
    for await (const v of rawFrames(rd, L.width * L.height * 4)) {
      if (signal?.aborted) throw aborted();
      if (n >= total) continue;
      const s = Buffer.from(v); featherSides(s, L.width, L.height, L.feather);
      if (gain) for (let i = 0; i < s.length; i += 4) { const a = s[i + 3]; if (a) for (let c = 0; c < 3; c++) s[i + c] = Math.min(a, s[i + c] * gain[c] + 0.5); }
      if (shadow) { bg.copy(img); castShadow(img, width, height, s, L.width, L.height, L.x, L.y, SHADOW, feet, memory); }
      compositeOver(s, L.width, L.height, shadow ? img : bg, width, height, L.x, L.y, img);
      if (frontMask) restoreFront(img, bg, frontMask);
      await pipes.write(wr, Buffer.from(img));
      if (debugFrame) await debugFrame.final(img, width, height, n);
      onProgress(Math.min(1, 0.9 + (0.1 * ++n) / total));
    }
    for (; n && n < total; n++) await pipes.write(wr, Buffer.from(img)); // image plus courte que le son : dernière image tenue
    await rd.done; await pipes.end(wr); fs.renameSync(partial, out); // le fichier n'existe sous son nom qu'une fois terminé
    if (debugFrame) await debugFrame.finish(pipes).catch((e) => notes.push(`Vues de contrôle non créées : ${e.message}`));
    ok = true; onProgress(1);
    return { fps, frames: total, durationSec: total / fps, layout: L, notes, stats: {
      source: `${w0}×${h0} à ${info.fps} i/s`, travail: `${W}×${H}`, reglage: quality, downsample_ratio: Math.round(ratio * 1000) / 1000, petitCote: side, traces: clean, cameraPosee: fixed, objetsSuivis: tracked.length, suiviPerdu: followed?.lost, lumiere: gain?.map((v) => +v.toFixed(3)), msParImage: Math.round((Date.now() - t0) / frames), msRvm: Math.round(tRvm / frames), msObjets: Math.round(tObj / frames),
      fantomesPct: +((100 * ghosts) / frames).toFixed(2), objetsPct: +((100 * added) / frames).toFixed(2), variationAlpha: +((1000 * change) / Math.max(1, frames - 1)).toFixed(3), memoireMo: Math.round(peak / 1e6), sujet: box } };
  } catch (e) { throw signal?.aborted ? aborted() : e; } finally {
    pipes.close(); debugFrame?.cleanup();
    await engine?.close().catch(() => {}); await finder?.close().catch(() => {});
    for (const f of [subject, `${subject}.net.mkv`, small, partial, ...(ok ? [] : [out])]) fs.rmSync(f, { force: true });
  }
}
