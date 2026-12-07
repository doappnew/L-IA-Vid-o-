// Outils de couleur partagés par le site et le moteur vidéo.
// Ce fichier existe à l'identique dans src/schemas/color.ts et web/src/lib/color.ts
// (un test vérifie qu'ils restent identiques). Aucune dépendance.

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;
export const WHITE = "#ffffff";
export const INK = "#0f172a"; // presque noir
export const MIN_CONTRAST = 4.5; // WCAG AA, texte normal

export type BackgroundMode = "solid" | "gradient" | "radial";
export type BackgroundT = {
  mode: BackgroundMode;
  colors: string[]; // 1 à 3 couleurs #rrggbb
  angle: number; // degrés, utilisé par "gradient"
  textColor: string;
  rationale: string;
};

export const isHex = (s: unknown): s is string => typeof s === "string" && HEX_RE.test(s);

export function hexToRgb(hex: string): [number, number, number] {
  if (!isHex(hex)) throw new Error(`Couleur invalide : ${String(hex).slice(0, 20)}`);
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };

/** Luminance relative WCAG 2.x (0 = noir, 1 = blanc). */
export function luminanceRgb(r: number, g: number, b: number): number {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export const luminance = (hex: string) => luminanceRgb(...hexToRgb(hex));

/** Rapport de contraste WCAG entre deux couleurs (1 à 21). */
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Contraste le plus faible entre le texte et chacune des couleurs du fond. */
export const minContrast = (text: string, colors: string[]) => Math.min(...colors.map((c) => contrast(text, c)));

/** Blanc ou presque noir, selon ce qui est lisible sur toutes les couleurs ; null si aucun ne l'est. */
export function bestTextColor(colors: string[]): string | null {
  const w = minContrast(WHITE, colors), k = minContrast(INK, colors);
  const best = w >= k ? WHITE : INK;
  return Math.max(w, k) >= MIN_CONTRAST ? best : null;
}

/** Mélange : t = part de b (0 à 1). */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a), [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}
export const tint = (c: string, t: number) => mix(c, WHITE, t);
export const shade = (c: string, t: number) => mix(c, "#000000", t);

export const meanLuminance = (colors: string[]) => colors.reduce((s, c) => s + luminance(c), 0) / colors.length;

/** Fond clair : un texte presque noir y contraste mieux que le blanc. */
export function isLight(colors: string[]): boolean {
  const L = meanLuminance(colors);
  return (L + 0.05) / (luminance(INK) + 0.05) > 1.05 / (L + 0.05);
}

export function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}

/** Nom lisible d'une couleur, en français (« bleu nuit », « vert clair », « blanc cassé »…). */
export function colorName(hex: string): string {
  const { h, s, l } = hsl(hex);
  if (s < 0.12 || (l > 0.94 && s < 0.5)) {
    if (l > 0.9) return "blanc cassé";
    if (l > 0.7) return "gris clair";
    if (l < 0.12) return "noir";
    if (l < 0.3) return "gris anthracite";
    return "gris";
  }
  const base = h < 15 || h >= 345 ? "rouge" : h < 40 ? "orange" : h < 65 ? "jaune" : h < 160 ? "vert"
    : h < 195 ? "turquoise" : h < 240 ? "bleu" : h < 290 ? "violet" : "rose";
  if (l > 0.78) return base === "bleu" ? "bleu ciel" : `${base} clair`;
  if (l < 0.22) return base === "bleu" ? "bleu nuit" : `${base} foncé`;
  return base;
}

/** Valeur CSS du fond. */
export function cssBackground(bg: Pick<BackgroundT, "mode" | "colors" | "angle">): string {
  const c = bg.colors;
  if (bg.mode === "solid" || c.length === 1) return c[0];
  if (bg.mode === "gradient") return `linear-gradient(${bg.angle}deg, ${c.join(", ")})`;
  return c.length === 2
    ? `radial-gradient(circle at 20% 10%, ${c[0]}, ${c[1]} 60%)`
    : `radial-gradient(circle at 20% 10%, ${c[0]}, ${c[1]} 35%, ${c[2]} 70%)`;
}

export const DEFAULT_BRAND = { primary: "#6c5ce7", secondary: "#0b0f1a" };

/** L'ancien fond codé en dur (couleur principale à 33 % sur le fond sombre), pour les storyboards sans « background ». */
export function legacyBackground(brand: { primary: string; secondary: string } = DEFAULT_BRAND): BackgroundT {
  const p = isHex(brand.primary) ? brand.primary.toLowerCase() : DEFAULT_BRAND.primary;
  const s = isHex(brand.secondary) ? brand.secondary.toLowerCase() : DEFAULT_BRAND.secondary;
  const colors = [shade(p, 1 - 0x55 / 255), s];
  return { mode: "radial", colors, angle: 135, textColor: bestTextColor(colors) ?? WHITE, rationale: "Fond d'origine de DoneStudio-AI." };
}

/**
 * Habillage du cadre du smartphone selon le fond : sur fond sombre, un liseré clair
 * le détache ; sur fond clair, une ombre portée et un contour foncé discrets.
 */
export function frameStyle(colors: string[]) {
  const light = isLight(colors);
  return light
    ? { light, shadow: "0 30px 90px rgba(15,23,42,.30), 0 0 0 2px rgba(15,23,42,.22)", glare: "rgba(15,23,42,.10)" }
    : { light, shadow: "0 40px 120px rgba(0,0,0,.60), 0 0 0 3px rgba(255,255,255,.24)", glare: "rgba(255,255,255,.06)" };
}

/** Couleur de la barre d'accent : la couleur de marque si elle se voit sur le fond (≥ 3:1), sinon la couleur du texte. */
export function accentColor(brandPrimary: string, bg: Pick<BackgroundT, "colors" | "textColor">): string {
  return isHex(brandPrimary) && minContrast(brandPrimary, bg.colors) >= 3 ? brandPrimary : bg.textColor;
}
