import sharp from "sharp";
import { z } from "zod";
import { HEX_RE, luminanceRgb, rgbToHex } from "./color";

// Palette dominante d'une image, calculée sur ses pixels réels (côté serveur).
export const Palette = z.object({
  version: z.literal(1),
  colors: z.array(z.object({ hex: z.string().regex(HEX_RE), share: z.number().min(0).max(1) })).min(1),
  luminance: z.number().min(0).max(1), // luminance relative moyenne (WCAG) des pixels
});
export type PaletteT = z.infer<typeof Palette>;

const MERGE_DIST = 48; // distance RVB sous laquelle deux teintes sont regroupées
const MAX_COLORS = 6;

/**
 * 1. Réduction à 96 px max (assez pour la couleur, rapide).
 * 2. Comptage des pixels par cases de couleur (16 niveaux par canal).
 * 3. Regroupement des cases voisines, des plus fréquentes aux plus rares.
 */
export async function extractPalette(bytes: Uint8Array): Promise<PaletteT> {
  const { data } = await sharp(bytes)
    .rotate()
    .resize(96, 96, { fit: "inside" })
    .flatten({ background: "#ffffff" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const n = data.length / 3;
  if (!n) throw new Error("Image vide.");
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let lum = 0;
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    lum += luminanceRgb(r, g, b);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const k = buckets.get(key);
    if (k) { k.n++; k.r += r; k.g += g; k.b += b; } else buckets.set(key, { n: 1, r, g, b });
  }

  const clusters: { n: number; r: number; g: number; b: number }[] = [];
  for (const k of [...buckets.values()].sort((a, b) => b.n - a.n)) {
    const [r, g, b] = [k.r / k.n, k.g / k.n, k.b / k.n];
    const near = clusters.find((c) => Math.hypot(c.r / c.n - r, c.g / c.n - g, c.b / c.n - b) < MERGE_DIST);
    if (near) { near.n += k.n; near.r += k.r; near.g += k.g; near.b += k.b; }
    else clusters.push({ ...k });
  }
  const colors = clusters.sort((a, b) => b.n - a.n)
    .filter((c, i) => i === 0 || c.n / n >= 0.02)
    .slice(0, MAX_COLORS)
    .map((c) => ({ hex: rgbToHex(c.r / c.n, c.g / c.n, c.b / c.n), share: Math.round((c.n / n) * 1000) / 1000 }));
  return { version: 1, colors, luminance: Math.round((lum / n) * 1000) / 1000 };
}
