import { z } from "zod";
import { geminiJSON, geminiModel } from "./gemini";
import {
  ANIMATIONS, TRANSITIONS, MIN_SCENE, MAX_SCENE, MAX_SCENES, STYLES,
  StoryboardDoc, filterFeatures, highlightFrom, totalDuration,
  type Screen, type SceneT, type StoryboardDocT,
} from "./storyboard";
import { pickCandidate, LEGACY_BACKGROUND, type Candidate } from "./background";
import type { BackgroundT } from "./color";
import { TARGET_WPS, countWords, wordBudget } from "./pace";
import { STEP_STYLES, MAX_STEPS, STEP_TEXT_MAX, phraseRatio, resolveSteps, type StepT } from "./steps";

export type ProjectBrief = {
  name: string; description: string; objective: string; prompt: string;
  duration_sec: number; language: string; style: string;
  brand_primary?: string | null; brand_secondary?: string | null;
};

const BG_CHOICE_SCHEMA = {
  type: "object",
  properties: { candidate: { type: "integer" }, rationale: { type: "string" } },
  required: ["candidate", "rationale"],
} as const;
const BgChoice = z.object({ candidate: z.number().int(), rationale: z.string() });

const LANG: Record<string, string> = { fr: "français", en: "anglais", es: "espagnol", pt: "portugais", ar: "arabe" };

// Marqueurs proposés par l'IA : un numéro d'élément de l'écran + les mots exacts de la narration qui en parlent.
const RAW_STEPS_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: {
      elementNumber: { type: "integer" },
      phrase: { type: "string" },
      style: { type: "string", enum: [...STEP_STYLES] },
      text: { type: "string" },
    },
    required: ["elementNumber", "phrase", "style", "text"],
  },
} as const;
const RawStep = z.object({ elementNumber: z.number().int(), phrase: z.string(), style: z.enum(STEP_STYLES), text: z.string() });
type RawStepT = z.infer<typeof RawStep>;

export const STEP_RULES = `Marqueurs ("steps", 0 à ${MAX_STEPS} par scène) :
- "elementNumber" : numéro d'un élément listé pour l'écran de CETTE scène (jamais un autre numéro).
- Crée un marqueur seulement si la narration parle de cet élément. "phrase" : les mots EXACTS de la narration
  (copiés tels quels, 1 à 4 mots) prononcés au moment où l'élément doit être montré.
- "style" : "pulse" pour attirer l'attention, "arrow" pour désigner, "badge" pour des étapes numérotées, "tap" pour une action de toucher.
- "text" : libellé court (${STEP_TEXT_MAX} caractères maximum) tiré du texte de l'élément ou de la narration, ou "" ; jamais d'information nouvelle.
- Dans l'ordre de la narration.`;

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
          steps: RAW_STEPS_SCHEMA,
        },
        required: ["screenNumber", "durationSec", "title", "caption", "narration", "animation", "transition", "highlightElement", "features", "steps"],
      },
    },
    warnings: { type: "array", items: { type: "string" } },
    background: BG_CHOICE_SCHEMA,
  },
  required: ["scenes", "warnings", "background"],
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
  steps: z.array(RawStep).default([]),
});
export const RawStoryboard = z.object({ scenes: z.array(RawScene), warnings: z.array(z.string()), background: BgChoice });
export type RawStoryboardT = z.infer<typeof RawStoryboard>;

const ART_RULES = `Ne propose jamais de couleur hors de la liste : seul le numéro du candidat compte.`;

export const SYSTEM = `Tu es l'Agent Scénariste de DoneStudio-AI. Tu écris le storyboard d'une vidéo de démonstration d'application.
Tu reçois : la fiche du projet, la demande de l'utilisateur, et l'analyse de chaque capture d'écran (numérotées).
Règles strictes :
- Utilise UNIQUEMENT les écrans fournis, désignés par leur numéro "screenNumber". Un même écran peut servir plusieurs fois.
- Ne mentionne JAMAIS une fonctionnalité, un bouton, un texte, un chiffre ou une page qui n'apparaît pas dans l'analyse des écrans ou dans la description fournie par l'utilisateur.
- "features" d'une scène : recopie uniquement des éléments de la liste "features" de l'écran utilisé.
- "highlightElement" : numéro d'un élément listé pour cet écran, ou -1 si aucune mise en évidence.
- Si la demande de l'utilisateur réclame quelque chose d'absent des écrans, ne l'invente pas : explique-le dans "warnings".
- Si les captures ne suffisent pas à remplir la durée, fais une vidéo plus courte plutôt que de broder, et signale-le dans "warnings".
- Durée de chaque scène entre ${MIN_SCENE} et ${MAX_SCENE} secondes ; total inférieur ou égal à la durée demandée.
- Narration : phrases naturelles dans la langue demandée, AU PLUS ${TARGET_WPS} mots par seconde de scène (budget strict : une scène de 6 s = 13 mots maximum). Compte les mots.
- Titre : 80 caractères maximum. Sous-titre (caption) : 160 caractères maximum.
- Ordre logique : présentation, parcours principal, conclusion sur l'objectif.
${STEP_RULES}
Tu es aussi Directeur artistique : choisis le fond de la vidéo ("background.candidate") parmi les candidats numérotés fournis,
tous dérivés des couleurs réelles des captures ou de la marque. Tiens compte du style demandé, du thème de l'application
et de l'ambiance des captures. Si des candidats de source "marque" existent, choisis-en un obligatoirement.
"background.rationale" : une phrase qui explique ce choix, dans la langue demandée.
${ART_RULES}`;

