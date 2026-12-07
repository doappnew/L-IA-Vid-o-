import { z } from "zod";
import { HEX_RE, MIN_CONTRAST, minContrast, legacyBackground, type BackgroundT } from "./color";

// Source unique de vérité : les agents IA produisent ce JSON,
// l'utilisateur le modifie, Remotion le rend.
export const Highlight = z.object({
  x: z.number().min(0).max(1), // fractions de l'image (0 à 1)
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  label: z.string().optional(),
});

export const Sequence = z.object({
  id: z.string(),
  durationSec: z.number().positive(),
  media: z.object({
    type: z.enum(["image", "video"]),
    src: z.string(), // chemin dans public/ ou URL signée
    // Taille réelle de la capture (pixels) : le cadre du téléphone en prend les proportions.
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
  }),
  title: z.string().max(80),
  caption: z.string().max(160).optional(),
  narration: z.string().optional(),
  animation: z.enum(["none", "zoom-in", "zoom-out", "pan-up"]).default("zoom-in"),
  transition: z.enum(["none", "fade", "slide"]).default("fade"),
  highlight: Highlight.optional(),
  // Voix off de la scène (fichier dans public/) et sous-titres calés sur sa durée réelle.
  audio: z.object({ src: z.string(), durationSec: z.number().positive() }).optional(),
  subtitles: z.array(z.object({ start: z.number().min(0), end: z.number().min(0), text: z.string() })).optional(),
  // Côté du téléphone : auto (alternance), left, right. Absent = auto.
  layout: z.enum(["auto", "left", "right", "center"]).default("auto"),
  // Marqueurs de démonstration (zones issues de l'analyse), déclenchés à startSec selon la voix.
  steps: z.array(z.object({
    x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1),
    style: z.enum(["pulse", "arrow", "badge", "tap"]), number: z.number().int().min(1),
    label: z.string().max(40).optional(), startSec: z.number().min(0),
  })).max(4).optional(),
});

const Hex = z.string().regex(HEX_RE, "Couleur invalide : format #RRGGBB attendu.");

// Fond de la vidéo (indépendant du thème du site). Absent = ancien fond.
export const Background = z.object({
  mode: z.enum(["solid", "gradient", "radial"]),
  colors: z.array(Hex).min(1).max(3),
  angle: z.number().min(0).max(360).default(135),
  textColor: Hex,
  rationale: z.string().max(300).default(""),
}).superRefine((bg, ctx) => {
  if (!bg.colors.every((c) => HEX_RE.test(c)) || !HEX_RE.test(bg.textColor)) return; // déjà signalé par la forme
  if (bg.mode !== "solid" && bg.colors.length < 2)
    ctx.addIssue({ code: "custom", message: "Un dégradé demande au moins 2 couleurs." });
  const c = minContrast(bg.textColor, bg.colors);
  if (c < MIN_CONTRAST)
    ctx.addIssue({ code: "custom", message: `Contraste du texte insuffisant (${c.toFixed(2)}:1 < ${MIN_CONTRAST}:1).` });
});

export const Style = z.enum([
  "corporate-premium",
  "tech-moderne",
  "minimaliste",
  "elegant-international",
  "publicite",
  "tutoriel",
]);

export const Storyboard = z
  .object({
    projectName: z.string(),
    language: z.string().default("fr"),
    style: Style.default("tech-moderne"),
    brand: z
      .object({ primary: z.string(), secondary: z.string(), logo: z.string().optional() })
      .default({ primary: "#6C5CE7", secondary: "#0B0F1A" }),
    background: Background.optional(),
    targetDurationSec: z.number().positive().default(60),
    fps: z.number().default(30),
    width: z.number().default(1920),
    height: z.number().default(1080),
    sequences: z.array(Sequence).min(1),
  })
  .superRefine((sb, ctx) => {
    const total = sb.sequences.reduce((s, q) => s + q.durationSec, 0);
    if (total > sb.targetDurationSec + 0.01) {
      ctx.addIssue({
        code: "custom",
        message: `Durée totale ${total}s > durée demandée ${sb.targetDurationSec}s`,
      });
    }
  });

export type StoryboardT = z.infer<typeof Storyboard>;
export type SequenceT = z.infer<typeof Sequence>;
export const totalSeconds = (sb: StoryboardT) =>
  sb.sequences.reduce((s, q) => s + q.durationSec, 0);

/** Fond effectif : celui du storyboard, sinon l'ancien fond calculé depuis la marque. */
export const backgroundOf = (sb: StoryboardT): BackgroundT => sb.background ?? legacyBackground(sb.brand);
