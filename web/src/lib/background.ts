import { z } from "zod";
import {
  HEX_RE, MIN_CONTRAST, bestTextColor, colorName, contrast, hexToRgb, hsl, isHex, isLight,
  legacyBackground, minContrast, shade, tint, type BackgroundT,
} from "./color";
import type { PaletteT } from "./palette";

// Fond des VIDÉOS produites. Sans rapport avec le thème du site.

const Hex = z.string().trim().regex(HEX_RE, "Couleur invalide : utilisez le format #RRGGBB.");

/** Forme d'un fond, sans le contrôle de contraste (utilisé pour lire ce qu'envoie le navigateur). */
export const BackgroundInput = z.object({
  mode: z.enum(["solid", "gradient", "radial"]),
  colors: z.array(Hex).min(1, "Choisissez au moins une couleur.").max(3, "3 couleurs au maximum."),
  angle: z.number().min(0).max(360).default(135),
  textColor: Hex,
  rationale: z.string().max(300).default(""),
});
export type BackgroundInputT = z.infer<typeof BackgroundInput>;

/** Fond enregistré : forme + contraste du texte ≥ 4.5:1 sur chaque couleur. */
export const Background = BackgroundInput.superRefine((bg, ctx) => {
  if (!bg.colors.every(isHex) || !isHex(bg.textColor)) return; // déjà signalé par la forme
  if (bg.mode !== "solid" && bg.colors.length < 2)
    ctx.addIssue({ code: "custom", message: "Un dégradé demande au moins 2 couleurs." });
  const c = minContrast(bg.textColor, bg.colors);
  if (c < MIN_CONTRAST)
    ctx.addIssue({ code: "custom", message: `Contraste du texte insuffisant (${c.toFixed(2)}:1, minimum ${MIN_CONTRAST}:1).` });
});

export const LEGACY_BACKGROUND: BackgroundT = legacyBackground();

/**
 * Contrôle serveur d'un fond : couleurs hex valides, contraste WCAG.
 * Si le texte n'est pas lisible, il est remplacé par blanc ou presque noir ;
 * si aucun des deux ne l'est, le fond est refusé avec un message clair.
 */
export function sanitizeBackground(input: unknown): { background: BackgroundT; notes: string[] } {
  const r = BackgroundInput.safeParse(input);
  if (!r.success) throw new Error(`Fond invalide : ${r.error.issues[0]?.message ?? "données incorrectes"}`);
  const notes: string[] = [];
  const bg: BackgroundT = {
    ...r.data,
    colors: r.data.colors.map((c) => c.toLowerCase()),
    textColor: r.data.textColor.toLowerCase(),
    angle: Math.round(r.data.angle),
    rationale: r.data.rationale.trim(),
  };
  if (bg.mode === "solid") bg.colors = bg.colors.slice(0, 1);
  else if (bg.colors.length < 2) throw new Error("Fond invalide : un dégradé demande au moins 2 couleurs.");

  const current = minContrast(bg.textColor, bg.colors);
  if (current < MIN_CONTRAST) {
    const best = bestTextColor(bg.colors);
    if (!best) {
      throw new Error(`Fond refusé : aucun texte n'y serait lisible (contraste < ${MIN_CONTRAST}:1 avec le blanc comme avec le noir). `
        + "Utilisez des couleurs toutes claires ou toutes foncées.");
    }
    notes.push(`Couleur du texte corrigée en ${best === "#ffffff" ? "blanc" : "presque noir"} (contraste ${current.toFixed(2)}:1 trop faible).`);
    bg.textColor = best;
  }
  return { background: Background.parse(bg), notes };
}

// ---------- Candidats dérivés des palettes réelles ----------

export type Candidate = BackgroundT & { id: string; label: string; source: "marque" | "logo" | "captures" | "neutre"; light: boolean };

const dist = (a: string, b: string) => { const [r1, g1, b1] = hexToRgb(a), [r2, g2, b2] = hexToRgb(b); return Math.hypot(r1 - r2, g1 - g2, b1 - b2); };

