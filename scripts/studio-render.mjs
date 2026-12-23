// Rendu des studios (publicité application, anniversaire, clip musical, publicité produit, vidéo créateur).
// Appelé par scripts/render-project.mjs quand projects.studio n'est pas « demo ».
// Le site enregistre dans storyboards.content un document validé avec zod, dont le champ « plan »
// contient déjà les propriétés de la composition ; les fichiers y sont désignés par :
//   media:<chemin dans le bucket>   library:<musique libre de droits>   decor:<décor de la bibliothèque>
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { analyzeBeats, buildCuts } from "./beats.mjs";
import { imageSize } from "./image-size.mjs";
import { createMask } from "./matting/ancien.mjs"; // secours : MATTING_ENGINE=ancien
import { replaceBackground } from "./matting/job.mjs";

const require = createRequire(import.meta.url);
const FFMPEG = require("ffmpeg-static");
const COMPOSITION = { app_ad: "AppAd", birthday: "Birthday", music_clip: "MusicClip", product_ad: "ProductAd", creator: "Creator" };
const SIZE = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] };
const MAX_SEC = 180, PREVIEW_SEC = 5; // aperçu du studio créateur : les 5 premières secondes

function run(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, args); let err = "";
    p.stderr.on("data", (c) => { err += c; if (err.length > 20000) err = err.slice(-10000); });
    p.on("close", (code) => (code === 0 ? resolve(err) : reject(new Error(`ffmpeg : ${err.split("\n").filter(Boolean).slice(-3).join(" ").slice(0, 300)}`))));
  });
}

/** Remplace chaque référence de fichier par un fichier local du dossier public du rendu. */
async function localize(value, ctx) {
  if (typeof value === "string") {
    const m = /^(media|library|decor):(.+)$/.exec(value);
    if (!m) return value;
    if (ctx.done.has(value)) return ctx.done.get(value);
    const n = ctx.done.size + 1;
    let name;
    if (m[1] === "media") {
      name = `f${n}${path.extname(m[2]).toLowerCase() || ".bin"}`;
      fs.writeFileSync(path.join(ctx.pub, name), await ctx.download(m[2]));
    } else {
      const dir = m[1] === "library" ? "music" : "decors";
      const ext = m[1] === "library" ? ".mp3" : ".jpg";
      if (!/^[a-z0-9-]+$/.test(m[2])) throw new Error("Référence de bibliothèque invalide.");
      const from = path.join(ctx.root, "web", "public", dir, m[2] + ext);
      if (!fs.existsSync(from)) throw new Error(`Fichier de bibliothèque absent : ${m[2]}`);
      name = `f${n}${ext}`;
      fs.copyFileSync(from, path.join(ctx.pub, name));
    }
    ctx.done.set(value, name);
    return name;
  }
  if (Array.isArray(value)) { const out = []; for (const v of value) out.push(await localize(v, ctx)); return out; }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = await localize(v, ctx);
    // Dimensions lues dans le fichier lui-même : la mise en page montre toujours l'image entière.
    if (value.type === "image" && typeof value.src === "string" && value.src.startsWith("media:"))
      Object.assign(out, imageSize(fs.readFileSync(path.join(ctx.pub, out.src))) ?? {});
    return out;
  }
  return value;
}

/**
 * Vidéo créateur : incrustation de la personne (masque alpha du fournisseur) sur le décor.
 * Image et son viennent du même fichier source : la piste audio d'origine est copiée telle quelle,
 * l'image garde les horodatages de la source, donc aucune désynchronisation.
 */
