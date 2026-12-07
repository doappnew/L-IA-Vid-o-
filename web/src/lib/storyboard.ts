import { z } from "zod";
import type { ScreenAnalysisT } from "./analysis";
import type { PaletteT } from "./palette";
import { Background, LEGACY_BACKGROUND, sanitizeBackground } from "./background";
import type { BackgroundT } from "./color";
import { SceneAudio, VoiceSettings, DEFAULT_VOICE } from "./voice";
import { Step, StepInput, MAX_STEPS, resolveSteps, stepStartSec } from "./steps";

// Storyboard modifiable enregistré dans la table `storyboards` (colonne content).
// Chaque scène pointe vers une capture importée (assetId) et, en option,
// vers un élément détecté par l'Analyste (elementIndex) : aucune zone n'est inventée.

export const ANIMATIONS = ["none", "zoom-in", "zoom-out", "pan-up"] as const;
export const TRANSITIONS = ["none", "fade", "slide"] as const;
export const STYLES = ["corporate-premium", "tech-moderne", "minimaliste", "elegant-international", "publicite", "tutoriel"] as const;

export const LAYOUTS = ["auto", "left", "right", "center"] as const; // côté du téléphone ; auto = alternance

export const MIN_SCENE = 2;
export const MAX_SCENE = 30;
export const MAX_SCENES = 30;

export const Highlight = z.object({
  elementIndex: z.number().int().min(0),
  label: z.string(),
  x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  w: z.number().min(0).max(1), h: z.number().min(0).max(1),
});

export const Scene = z.object({
  id: z.string().min(1).max(40),
  assetId: z.string().uuid(),
  durationSec: z.number()
    .min(MIN_SCENE, `Chaque scène doit durer au moins ${MIN_SCENE} s.`)
    .max(MAX_SCENE, `Chaque scène doit durer au plus ${MAX_SCENE} s.`),
  title: z.string().trim().min(1, "Chaque scène doit avoir un titre.").max(80, "Titre : 80 caractères maximum."),
  caption: z.string().trim().max(160, "Sous-titre : 160 caractères maximum."),
  narration: z.string().trim().max(600, "Voix off : 600 caractères maximum."),
  animation: z.enum(ANIMATIONS),
  transition: z.enum(TRANSITIONS),
  highlight: Highlight.nullable(),
  features: z.array(z.string()),
  // Voix off générée (Phase 5) ; absente des anciens storyboards.
  audio: SceneAudio.nullable().default(null),
  // Côté du téléphone dans la vidéo ; absent des anciens storyboards = auto (alternance).
  layout: z.enum(LAYOUTS).default("auto"),
  // Marqueurs de démonstration synchronisés avec la voix ; absents des anciens storyboards.
  steps: z.array(Step).max(MAX_STEPS).default([]),
});

export const StoryboardDoc = z.object({
  projectName: z.string(),
  language: z.string(),
  style: z.enum(STYLES),
  targetDurationSec: z.number().positive(),
  // Fond de la vidéo. Les storyboards créés avant cette option reçoivent l'ancien fond.
  background: Background.default(LEGACY_BACKGROUND),
  scenes: z.array(Scene).min(1, "Le storyboard doit contenir au moins une scène.").max(MAX_SCENES),
  warnings: z.array(z.string()),
  voice: VoiceSettings.default(DEFAULT_VOICE),
  source: z.object({ agent: z.literal("scenariste"), model: z.string(), generatedAt: z.string() }),
}).superRefine((sb, ctx) => {
  const total = totalDuration(sb.scenes);
  if (total > sb.targetDurationSec + 0.01)
    ctx.addIssue({ code: "custom", message: `Durée totale ${total} s supérieure à la durée demandée (${sb.targetDurationSec} s).` });
});

export type SceneT = z.infer<typeof Scene>;
export type StoryboardDocT = z.infer<typeof StoryboardDoc>;

export const totalDuration = (scenes: { durationSec: number }[]) =>
  Math.round(scenes.reduce((s, q) => s + q.durationSec, 0) * 10) / 10;

/** Écran utilisable par le Scénariste : une capture importée et analysée. */
export type Screen = { assetId: string; storagePath: string; filename: string; analysis: ScreenAnalysisT; palette?: PaletteT | null };

