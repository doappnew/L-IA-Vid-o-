import { z } from "zod";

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
  }),
  title: z.string().max(80),
  caption: z.string().max(160).optional(),
  narration: z.string().optional(),
  animation: z.enum(["none", "zoom-in", "zoom-out", "pan-up"]).default("zoom-in"),
  transition: z.enum(["none", "fade", "slide"]).default("fade"),
  highlight: Highlight.optional(),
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
