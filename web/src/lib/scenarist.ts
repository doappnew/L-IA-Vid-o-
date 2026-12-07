import { z } from "zod";
import { geminiJSON, geminiModel } from "./gemini";
import {
  ANIMATIONS, TRANSITIONS, MIN_SCENE, MAX_SCENE, MAX_SCENES, STYLES,
  StoryboardDoc, filterFeatures, highlightFrom, totalDuration,
  type Screen, type SceneT, type StoryboardDocT,
} from "./storyboard";

export type ProjectBrief = {
  name: string; description: string; objective: string; prompt: string;
  duration_sec: number; language: string; style: string;
};

const LANG: Record<string, string> = { fr: "français", en: "anglais", es: "espagnol", pt: "portugais", ar: "arabe" };

// Réponse brute attendue de Gemini. L'IA désigne les écrans et les éléments par leur numéro :
// elle ne peut ni créer d'écran, ni inventer de coordonnées.
export const RAW_SCHEMA = {
  type: "object",
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          screenNumber: { type: "integer" },
          durationSec: { type: "number" },
          title: { type: "string" },
          caption: { type: "string" },
          narration: { type: "string" },
          animation: { type: "string", enum: [...ANIMATIONS] },
          transition: { type: "string", enum: [...TRANSITIONS] },
          highlightElement: { type: "integer" },
          features: { type: "array", items: { type: "string" } },
        },
        required: ["screenNumber", "durationSec", "title", "caption", "narration", "animation", "transition", "highlightElement", "features"],
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
  required: ["scenes", "warnings"],
} as const;

const RawScene = z.object({
  screenNumber: z.number().int(),
  durationSec: z.number(),
  title: z.string(),
  caption: z.string(),
  narration: z.string(),
  animation: z.enum(ANIMATIONS),
  transition: z.enum(TRANSITIONS),
  highlightElement: z.number().int(),
  features: z.array(z.string()),
});
export const RawStoryboard = z.object({ scenes: z.array(RawScene), warnings: z.array(z.string()) });
export type RawStoryboardT = z.infer<typeof RawStoryboard>;

export const SYSTEM = `Tu es l'Agent Scénariste de DemoStudio AI. Tu écris le storyboard d'une vidéo de démonstration d'application.
Tu reçois : la fiche du projet, la demande de l'utilisateur, et l'analyse de chaque capture d'écran (numérotées).
Règles strictes :
- Utilise UNIQUEMENT les écrans fournis, désignés par leur numéro "screenNumber". Un même écran peut servir plusieurs fois.
- Ne mentionne JAMAIS une fonctionnalité, un bouton, un texte, un chiffre ou une page qui n'apparaît pas dans l'analyse des écrans ou dans la description fournie par l'utilisateur.
- "features" d'une scène : recopie uniquement des éléments de la liste "features" de l'écran utilisé.
- "highlightElement" : numéro d'un élément listé pour cet écran, ou -1 si aucune mise en évidence.
- Si la demande de l'utilisateur réclame quelque chose d'absent des écrans, ne l'invente pas : explique-le dans "warnings".
- Si les captures ne suffisent pas à remplir la durée, fais une vidéo plus courte plutôt que de broder, et signale-le dans "warnings".
- Durée de chaque scène entre ${MIN_SCENE} et ${MAX_SCENE} secondes ; total inférieur ou égal à la durée demandée.
- Narration : phrases naturelles, environ 2,5 mots par seconde de scène, dans la langue demandée.
- Titre : 80 caractères maximum. Sous-titre (caption) : 160 caractères maximum.
- Ordre logique : présentation, parcours principal, conclusion sur l'objectif.`;

export function buildPrompt(p: ProjectBrief, screens: Screen[]) {
  const data = screens.map((s, i) => ({
    screenNumber: i + 1,
    name: s.analysis.screenName,
    summary: s.analysis.summary,
    visibleTexts: s.analysis.visibleTexts,
    features: s.analysis.features,
    elements: s.analysis.uiElements.map((e, j) => ({ number: j, label: e.label, type: e.type })),
    ambiguities: s.analysis.ambiguities,
  }));
  return [
    `Projet : ${p.name}`,
    `Description de l'application (fournie par l'utilisateur) : ${p.description || "(aucune)"}`,
    `Objectif de la vidéo : ${p.objective || "(non précisé)"}`,
    `Demande de l'utilisateur : ${p.prompt || "(aucune demande particulière)"}`,
    `Durée demandée : ${p.duration_sec} secondes maximum.`,
    `Langue des textes et de la narration : ${LANG[p.language] ?? p.language}.`,
    `Style visuel : ${p.style}.`,
    `Écrans disponibles (analyse) :`,
    JSON.stringify(data, null, 1),
  ].join("\n");
}

