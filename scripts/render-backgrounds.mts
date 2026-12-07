// Rendu de contrôle : 3 vidéos (fond clair, sombre, coloré) puis vérification de la lisibilité
// du texte sur les images réellement produites (pixels mesurés avec ffmpeg).
// Lancer : web/node_modules/.bin/tsx scripts/render-backgrounds.mts   (CHROME_PATH facultatif)
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { extractPalette } from "../web/src/lib/palette";
import { backgroundCandidates } from "../web/src/lib/background";
import { contrast, hsl, rgbToHex, MIN_CONTRAST } from "./../src/schemas/color";
import { Storyboard } from "../src/schemas/storyboard";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");
fs.mkdirSync(out, { recursive: true });
const chrome = process.env.CHROME_PATH || "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell";

// 1. Fonds tirés de palettes réelles : captures d'exemple (clair, sombre) et image rouge de test (coloré).
const read = (p: string) => new Uint8Array(fs.readFileSync(path.join(root, p)));
const samplePal = await Promise.all(["public/samples/ecran1.png", "public/samples/ecran2.png", "public/samples/ecran3.png"].map((p) => extractPalette(read(p))));
const redPal = await extractPalette(read("web/tests/fixtures/rouge.jpg"));
const sampleC = backgroundCandidates({ screens: samplePal });
const redC = backgroundCandidates({ screens: [redPal] });
const light = sampleC.find((c) => c.light)!;
const dark = sampleC.find((c) => !c.light && c.mode === "gradient") ?? sampleC.find((c) => !c.light)!;
const colored = redC.find((c) => c.label.includes("vif")) ?? redC.find((c) => hsl(c.colors[0]).s > 0.5)!;

const base = JSON.parse(fs.readFileSync(path.join(root, "src/video/sample-storyboard.json"), "utf8"));
const cases = [
  { name: "clair", bg: light }, { name: "sombre", bg: dark }, { name: "colore", bg: colored },
].map(({ name, bg }) => ({
  name, bg,
  sb: Storyboard.parse({
    ...base, projectName: `Fond ${name}`, targetDurationSec: 6,
    background: { mode: bg.mode, colors: bg.colors, angle: bg.angle, textColor: bg.textColor, rationale: bg.label },
    sequences: [
      { ...base.sequences[2], id: "s1", durationSec: 3, title: "Votre progression", caption: "Suivez vos résultats en un coup d'œil" },
      { ...base.sequences[0], id: "s2", durationSec: 3, title: "Bienvenue", caption: "Un accueil simple et clair" },
    ],
  }),
}));

const bundled = await bundle({ entryPoint: path.join(root, "src/video/index.ts") });
const W = 1920, H = 1080;
const frameAt = (file: string, t: number) =>
  execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: W * H * 4 });
const px = (buf: Buffer, x: number, y: number) => { const i = (y * W + x) * 3; return [buf[i], buf[i + 1], buf[i + 2]] as const; };

let allOk = true;
const report: string[] = [];
for (const c of cases) {
  const file = path.join(out, `fond-${c.name}.mp4`);
  const comp = await selectComposition({ serveUrl: bundled, id: "DemoVideo", inputProps: c.sb, browserExecutable: chrome });
  await renderMedia({
    composition: comp, serveUrl: bundled, codec: "h264", outputLocation: file, inputProps: c.sb,
    browserExecutable: chrome, chromiumOptions: { args: ["--no-sandbox"] },
  });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "2.2", "-i", file, "-frames:v", "1", path.join(out, `fond-${c.name}.png`)]);

  // 2. Mesure sur l'image à 2,2 s (titre en place).
  const f = frameAt(file, 2.2);
  const [tr, tg, tb] = [1, 3, 5].map((i) => parseInt(c.sb.background!.textColor.slice(i, i + 2), 16));
  // Pixels de fond purs : marge gauche (x < 120) et bande haute, hors texte et téléphone.
  const bgPx: string[] = [];
  for (let y = 10; y < H; y += 30) for (const x of [20, 60, 100]) bgPx.push(rgbToHex(...px(f, x, y)));
  for (let x = 10; x < 1000; x += 40) bgPx.push(rgbToHex(...px(f, x, 12)));
  // Pixels de texte : zone du titre, couleur proche de textColor (rendu réel, après compression H.264).
  let n = 0, r = 0, g = 0, b = 0;
  for (let y = 150; y < 930; y++) for (let x = 140; x < 1000; x++) {
    const [pr, pg, pb] = px(f, x, y);
    if (Math.hypot(pr - tr, pg - tg, pb - tb) < 40) { n++; r += pr; g += pg; b += pb; }
  }
  const measuredText = n ? rgbToHex(r / n, g / n, b / n) : "#808080";
  const worst = Math.min(...bgPx.map((p) => contrast(measuredText, p)));
  const pass = n > 3000 && worst >= MIN_CONTRAST;
  allOk &&= pass;
  report.push(`${pass ? "OK   " : "ÉCHEC"} ${c.name.padEnd(6)} ${c.bg.label} [${c.bg.mode} ${c.bg.colors.join(" → ")}] texte ${c.sb.background!.textColor}`
    + ` | mesuré : ${n} px de texte ${measuredText}, contraste minimal ${worst.toFixed(2)}:1`);
  execFileSync("node", [path.join(root, "scripts/check-video.mjs"), file, "6"], { stdio: "inherit" });
}

// Planche des 3 images pour contrôle visuel.
execFileSync("ffmpeg", ["-v", "error", "-y", ...cases.flatMap((c) => ["-i", path.join(out, `fond-${c.name}.png`)]),
  "-filter_complex", "[0][1][2]vstack=inputs=3,scale=960:-1", path.join(out, "fonds-planche.png")]);
console.log(report.join("\n"));
process.exit(allOk ? 0 : 1);
