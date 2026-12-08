// Décors ORIGINAUX pour le studio « Vidéo créateur » (aucune photo internet, aucune marque).
// Dessinés en SVG puis convertis en JPEG 1920×1920 (recadrés ensuite selon le format).
// Usage : node scripts/creator-backgrounds.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(path.resolve(import.meta.dirname, "../web/package.json"));
const sharp = require("sharp");
const OUT = path.resolve(import.meta.dirname, "../web/public/decors");

const S = 1920;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const bokeh = (n, colors, rmin, rmax, op) => Array.from({ length: n }, () =>
  `<circle cx="${(rnd() * S).toFixed(0)}" cy="${(rnd() * S).toFixed(0)}" r="${(rmin + rnd() * (rmax - rmin)).toFixed(0)}" fill="${colors[Math.floor(rnd() * colors.length)]}" opacity="${(op * (0.4 + rnd() * 0.6)).toFixed(2)}" filter="url(#b)"/>`).join("");

export const DECORS = [
  { id: "bureau-bleu", title: "Bureau bleu", svg: () => `
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d1b4f"/><stop offset="1" stop-color="#2938e3"/></linearGradient>
    <filter id="b"><feGaussianBlur stdDeviation="30"/></filter></defs>
    <rect width="${S}" height="${S}" fill="url(#g)"/>
    ${Array.from({ length: 6 }, (_, i) => `<rect x="${160 + i * 280}" y="300" width="200" height="${900 + (i % 3) * 120}" rx="18" fill="#ffffff" opacity="0.06" filter="url(#b)"/>`).join("")}
    ${bokeh(26, ["#9fb4ff", "#ffffff", "#ffb01f"], 30, 110, 0.35)}` },
  { id: "coucher-soleil", title: "Coucher de soleil", svg: () => `
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1055"/><stop offset=".55" stop-color="#d53369"/><stop offset="1" stop-color="#ffb01f"/></linearGradient>
    <filter id="b"><feGaussianBlur stdDeviation="40"/></filter></defs>
    <rect width="${S}" height="${S}" fill="url(#g)"/><circle cx="${S / 2}" cy="${S * 0.72}" r="330" fill="#ffd27a" opacity=".7" filter="url(#b)"/>
    ${bokeh(18, ["#ffd27a", "#ff7aa2"], 40, 120, 0.3)}` },
  { id: "studio-sombre", title: "Studio sombre", svg: () => `
    <defs><radialGradient id="g" cx=".5" cy=".42" r=".7"><stop offset="0" stop-color="#3a3f58"/><stop offset="1" stop-color="#07080f"/></radialGradient>
    <filter id="b"><feGaussianBlur stdDeviation="50"/></filter></defs>
    <rect width="${S}" height="${S}" fill="url(#g)"/><ellipse cx="${S / 2}" cy="${S * 0.4}" rx="700" ry="520" fill="#6c7bff" opacity=".12" filter="url(#b)"/>` },
  { id: "pastel", title: "Pastel doux", svg: () => `
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde2e4"/><stop offset=".5" stop-color="#e2ece9"/><stop offset="1" stop-color="#cddafd"/></linearGradient>
    <filter id="b"><feGaussianBlur stdDeviation="60"/></filter></defs>
    <rect width="${S}" height="${S}" fill="url(#g)"/>${bokeh(10, ["#ffffff", "#ffc8dd", "#bde0fe"], 160, 320, 0.6)}` },
  { id: "nature", title: "Vert nature", svg: () => `
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9f2c7"/><stop offset=".5" stop-color="#3a7d44"/><stop offset="1" stop-color="#14361c"/></linearGradient>
    <filter id="b"><feGaussianBlur stdDeviation="45"/></filter></defs>
    <rect width="${S}" height="${S}" fill="url(#g)"/>${bokeh(30, ["#e9ffb5", "#8bd17c", "#ffffff"], 40, 140, 0.35)}` },
  { id: "neon", title: "Néon", svg: () => `
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a0221"/><stop offset="1" stop-color="#1b0b3a"/></linearGradient>
    <filter id="b"><feGaussianBlur stdDeviation="22"/></filter></defs>
    <rect width="${S}" height="${S}" fill="url(#g)"/>
    <rect x="260" y="380" width="1400" height="980" rx="60" fill="none" stroke="#ff3df2" stroke-width="22" opacity=".8" filter="url(#b)"/>
    <rect x="360" y="480" width="1200" height="780" rx="50" fill="none" stroke="#00d0ff" stroke-width="14" opacity=".7" filter="url(#b)"/>
    ${bokeh(14, ["#ff3df2", "#00d0ff"], 20, 70, 0.35)}` },
];

if (path.resolve(process.argv[1] ?? "") === path.resolve(import.meta.filename)) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const d of DECORS) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">${d.svg()}</svg>`;
    await sharp(Buffer.from(svg)).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(OUT, `${d.id}.jpg`));
    await sharp(Buffer.from(svg)).resize(240, 240).webp({ quality: 70 }).toFile(path.join(OUT, `${d.id}-mini.webp`));
    console.log(d.id, (fs.statSync(path.join(OUT, `${d.id}.jpg`)).size / 1024).toFixed(0), "Ko");
  }
  fs.writeFileSync(path.join(OUT, "library.json"), JSON.stringify(DECORS.map(({ id, title }) => ({ id, title })), null, 2) + "\n");
}