export async function compositeCreator({ pub, source, mask, background, format, durationSec, out }) {
  const [W, H] = SIZE[format];
  const filter = [
    `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=30[bg]`,
    `[1:v]fps=30,format=rgba[fg0]`,
    // Masque noir et blanc (Replicate) ou vidéo transparente (Bria) dont on extrait la transparence.
    mask.endsWith(".webm") ? `[2:v]fps=30,format=rgba,alphaextract,format=gray[m0]` : `[2:v]fps=30,format=gray[m0]`,
    `[m0][fg0]scale2ref[m1][fg1]`,
    `[fg1][m1]alphamerge,scale=-2:${H}[fga]`,
    `[bg][fga]overlay=(W-w)/2:H-h:shortest=1:format=auto,format=yuv420p[v]`,
  ].join(";");
  await run(["-y", "-v", "error", "-framerate", "30", "-loop", "1", "-t", String(durationSec), "-i", path.join(pub, background), "-i", path.join(pub, source), ...(mask.endsWith(".webm") ? ["-c:v", "libvpx-vp9"] : []), "-i", path.join(pub, mask),
    "-filter_complex", filter, "-map", "[v]", "-map", "1:a?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
    "-c:a", "aac", "-b:a", "192k", "-t", String(durationSec), "-movflags", "+faststart", path.join(pub, out)]);
}