const describeCandidates = (cands: Candidate[]) => JSON.stringify(cands.map((c, i) => ({
  number: i + 1, label: c.label, source: c.source, mode: c.mode, colors: c.colors, ambiance: c.light ? "clair" : "sombre",
})), null, 1);

export function buildPrompt(p: ProjectBrief, screens: Screen[], cands: Candidate[] = []) {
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
    `Couleurs de marque : ${p.brand_primary ? [p.brand_primary, p.brand_secondary].filter(Boolean).join(", ") : "(non fournies)"}.`,
    `Écrans disponibles (analyse) :`,
    JSON.stringify(data, null, 1),
    `Fonds candidats (choisis-en un par son numéro) :`,
    describeCandidates(cands),
  ].join("\n");
}

/**
 * Convertit les marqueurs bruts de l'IA : élément vérifié par zod sur l'analyse de l'écran,
 * moment calculé à partir des mots exacts de la narration. Tout marqueur invalide est retiré avec une remarque.
 */
export function stepsFromRaw(raw: RawStepT[], screen: Screen, narration: string, where: string, warnings: string[]): StepT[] {
  const els = screen.analysis.uiElements, name = screen.analysis.screenName;
  const kept: StepT[] = [];
  for (const r of raw.slice(0, MAX_STEPS)) {
    const ratio = phraseRatio(narration, r.phrase);
    if (ratio === null) { warnings.push(`${where} : marqueur retiré, « ${r.phrase} » ne figure pas dans la voix off.`); continue; }
    try {
      const [st] = resolveSteps(els, name, [{ elementIndex: r.elementNumber, startRatio: ratio, style: r.style, text: r.text.trim().slice(0, STEP_TEXT_MAX) }]);
      if (!kept.some((k) => k.elementIndex === st.elementIndex && k.startRatio === st.startRatio)) kept.push(st);
    } catch (e) {
      warnings.push(`${where} : marqueur retiré (${e instanceof Error ? e.message : "invalide"})`);
    }
  }
  if (raw.length > MAX_STEPS) warnings.push(`${where} : seuls les ${MAX_STEPS} premiers marqueurs ont été gardés.`);
  return kept.sort((a, b) => a.startRatio - b.startRatio);
}

const half = (n: number) => Math.round(n * 2) / 2;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/**
 * Transforme la réponse brute de l'IA en storyboard sûr :
 * écrans et éléments vérifiés, fonctionnalités inconnues retirées, durée ajustée.
 */