const half = (n: number) => Math.round(n * 2) / 2;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/**
 * Transforme la réponse brute de l'IA en storyboard sûr :
 * écrans et éléments vérifiés, fonctionnalités inconnues retirées, durée ajustée.
 */
export function buildStoryboard(raw: RawStoryboardT, screens: Screen[], p: ProjectBrief, model: string): StoryboardDocT {
  const warnings = raw.warnings.map((w) => w.trim()).filter(Boolean);
  let scenes: SceneT[] = [];

  raw.scenes.forEach((r, i) => {
    const screen = screens[r.screenNumber - 1];
    if (!screen) { warnings.push(`Scène ${i + 1} retirée : l'IA a désigné un écran inexistant (n°${r.screenNumber}).`); return; }
    let hl = highlightFrom(screen, r.highlightElement);
    if (hl === undefined) { warnings.push(`Scène ${i + 1} : mise en évidence retirée (élément inexistant sur « ${screen.analysis.screenName} »).`); hl = null; }
    const { kept, dropped } = filterFeatures(screen, r.features);
    for (const d of dropped) warnings.push(`Scène ${i + 1} : « ${d} » retiré, absent de l'analyse de l'écran.`);
    const title = clip(r.title.trim(), 80) || screen.analysis.screenName.slice(0, 80) || `Scène ${i + 1}`;
    scenes.push({
      id: `s${scenes.length + 1}`,
      assetId: screen.assetId,
      durationSec: Math.min(MAX_SCENE, Math.max(MIN_SCENE, half(r.durationSec) || MIN_SCENE)),
      title,
      caption: clip(r.caption.trim(), 160),
      narration: clip(r.narration.trim(), 600),
      animation: r.animation,
      transition: r.transition,
      highlight: hl,
      features: kept,
    });
  });

  if (scenes.length > MAX_SCENES) {
    warnings.push(`Seules les ${MAX_SCENES} premières scènes ont été gardées.`);
    scenes = scenes.slice(0, MAX_SCENES);
  }
  if (!scenes.length) throw new Error("Le Scénariste n'a produit aucune scène valide à partir de vos écrans.");

  // Ajuste la durée totale si l'IA a dépassé la durée demandée.
  const target = p.duration_sec;
  let total = totalDuration(scenes);
  if (total > target) {
    const k = target / total;
    scenes = scenes.map((s) => ({ ...s, durationSec: Math.max(MIN_SCENE, Math.floor(s.durationSec * k * 2) / 2) }));
    while (totalDuration(scenes) > target && scenes.length > 1) {
      scenes.pop();
      warnings.push("Une scène finale a été retirée pour respecter la durée demandée.");
    }
    warnings.push(`Durées ajustées : l'IA proposait ${total} s pour ${target} s demandées.`);
  }
  total = totalDuration(scenes);
  if (total < target * 0.6)
    warnings.push(`La vidéo dure ${total} s sur ${target} s demandées : ajoutez des captures pour une vidéo plus complète.`);

  return StoryboardDoc.parse({
    projectName: p.name,
    language: p.language,
    style: (STYLES as readonly string[]).includes(p.style) ? p.style : "tech-moderne",
    targetDurationSec: target,
    scenes,
    warnings,
    source: { agent: "scenariste", model, generatedAt: new Date().toISOString() },
  });
}

/** Appelle Gemini (côté serveur) puis applique tous les contrôles. */
export async function writeStoryboard(p: ProjectBrief, screens: Screen[]): Promise<StoryboardDocT> {
  if (!screens.length) throw new Error("Aucun écran analysé : lancez d'abord l'analyse des captures.");
  const out = await geminiJSON({ system: SYSTEM, schema: RAW_SCHEMA, parts: [{ text: buildPrompt(p, screens) }], temperature: 0.4 });
  const raw = RawStoryboard.safeParse(out);
  if (!raw.success) throw new Error("Réponse du Scénariste mal formée, réessayez.");
  return buildStoryboard(raw.data, screens, p, geminiModel());
}