/** Durée réelle d'un fichier (s), lue par ffmpeg. */
export async function probeDuration(file) {
  const err = await new Promise((resolve) => {
    const p = spawn(FFMPEG, ["-i", file]); let e = "";
    p.stderr.on("data", (c) => (e += c)); p.on("close", () => resolve(e));
  });
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** Construit les propriétés finales de la composition à partir du plan enregistré par le site. */
export async function buildProps(studio, plan, ctx) {
  const p = await localize(plan, ctx);
  if (studio === "music_clip") {
    // Temps forts mesurés sur la piste d'origine (sans IA), puis coupes posées sur ces temps.
    const file = path.join(ctx.pub, p.music.src);
    const a = await analyzeBeats(file);
    const start = Math.min(p.music.startSec ?? 0, Math.max(0, a.durationSec - 3));
    const end = Math.min(a.durationSec, p.endSec ?? a.durationSec, start + MAX_SEC);
    const durationSec = Math.round((end - start) * 1000) / 1000;
    const beats = a.beats.filter((b) => b >= start && b < end).map((b) => Math.round((b - start) * 1000) / 1000);
    console.log(`Musique : ${a.durationSec.toFixed(2)} s, ${a.bpm} BPM, ${beats.length} temps dans le clip (${durationSec.toFixed(2)} s).`);
    const cuts = buildCuts({ beats, durationSec, items: p.items, beatsPerCut: p.beatsPerCut ?? 4 });
    const { items, beatsPerCut, endSec, ...rest } = p;
    return { ...rest, music: { ...p.music, startSec: start, loop: false }, durationSec, beats, cuts };
  }
  if (studio === "creator") {
    const real = await probeDuration(path.join(ctx.pub, p.source));
    if (!real) throw new Error("Durée de la vidéo source illisible.");
    if (real > 61) throw new Error(`Vidéo source trop longue (${real.toFixed(1)} s, maximum 60 s).`);
    const { source, mask, background, quality, keepObjects, debugViews, placement, decorView, keep, erase, front, light, shadow, clean, ...rest } = p;
    const at = (f) => path.join(ctx.pub, f), shown = ctx.preview ? Math.min(real, PREVIEW_SEC) : real, durationSec = Math.round(shown * 1000) / 1000;
    let last = 0;
    const follow = (k) => { const n = Math.floor(k * 60); if (n >= last + 3) { last = n; console.log(`Détourage ${Math.round(k * 100)} %`); ctx.progress?.(n); } };
    // Ancien moteur : seulement s'il est demandé (secours) ou si un masque de prestataire existe déjà.
    if (mask || process.env.MATTING_ENGINE === "ancien") {
      console.log("Détourage : ancien moteur.");
      if (!mask) await createMask({ source: at(source), out: at("masque.mp4"), durationSec: real, cacheDir: path.join(ctx.root, "out", "modeles"), onProgress: follow });
      await compositeCreator({ pub: ctx.pub, source, mask: mask ?? "masque.mp4", background, format: p.format, durationSec: shown, out: "incrustation.mp4" });
      return { ...rest, durationSec, video: { src: "incrustation.mp4" } };
    }
    console.log("Remplacement de l'arrière-plan (gratuit, sur ce serveur)…");
    const [width, height] = SIZE[p.format];
    const r = await replaceBackground({ source: at(source), background: at(background), out: at("incrustation.mp4"), width, height, workDir: ctx.pub, modelsDir: path.join(ctx.root, "out", "modeles"),
      quality: quality ?? "auto", keepObjects: keepObjects === true, placement: placement ?? null, decorView: decorView ?? undefined, keep: keep ?? [], erase: erase ?? [], front: front ?? [], light: light === true, shadow: shadow === true, clean: clean ?? "normal", maxSec: shown, debugFile: debugViews ? path.join(ctx.root, "out", "vues-de-controle.mp4") : null, signal: ctx.signal, onProgress: follow });
    for (const n of r.notes) console.log(`Note : ${n}`);
    console.log(`Détourage terminé : ${JSON.stringify(r.stats)}`);
    if (debugViews && !ctx.preview) ctx.debugFile = path.join(ctx.root, "out", "vues-de-controle.mp4");
    return { ...rest, fps: r.fps, durationSec, video: { src: "incrustation.mp4" } };
  }
  return p;
}

/** Rendu complet d'un projet de studio : construit les propriétés, rend le MP4 et l'envoie dans le stockage. */
export async function renderStudio({ project, doc, render, update, download, upload, root, pub }) {
  const studio = project.studio;
  const id = COMPOSITION[studio];
  if (!id) throw new Error(`Studio inconnu : ${studio}`);
  if (!doc?.plan || doc.studio !== studio) throw new Error("Document du studio absent ou incomplet : validez-le dans le site.");
  const preview = render.kind === "preview";
  // Arrêt propre si la demande n'est plus en cours (projet supprimé, demande annulée).
  const stop = new AbortController();
  const report = (n) => update({ progress: n }).then((rows) => { if (Array.isArray(rows) && (!rows.length || rows[0].status === "failed")) stop.abort(); }).catch(() => {});
  let base = 0; // part déjà faite avant le montage (détourage)
  const ctx = { pub, root, download, done: new Map(), signal: stop.signal, preview, progress: (n) => { base = n; report(n); } };
  const props = await buildProps(studio, doc.plan, ctx);

  const bundled = await bundle({ entryPoint: path.join(root, "src/video/index.ts"), publicDir: pub });
  const comp = await selectComposition({ serveUrl: bundled, id, inputProps: props, browserExecutable: process.env.CHROME_PATH || null });
  const sec = comp.durationInFrames / comp.fps;
  if (sec > MAX_SEC + 1) throw new Error(`Vidéo trop longue (${sec.toFixed(0)} s, maximum ${MAX_SEC} s).`);
  console.log(`${id} ${comp.width}x${comp.height}, ${sec.toFixed(1)} s${preview ? " (aperçu basse définition)" : ""}`);
  const out = path.join(root, "out", `${render.id}.mp4`);
  let last = 0;
  await renderMedia({
    composition: comp, serveUrl: bundled, codec: "h264", audioCodec: "aac", crf: preview ? 30 : 20, outputLocation: out, inputProps: props,
    scale: preview ? 0.5 : 1, browserExecutable: process.env.CHROME_PATH || null,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 100);
      if (p >= last + 10) { last = p; console.log(`Rendu ${p} %`); update({ progress: Math.min(95, Math.round(base + (p * (100 - base)) / 100)) }).catch(() => {}); }
    },
  });
  const dest = `${project.user_id}/${project.id}/renders/${render.id}.mp4`;
  const size = await upload(dest, fs.readFileSync(out));
  if (ctx.debugFile && fs.existsSync(ctx.debugFile)) await upload(dest.replace(/\.mp4$/, "-controle.mp4"), fs.readFileSync(ctx.debugFile)).catch((e) => console.log(`Vues de contrôle non envoyées : ${e.message}`));
  await update({ status: "done", progress: 100, output_path: dest });
  console.log(`OK : ${dest} (${(size / 1e6).toFixed(1)} Mo)`);
}