export function buildStoryboard(raw: RawStoryboardT, screens: Screen[], p: ProjectBrief, model: string, cands: Candidate[] = []): StoryboardDocT {
  const warnings = raw.warnings.map((w) => w.trim()).filter(Boolean);
  const background: BackgroundT = cands.length
    ? pickCandidate(cands, raw.background.candidate, raw.background.rationale.trim(), warnings)
    : LEGACY_BACKGROUND;
  let scenes: SceneT[] = [];

  raw.scenes.forEach((r, i) => {
    const screen = screens[r.screenNumber - 1];
    if (!screen) { warnings.push(`Scène ${i + 1} retirée : l'IA a désigné un écran inexistant (n°${r.screenNumber}).`); return; }
    let hl = highlightFrom(screen, r.highlightElement);
    if (hl === undefined) { warnings.push(`Scène ${i + 1} : mise en évidence retirée (élément inexistant sur « ${screen.analysis.screenName} »).`); hl = null; }
    const { kept, dropped } = filterFeatures(screen, r.features);
    for (const d of dropped) warnings.push(`Scène ${i + 1} : « ${d} » retiré, absent de l'analyse de l'écran.`);
    const title = clip(r.title.trim(), 80) || screen.analysis.screenName.slice(0, 80) || `Scène ${i + 1}`;
    const narration = clip(r.narration.trim(), 600);
    scenes.push({
      id: `s${scenes.length + 1}`,
      assetId: screen.assetId,
      durationSec: Math.min(MAX_SCENE, Math.max(MIN_SCENE, half(r.durationSec) || MIN_SCENE)),
      title,
      caption: clip(r.caption.trim(), 160),
      narration,
      animation: r.animation,
      transition: r.transition,
      highlight: hl,
      features: kept,
      audio: null,
      layout: "auto",
      steps: stepsFromRaw(r.steps ?? [], screen, narration, `Scène ${i + 1}`, warnings),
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
  scenes.forEach((s, i) => {
    const n = countWords(s.narration), max = wordBudget(s.durationSec);
    if (n > max) warnings.push(`Scène ${i + 1} : voix off de ${n} mots pour un budget de ${max} (${s.durationSec} s). Utilisez « Raccourcir les textes ».`);
  });
  total = totalDuration(scenes);
  if (total < target * 0.6)
    warnings.push(`La vidéo dure ${total} s sur ${target} s demandées : ajoutez des captures pour une vidéo plus complète.`);

  return StoryboardDoc.parse({
    projectName: p.name,
    language: p.language,
    style: (STYLES as readonly string[]).includes(p.style) ? p.style : "tech-moderne",
    targetDurationSec: target,
    background,
    scenes,
    warnings,
    source: { agent: "scenariste", model, generatedAt: new Date().toISOString() },
  });
}

/** Appelle Gemini (côté serveur) puis applique tous les contrôles. */
export async function writeStoryboard(p: ProjectBrief, screens: Screen[], cands: Candidate[] = []): Promise<StoryboardDocT> {
  if (!screens.length) throw new Error("Aucun écran analysé : lancez d'abord l'analyse des captures.");
  const out = await geminiJSON({ system: SYSTEM, schema: RAW_SCHEMA, parts: [{ text: buildPrompt(p, screens, cands) }], temperature: 0.4 });
  const raw = RawStoryboard.safeParse(out);
  if (!raw.success) throw new Error("Réponse du Scénariste mal formée, réessayez.");
  return buildStoryboard(raw.data, screens, p, geminiModel(), cands);
}

const ART_SYSTEM = `Tu es le Directeur artistique de DoneStudio-AI. Tu choisis le fond d'une vidéo de démonstration
parmi des candidats numérotés, tous dérivés des couleurs réelles des captures d'écran ou de la marque.
Tiens compte du style demandé, du thème de l'application, de l'ambiance des captures et de la lisibilité.
Si des candidats de source "marque" existent, choisis-en un obligatoirement.
"rationale" : une phrase qui explique ce choix, dans la langue demandée. ${ART_RULES}`;

/** « Regénérer le fond » : nouveau choix parmi les candidats (le fond actuel en est retiré). */
export async function chooseBackground(p: ProjectBrief, screens: Screen[], cands: Candidate[]): Promise<{ background: BackgroundT; warnings: string[] }> {
  if (!cands.length) throw new Error("Aucun autre fond candidat disponible.");
  const text = [
    `Projet : ${p.name}. Description : ${p.description || "(aucune)"}. Objectif : ${p.objective || "(non précisé)"}.`,
    `Demande : ${p.prompt || "(aucune)"}. Style : ${p.style}. Langue : ${LANG[p.language] ?? p.language}.`,
    `Écrans : ${JSON.stringify(screens.map((s) => ({ name: s.analysis.screenName, summary: s.analysis.summary })))}`,
    `Fonds candidats :`, describeCandidates(cands),
  ].join("\n");
  const out = BgChoice.safeParse(await geminiJSON({ system: ART_SYSTEM, schema: BG_CHOICE_SCHEMA, parts: [{ text }], temperature: 0.7 }));
  if (!out.success) throw new Error("Réponse du Directeur artistique mal formée, réessayez.");
  const warnings: string[] = [];
  return { background: pickCandidate(cands, out.data.candidate, out.data.rationale.trim(), warnings), warnings };
}

// ---------- « Raccourcir les textes » ----------
const SHORTEN_SYSTEM = `Tu raccourcis des textes de voix off de vidéo de démonstration.
Règles strictes :
- Chaque nouveau texte doit compter AU PLUS le nombre de mots indiqué ("maxWords"). Compte les mots.
- Garde le sens et la langue d'origine. Garde seulement des informations déjà présentes dans le texte d'origine
  ou dans l'analyse de l'écran. N'invente jamais de fonctionnalité, de bouton, de chiffre ni de page.
- Phrases naturelles, faciles à dire à voix haute.`;
const SHORTEN_SCHEMA = {
  type: "object",
  properties: { rewrites: { type: "array", items: { type: "object", properties: { number: { type: "integer" }, narration: { type: "string" } }, required: ["number", "narration"] } } },
  required: ["rewrites"],
} as const;
const Shortened = z.object({ rewrites: z.array(z.object({ number: z.number().int(), narration: z.string() })) });

export type ShortenProposal = { id: string; before: string; after: string; budget: number; words: number; fits: boolean };

/** Propose une version raccourcie de chaque narration qui dépasse son budget de mots. Rien n'est enregistré ici. */
export async function shortenNarrations(
  scenes: { id: string; narration: string; durationSec: number; assetId: string }[], screens: Screen[], language: string,
): Promise<ShortenProposal[]> {
  const byId = new Map(screens.map((s) => [s.assetId, s]));
  const over = scenes.map((s, i) => ({ ...s, number: i + 1, budget: wordBudget(s.durationSec), words: countWords(s.narration) }))
    .filter((s) => s.words > s.budget);
  if (!over.length) return [];
  const data = over.map((s) => {
    const a = byId.get(s.assetId)?.analysis;
    return { number: s.number, maxWords: s.budget, text: s.narration, screen: a ? { name: a.screenName, features: a.features, visibleTexts: a.visibleTexts } : null };
  });
  const out = Shortened.safeParse(await geminiJSON({
    system: SHORTEN_SYSTEM, schema: SHORTEN_SCHEMA, temperature: 0.3,
    parts: [{ text: `Langue : ${LANG[language] ?? language}.\nTextes à raccourcir :\n${JSON.stringify(data, null, 1)}` }],
  }));
  if (!out.success) throw new Error("Réponse mal formée, réessayez.");
  return over.map((s) => {
    const after = (out.data.rewrites.find((r) => r.number === s.number)?.narration ?? "").trim().slice(0, 600);
    const words = countWords(after);
    return { id: s.id, before: s.narration, after: after || s.narration, budget: s.budget, words: after ? words : s.words, fits: !!after && words <= s.budget };
  });
}

// ---------- « Proposer des marqueurs » (storyboard existant) ----------
const STEPS_SYSTEM = `Tu places des marqueurs de démonstration sur les scènes d'une vidéo, sans modifier les textes.
Pour chaque scène tu reçois la voix off, ses sous-titres synchronisés (secondes) et les éléments détectés sur la capture.
${STEP_RULES}
N'invente jamais d'élément : une scène dont la voix ne parle d'aucun élément listé reçoit une liste vide.`;
const STEPS_SCHEMA = {
  type: "object",
  properties: { scenes: { type: "array", items: { type: "object", properties: { number: { type: "integer" }, steps: RAW_STEPS_SCHEMA }, required: ["number", "steps"] } } },
  required: ["scenes"],
} as const;
const StepsAnswer = z.object({ scenes: z.array(z.object({ number: z.number().int(), steps: z.array(RawStep) })) });

export type StepsProposal = { id: string; steps: StepT[] };

/** Propose des marqueurs pour chaque scène (rien n'est enregistré ici). */
export async function proposeSteps(
  scenes: { id: string; narration: string; assetId: string; audio?: { text: string; subtitles: { start: number; end: number; text: string }[] } | null }[],
  screens: Screen[], language: string,
): Promise<{ proposals: StepsProposal[]; warnings: string[] }> {
  const byId = new Map(screens.map((s) => [s.assetId, s]));
  const data = scenes.flatMap((s, i) => {
    const scr = byId.get(s.assetId);
    if (!scr || !s.narration.trim()) return [];
    return [{
      number: i + 1, narration: s.narration.trim(),
      subtitles: s.audio && s.audio.text === s.narration.trim() ? s.audio.subtitles : [],
      screen: scr.analysis.screenName,
      elements: scr.analysis.uiElements.map((e, j) => ({ number: j, label: e.label, type: e.type })),
    }];
  });
  if (!data.length) return { proposals: [], warnings: [] };
  const out = StepsAnswer.safeParse(await geminiJSON({
    system: STEPS_SYSTEM, schema: STEPS_SCHEMA, temperature: 0.2,
    parts: [{ text: `Langue : ${LANG[language] ?? language}.\nScènes :\n${JSON.stringify(data, null, 1)}` }],
  }));
  if (!out.success) throw new Error("Réponse mal formée, réessayez.");
  const warnings: string[] = [];
  const proposals = scenes.flatMap((s, i) => {
    const scr = byId.get(s.assetId);
    const ans = out.data.scenes.find((x) => x.number === i + 1);
    if (!scr || !ans) return [];
    return [{ id: s.id, steps: stepsFromRaw(ans.steps, scr, s.narration, `Scène ${i + 1}`, warnings) }];
  });
  return { proposals, warnings };
}
