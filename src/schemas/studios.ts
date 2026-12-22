import { z } from "zod";

// Propriétés de rendu des nouveaux studios (une composition par studio, indépendante de DemoVideo).
// Le script scripts/studio-render.mjs les construit à partir du document enregistré par le site.

export const FORMAT_SIZE = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] } as const;
export const Format = z.enum(["16:9", "9:16", "1:1"]);
export type FormatT = z.infer<typeof Format>;

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const Cue = z.object({ start: z.number().min(0), end: z.number().min(0), text: z.string().max(200) });
export type CueT = z.infer<typeof Cue>;

export const Media = z.object({
  type: z.enum(["image", "video"]),
  src: z.string().min(1),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  durationSec: z.number().positive().optional(), // durée réelle d'une vidéo
});
export type MediaT = z.infer<typeof Media>;

export const Voice = z.object({ src: z.string(), durationSec: z.number().positive(), subtitles: z.array(Cue).default([]) });
export const Music = z.object({
  src: z.string(), volume: z.number().min(0).max(1).default(0.6),
  startSec: z.number().min(0).default(0), loop: z.boolean().default(true),
});
export const Transition = z.enum(["none", "fade", "slide", "zoom"]);
export type TransitionT = z.infer<typeof Transition>;
export const Palette = z.object({ bg1: Hex, bg2: Hex, text: Hex, accent: Hex });
export type PaletteT = z.infer<typeof Palette>;
const Box = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1) });

const base = { format: Format, fps: z.literal(30).default(30) };

/* ---------- Publicité application ---------- */
export const AppAdProps = z.object({
  ...base,
  appName: z.string().max(60),
  palette: Palette,
  music: Music.optional(),
  scenes: z.array(z.object({
    id: z.string(), kind: z.enum(["hook", "problem", "feature", "cta"]),
    durationSec: z.number().min(1).max(12), title: z.string().max(80), text: z.string().max(160).optional(),
    media: Media.optional(), highlight: Box.optional(), voice: Voice.optional(), transition: Transition.default("fade"),
  })).min(2).max(10),
});
export type AppAdPropsT = z.infer<typeof AppAdProps>;

/* ---------- Anniversaire ---------- */
export const BIRTHDAY_THEMES = ["elegante", "festive", "romantique", "familiale", "moderne", "luxueuse"] as const;
export const BirthdayProps = z.object({
  ...base,
  theme: z.enum(BIRTHDAY_THEMES),
  name: z.string().min(1).max(40),
  message: z.string().max(240),
  titleSec: z.number().min(2).max(8),
  endSec: z.number().min(2).max(10),
  music: Music.optional(),
  items: z.array(z.object({
    media: Media, durationSec: z.number().min(1).max(30), caption: z.string().max(80).optional(),
    volume: z.number().min(0).max(1).default(0), transition: Transition.default("fade"),
  })).min(1).max(60),
});
export type BirthdayPropsT = z.infer<typeof BirthdayProps>;

/* ---------- Clip musical ---------- */
export const AMBIANCES = ["neon", "doux", "retro", "noir_blanc", "energique"] as const;
export const MusicClipProps = z.object({
  ...base,
  ambiance: z.enum(AMBIANCES),
  title: z.string().max(60).optional(),
  artist: z.string().max(60).optional(),
  music: Music, // piste d'origine, jamais coupée avant la fin du clip
  durationSec: z.number().min(3).max(300),
  beats: z.array(z.number().min(0)).max(2000), // temps forts (s) mesurés par scripts/beats.mjs
  cuts: z.array(z.object({
    media: Media, startSec: z.number().min(0), durationSec: z.number().positive(),
    caption: z.string().max(80).optional(), volume: z.number().min(0).max(1).default(0),
  })).min(1).max(600),
  lyrics: z.array(Cue).max(300).default([]), // paroles saisies par l'utilisateur (facultatif)
});
export type MusicClipPropsT = z.infer<typeof MusicClipProps>;

/* ---------- Publicité produit ---------- */
export const ProductAdProps = z.object({
  ...base,
  productName: z.string().max(60),
  price: z.string().max(30).optional(),
  cta: z.string().max(40),
  palette: Palette,
  music: Music.optional(),
  scenes: z.array(z.object({
    id: z.string(), media: Media, durationSec: z.number().min(1).max(12),
    title: z.string().max(80), text: z.string().max(160).optional(), voice: Voice.optional(),
    transition: Transition.default("fade"), showPrice: z.boolean().default(false), volume: z.number().min(0).max(1).default(0),
  })).min(1).max(12),
});
export type ProductAdPropsT = z.infer<typeof ProductAdProps>;

/* ---------- Vidéo créateur ---------- */
export const CreatorProps = z.object({
  ...base,
  fps: z.union([z.literal(24), z.literal(25), z.literal(30)]).default(30), // cadence de la vidéo d'origine
  durationSec: z.number().positive().max(65),
  video: z.object({ src: z.string() }), // vidéo déjà incrustée sur le décor, avec le son d'origine
  title: z.string().max(60).optional(),
  subtitles: z.array(Cue).default([]),
  palette: Palette,
});
export type CreatorPropsT = z.infer<typeof CreatorProps>;

export const STUDIO_COMPOSITION = {
  app_ad: "AppAd", birthday: "Birthday", music_clip: "MusicClip", product_ad: "ProductAd", creator: "Creator",
} as const;

/** Durée totale (s) d'une composition de studio, à partir de ses propriétés. */
export function studioSeconds(id: keyof typeof STUDIO_COMPOSITION, p: any): number {
  if (id === "app_ad" || id === "product_ad") return p.scenes.reduce((t: number, s: { durationSec: number }) => t + s.durationSec, 0);
  if (id === "birthday") return p.titleSec + p.endSec + p.items.reduce((t: number, s: { durationSec: number }) => t + s.durationSec, 0);
  return p.durationSec;
}

/** Images de chevauchement pour les transitions (0,4 s). */
export const TRANSITION_FRAMES = 12;
