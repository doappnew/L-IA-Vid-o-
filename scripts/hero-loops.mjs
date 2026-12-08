// Génère les vidéos de fond (boucles de 6 s, 720×1280, muettes) et les images de repli des cartes d'accueil.
// Visuels originaux (src/video/hero/CardLoops.tsx). Sortie : web/public/hero/cards/{studio}.mp4 et .webp
// Usage : node scripts/hero-loops.mjs   (CHROME_PATH facultatif)
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "web", "public", "hero", "cards");
const sharp = createRequire(path.join(root, "web", "package.json"))("sharp");
const FFMPEG = createRequire(import.meta.url)("ffmpeg-static");
const ids = ["demo", "creator", "product_ad", "app_ad", "birthday", "music_clip"];
const only = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const served = await bundle({ entryPoint: path.join(root, "src/video/hero/CardLoops.tsx") });
const browserExecutable = process.env.CHROME_PATH || null;
for (const id of ids) {
  if (only && only !== id) continue;
  const comp = await selectComposition({ serveUrl: served, id: `card-${id.replace("_", "-")}`, browserExecutable });
  const raw = path.join(root, "out", `card-${id}.mp4`);
  await renderMedia({ composition: comp, serveUrl: served, codec: "h264", muted: true, crf: 18, outputLocation: raw, browserExecutable });
  // Réencodage léger (< 3 Mo), démarrage rapide, sans piste son.
  const mp4 = path.join(out, `${id}.mp4`);
  const r = spawnSync(FFMPEG, ["-y", "-v", "error", "-i", raw, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
  if (r.status !== 0) throw new Error(String(r.stderr));
  const png = path.join(root, "out", `card-${id}.png`);
  await renderStill({ composition: comp, serveUrl: served, frame: 0, output: png, browserExecutable });
  await sharp(png).webp({ quality: 72 }).toFile(path.join(out, `${id}.webp`));
  console.log(id, `${(fs.statSync(mp4).size / 1e6).toFixed(2)} Mo`, `${(fs.statSync(path.join(out, `${id}.webp`)).size / 1024).toFixed(0)} Ko`);
}
