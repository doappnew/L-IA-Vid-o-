// Contrôle au pixel du cadrage : rend des images de test (capture unie verte sur fond bleu uni),
// mesure l'écran, la bordure et la position du téléphone, et échoue si un écart dépasse 2 px.
// Usage : node scripts/check-layout.mjs [formes, ex. 750x1500,1080x1921]
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path"; import fs from "node:fs"; import zlib from "node:zlib";

const TOL = 2;
/** Valeurs attendues, recalculées ici à partir du cahier des charges (indépendamment du moteur). */
export function expected(w, h, side) {
  const a = w / h;
  let sh = 1010, sw = 1010 * a;
  if (sw > 640) { sw = 640; sh = 640 / a; }
  const fw = sw + 48, fh = sh + 48;
  return { screenW: sw, screenH: sh, frameW: fw, frameH: fh, border: 24, top: (1080 - fh) / 2, centerX: { right: 1400, left: 520, center: 960 }[side] };
}

/** Décodeur PNG minimal (8 bits, RGB/RGBA, non entrelacé). */
function decodePng(buf) {
  let o = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString("ascii", o + 4, o + 8), data = buf.subarray(o + 8, o + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    if (type === "IDAT") idat.push(data);
    o += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = v & 255;
    }
  }
  return { w, h, at: (x, y) => { const i = y * stride + x * bpp; return [px[i], px[i + 1], px[i + 2]]; } };
}
const isGreen = ([r, g, b]) => g > 170 && r < 110 && b < 110;
const isFrame = ([r, g, b]) => Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b)) < 45; // métal gris ou noir

/** Mesure sur la ligne et la colonne qui passent par le centre de l'écran. */
export function measure(img, cx) {
  const y = Math.round(img.h / 2);
  let gx0 = -1, gx1 = -1;
  for (let x = 0; x < img.w; x++) if (isGreen(img.at(x, y))) { if (gx0 < 0) gx0 = x; gx1 = x; }
  if (gx0 < 0) throw new Error("écran introuvable");
  let fx0 = gx0; while (fx0 > 0 && isFrame(img.at(fx0 - 1, y))) fx0--;
  let fx1 = gx1; while (fx1 < img.w - 1 && isFrame(img.at(fx1 + 1, y))) fx1++;
  const x = Math.round((gx0 + gx1) / 2);
  let gy0 = -1, gy1 = -1;
  for (let yy = 0; yy < img.h; yy++) if (isGreen(img.at(x, yy))) { if (gy0 < 0) gy0 = yy; gy1 = yy; }
  let fy0 = gy0; while (fy0 > 0 && isFrame(img.at(x, fy0 - 1))) fy0--;
  let fy1 = gy1; while (fy1 < img.h - 1 && isFrame(img.at(x, fy1 + 1))) fy1++;
  return { screenW: gx1 - gx0 + 1, screenH: gy1 - gy0 + 1, frameW: fx1 - fx0 + 1, frameH: fy1 - fy0 + 1,
    border: Math.round(((gx0 - fx0) + (fx1 - gx1) + (gy0 - fy0) + (fy1 - gy1)) / 4), top: fy0, bottom: img.h - 1 - fy1, centerX: (fx0 + fx1 + 1) / 2 };
}

export async function checkLayout(shapes, sides = ["right", "left", "center"], workDir) {
  const root = path.resolve(import.meta.dirname, "..");
  const pub = path.join(workDir, "pub"); fs.mkdirSync(pub, { recursive: true });
  // Captures de test : PNG vert uni de la taille demandée (sans dépendance).
  for (const s of shapes) {
    const [w, h] = s.split("x").map(Number), row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => (i % 3 === 1 ? 255 : 0))]);
    const raw = Buffer.concat(Array.from({ length: h }, () => row));
    const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, "ascii"); d.copy(b, 8); b.writeInt32BE(crc(Buffer.concat([Buffer.from(t), d])), 8 + d.length); return b; };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    fs.writeFileSync(path.join(pub, `${s}.png`), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
  }
  const serveUrl = await bundle({ entryPoint: path.join(root, "src/video/index.ts"), publicDir: pub });
  const results = [];
  for (const s of shapes) for (const side of sides) {
    const [w, h] = s.split("x").map(Number);
    const props = { projectName: "Contrôle", fps: 30, width: 1920, height: 1080, targetDurationSec: 4, brand: { primary: "#FFFFFF", secondary: "#000000" },
      background: { mode: "solid", colors: ["#0050FF"], angle: 135, textColor: "#FFFFFF", rationale: "" },
      sequences: [{ id: "c", durationSec: 4, title: " ", animation: "none", transition: "none", layout: side, media: { type: "image", src: `${s}.png`, width: w, height: h } }] };
    const comp = await selectComposition({ serveUrl, id: "DemoVideo", inputProps: props, browserExecutable: process.env.CHROME_PATH || null });
    const out = path.join(workDir, `mesure-${s}-${side}.png`);
    await renderStill({ composition: comp, serveUrl, inputProps: props, frame: 90, output: out, imageFormat: "png", browserExecutable: process.env.CHROME_PATH || null });
    const m = measure(decodePng(fs.readFileSync(out))), e = expected(w, h, side);
    const diffs = Object.keys(e).map((k) => [k, m[k], e[k], Math.abs(m[k] - e[k])]);
    results.push({ shape: s, side, ok: diffs.every((d) => d[3] <= TOL), diffs, bottom: m.bottom });
  }
  return results;
}

function crc(buf) { let c, t = crc.t; if (!t) { t = crc.t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } } c = -1; for (const b of buf) c = t[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) | 0; }

export function report(results) {
  const nom = { right: "droite", left: "gauche", center: "centre" };
  return results.map((r) => `${r.ok ? "OK   " : "ÉCHEC"} capture ${r.shape}, téléphone ${nom[r.side]} : ` +
    r.diffs.map(([k, m, e]) => `${k} ${Math.round(m * 10) / 10} (attendu ${Math.round(e * 10) / 10})`).join(" · ") + ` · marge bas ${r.bottom}`).join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const shapes = (process.argv[2] || "900x2000,750x1500,1080x1921,1170x2532,1280x800,1000x1000").split(",");
  const dir = path.resolve(import.meta.dirname, "..", "out", "controle-cadrage");
  const res = await checkLayout(shapes, ["right", "left", "center"], dir);
  console.log(report(res));
  if (res.some((r) => !r.ok)) { console.error("Cadrage hors tolérance (2 px)."); process.exit(1); }
}