/** Couleurs pondérées de plusieurs palettes, regroupées si proches. */
function aggregate(palettes: PaletteT[]): { hex: string; weight: number }[] {
  const out: { hex: string; weight: number }[] = [];
  for (const p of palettes) for (const c of p.colors) {
    const w = c.share / palettes.length;
    const near = out.find((o) => dist(o.hex, c.hex) < 40);
    if (near) near.weight += w; else out.push({ hex: c.hex, weight: w });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/** Couleur dominante des écrans (pour éviter un fond qui se confond avec eux). */
export const screensDominant = (palettes: PaletteT[]) => aggregate(palettes)[0]?.hex ?? null;

/** Un fond est « trop proche des écrans » si son contraste avec leur couleur dominante est très faible. */
export const tooCloseToScreens = (colors: string[], dominant: string | null) =>
  !!dominant && colors.every((c) => contrast(c, dominant) < 1.15);

export function backgroundCandidates(input: {
  screens: PaletteT[]; logos?: PaletteT[]; brand?: { primary?: string | null; secondary?: string | null };
}): Candidate[] {
  const out: Candidate[] = [];
  const dominant = screensDominant(input.screens);

  const add = (source: Candidate["source"], label: string, mode: Candidate["mode"], colors: string[], angle = 135) => {
    let cols = colors.map((c) => c.toLowerCase());
    let text = bestTextColor(cols);
    // Dégradé à mi-teinte : on l'assombrit un peu jusqu'à ce que le blanc soit lisible.
    for (let k = 0.15; !text && k <= 0.45; k += 0.15) { cols = colors.map((c) => shade(c, k)); text = bestTextColor(cols); }
    if (!text) return;
    if (source !== "marque" && label !== LEGACY_LABEL && tooCloseToScreens(cols, dominant)) return;
    if (out.some((o) => o.mode === mode && o.colors.length === cols.length && o.colors.every((c, i) => dist(c, cols[i]) < 30))) return;
    out.push({ id: "", label, source, mode, colors: cols, angle, textColor: text, rationale: label, light: isLight(cols) });
  };

  // 1. Couleurs de marque (prioritaires)
  const p = input.brand?.primary, s = input.brand?.secondary;
  if (isHex(p)) {
    const second = isHex(s) ? s : shade(p, 0.55);
    add("marque", `Couleur de marque unie (${colorName(p)})`, "solid", [p]);
    add("marque", "Couleurs de marque, en dégradé", "gradient", [p, second], 135);
    add("marque", `Marque, version nuit (${colorName(shade(p, 0.7))})`, "radial", [shade(p, 0.55), shade(p, 0.85)]);
    add("marque", `Marque, version claire (${colorName(tint(p, 0.88))})`, "solid", [tint(p, 0.88)]);
  }

  // 2. Couleurs vives du logo
  for (const c of aggregate(input.logos ?? []).filter((c) => isAccent(c.hex)).slice(0, 2))
    add("logo", `Couleur du logo (${colorName(c.hex)})`, "gradient", [c.hex, shade(c.hex, 0.4)], 135);

  // 3. Couleurs d'accent des captures (teintes saturées les plus présentes)
  const agg = aggregate(input.screens);
  for (const a of agg.filter((c) => isAccent(c.hex)).slice(0, 3)) {
    add("captures", `${cap(colorName(tint(a.hex, 0.82)))}, tiré des captures`, "solid", [tint(a.hex, 0.82)]);
    add("captures", `${cap(colorName(shade(a.hex, 0.7)))}, tiré des captures`, "gradient", [shade(a.hex, 0.6), shade(a.hex, 0.82)], 160);
    add("captures", `${cap(colorName(a.hex))} vif, tiré des captures`, "gradient", [a.hex, shade(a.hex, 0.35)], 135);
  }

  // 4. Neutres dérivés de la couleur dominante des captures
  if (dominant) {
    add("neutre", `${cap(colorName(tint(dominant, 0.9)))}, neutre`, "solid", [tint(dominant, 0.9)]);
    add("neutre", `${cap(colorName(shade(dominant, 0.85)))}, neutre`, "radial", [shade(dominant, 0.7), shade(dominant, 0.88)]);
  }

  // 5. Toujours disponible : l'ancien fond
  add("neutre", LEGACY_LABEL, LEGACY_BACKGROUND.mode, LEGACY_BACKGROUND.colors);

  return out.slice(0, 12).map((c, i) => ({ ...c, id: `c${i + 1}` }));
}

/** Couleur vive : assez saturée, ni presque blanche ni presque noire. */
const isAccent = (hex: string) => { const { s, l } = hsl(hex); return s >= 0.25 && l >= 0.12 && l <= 0.88; };
const LEGACY_LABEL = "Fond d'origine DoneStudio-AI";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Applique le choix de l'IA en respectant la priorité des couleurs de marque. */
export function pickCandidate(cands: Candidate[], number: number, rationale: string, warnings: string[]): BackgroundT {
  let c = cands[number - 1];
  if (!c) { c = cands[0]; warnings.push(`Fond : l'IA a désigné un candidat inexistant (n°${number}), premier candidat retenu.`); }
  const brand = cands.filter((x) => x.source === "marque");
  if (brand.length && c.source !== "marque") {
    warnings.push("Fond : vos couleurs de marque sont prioritaires, le choix de l'IA a été remplacé.");
    c = brand[0];
    rationale = c.label;
  }
  const { background } = sanitizeBackground({ ...c, rationale: (rationale || c.label).slice(0, 300) });
  return background;
}

export const sameBackground = (a: BackgroundT, b: BackgroundT) =>
  a.mode === b.mode && a.colors.length === b.colors.length && a.colors.every((c, i) => c === b.colors[i]);