/** Zone de mise en évidence reconstruite depuis l'analyse (jamais depuis le texte de l'IA ou du navigateur). */
export function highlightFrom(screen: Screen, elementIndex: number | null | undefined) {
  if (elementIndex == null || elementIndex < 0) return null;
  const el = screen.analysis.uiElements[elementIndex];
  if (!el) return undefined; // index inexistant
  return { elementIndex, label: el.label, x: el.x, y: el.y, w: el.w, h: el.h };
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Ne garde que les fonctionnalités présentes dans l'analyse de l'écran. */
export function filterFeatures(screen: Screen, features: string[]) {
  const known = new Map(screen.analysis.features.map((f) => [norm(f), f]));
  const kept: string[] = [], dropped: string[] = [];
  for (const f of features) {
    const k = known.get(norm(f));
    if (k) { if (!kept.includes(k)) kept.push(k); } else dropped.push(f);
  }
  return { kept, dropped };
}

/** Convertit vers le format du moteur Remotion (src/schemas/storyboard.ts à la racine). */
export function toRenderStoryboard(doc: StoryboardDocT, screens: Screen[], brand?: { primary: string; secondary: string }) {
  const byId = new Map(screens.map((s) => [s.assetId, s]));
  return {
    projectName: doc.projectName,
    language: doc.language,
    style: doc.style,
    brand: brand ?? { primary: "#6C5CE7", secondary: "#0B0F1A" },
    background: doc.background,
    targetDurationSec: doc.targetDurationSec,
    fps: 30, width: 1920, height: 1080,
    sequences: doc.scenes.map((s) => ({
      id: s.id,
      durationSec: s.durationSec,
      media: { type: "image" as const, src: byId.get(s.assetId)?.storagePath ?? "" },
      title: s.title,
      ...(s.caption ? { caption: s.caption } : {}),
      ...(s.narration ? { narration: s.narration } : {}),
      animation: s.animation,
      transition: s.transition,
      layout: s.layout,
      ...(s.highlight ? { highlight: { x: s.highlight.x, y: s.highlight.y, w: s.highlight.w, h: s.highlight.h, label: s.highlight.label } } : {}),
      ...(s.steps.length ? { steps: s.steps.map((st, k) => ({
        x: st.x, y: st.y, w: st.w, h: st.h, style: st.style, number: k + 1,
        ...(st.text ? { label: st.text } : {}), startSec: stepStartSec(st.startRatio, s.narration, s.durationSec, s.audio),
      })) } : {}),
    })),
  };
}

/**
 * Données envoyées par l'éditeur. Les zones sont recalculées côté serveur à partir
 * de l'analyse ; le navigateur ne fournit que l'index de l'élément choisi.
 */
export const EditedScene = z.object({
  id: z.string().min(1).max(40),
  assetId: z.string().uuid(),
  durationSec: z.number(),
  title: z.string(),
  caption: z.string(),
  narration: z.string(),
  animation: z.enum(ANIMATIONS),
  transition: z.enum(TRANSITIONS),
  elementIndex: z.number().int().nullable(),
  features: z.array(z.string()).max(20),
  steps: z.array(StepInput).max(MAX_STEPS, `${MAX_STEPS} marqueurs maximum par scène.`).default([]),
  layout: z.enum(LAYOUTS).default("auto"),
});
export type EditedSceneT = z.infer<typeof EditedScene>;

/** Applique les modifications de l'utilisateur à un storyboard existant, avec les mêmes garde-fous. */
export function applyEdits(prev: StoryboardDocT, edited: EditedSceneT[], screens: Screen[], background?: unknown): { doc: StoryboardDocT; notes: string[] } {
  const byId = new Map(screens.map((s) => [s.assetId, s]));
  const scenes: SceneT[] = edited.map((e, i) => {
    const screen = byId.get(e.assetId);
    if (!screen) throw new Error(`Scène ${i + 1} : la capture choisie n'existe pas ou n'a pas été analysée.`);
    const hl = highlightFrom(screen, e.elementIndex);
    if (hl === undefined) throw new Error(`Scène ${i + 1} : l'élément à mettre en évidence n'existe pas sur cet écran.`);
    const { kept } = filterFeatures(screen, e.features);
    let steps;
    try { steps = resolveSteps(screen.analysis.uiElements, screen.analysis.screenName, e.steps); }
    catch (err) { throw new Error(`Scène ${i + 1} : ${err instanceof Error ? err.message : "marqueurs invalides"}`); }
    return {
      id: e.id, assetId: e.assetId, durationSec: e.durationSec,
      title: e.title, caption: e.caption, narration: e.narration,
      animation: e.animation, transition: e.transition, highlight: hl, features: kept, steps, layout: e.layout,
      audio: prev.scenes.find((p) => p.id === e.id)?.audio ?? null, // la voix déjà générée est conservée
    };
  });
  let bg: BackgroundT = prev.background, notes: string[] = [];
  if (background !== undefined) ({ background: bg, notes } = sanitizeBackground(background));
  const r = StoryboardDoc.safeParse({ ...prev, background: bg, scenes });
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(" "));
  return { doc: r.data, notes };
}
