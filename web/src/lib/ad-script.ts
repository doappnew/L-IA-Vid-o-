// Script de publicité d'application : accroche, problème, fonctionnalités RÉELLES, appel à l'action.
// Gemini propose ; le serveur vérifie avec zod : chaque fonctionnalité est désignée par son numéro dans
// l'analyse des captures (texte recopié depuis l'analyse), et aucun chiffre, prix ou promesse absent des sources n'est accepté.
import { z } from "zod";
import { geminiJSON } from "./gemini";
import { claimsError } from "./claims";
import { APP_AD_MAX, APP_AD_MIN, type AppAdDocT } from "./studio-docs";

export type AdScreen = { assetId: string; name: string; summary: string; visibleTexts: string[]; features: string[]; uiElements: { label: string }[] };
export type AdContext = { name: string; description: string; objective: string; prompt: string; language: string; screens: AdScreen[] };

const Line = z.object({ title: z.string().max(200), narration: z.string().max(600).default("") });
export const RawAdScript = z.object({
  hook: Line,
  problem: Line.extend({ text: z.string().max(300).default("") }).nullable().default(null),
  features: z.array(Line.extend({ screen: z.number().int(), feature: z.number().int(), element: z.number().int().default(-1) })).max(10),
  cta: Line,
});

const SCHEMA = {
  type: "object",
  properties: {
    hook: { type: "object", properties: { title: { type: "string" }, narration: { type: "string" } }, required: ["title", "narration"] },
    problem: { type: "object", properties: { title: { type: "string" }, text: { type: "string" }, narration: { type: "string" } }, required: ["title", "narration"] },
    features: { type: "array", items: { type: "object", properties: {
      screen: { type: "integer" }, feature: { type: "integer" }, element: { type: "integer" }, title: { type: "string" }, narration: { type: "string" },
    }, required: ["screen", "feature", "title", "narration"] } },
    cta: { type: "object", properties: { title: { type: "string" }, narration: { type: "string" } }, required: ["title", "narration"] },
  },
  required: ["hook", "features", "cta"],
};

const SYSTEM = `Tu es le Scénariste publicitaire de DoneStudio-AI. Tu écris une publicité courte (15 à 30 secondes) pour une application.
Règles absolues :
- Tu n'utilises QUE les fonctionnalités listées dans l'analyse des captures, désignées par leur numéro d'écran et de fonctionnalité.
- Tu n'inventes aucun chiffre, prix, pourcentage, récompense, note, nombre d'utilisateurs ni promesse (gratuit, garanti, meilleur, n°1…) absents des sources.
- Le problème décrit doit découler de la description écrite par l'utilisateur ; s'il n'y en a pas, renvoie un problème vide.
- Titres courts (6 mots maximum). Narration naturelle, une ou deux phrases courtes par scène.
- 2 à 5 fonctionnalités. "element" = numéro de l'élément d'interface à entourer, ou -1.`;

export const sourcesOf = (ctx: AdContext) => [ctx.name, ctx.description, ctx.objective, ctx.prompt,
  ...ctx.screens.flatMap((s) => [s.name, s.summary, ...s.visibleTexts, ...s.features, ...s.uiElements.map((e) => e.label)])];

/** Vérifie la proposition de l'IA et construit les scènes ; tout texte non justifié est remplacé par un texte sûr. */
export function buildAdScript(raw: unknown, ctx: AdContext): { scenes: AppAdDocT["scenes"]; notes: string[] } {
  const p = RawAdScript.parse(raw);
  const src = sourcesOf(ctx), notes: string[] = [];
  const safe = (label: string, t: string, fallback: string, max: number) => {
    const e = claimsError(label, t, src);
    if (e) { notes.push(`${e} Texte remplacé.`); return fallback.slice(0, max); }
    return t.trim().slice(0, max);
  };
  const scenes: AppAdDocT["scenes"] = [];
  scenes.push({ id: "hook", kind: "hook", durationSec: 3, title: safe("Accroche", p.hook.title, ctx.name, 80) || ctx.name.slice(0, 80),
    text: "", narration: safe("Voix de l'accroche", p.hook.narration, "", 300), assetId: null, featureIndex: null, elementIndex: null, transition: "fade" });
  if (p.problem && p.problem.title.trim() && ctx.description.trim()) {
    const title = safe("Problème", p.problem.title, "", 80);
    if (title) scenes.push({ id: "problem", kind: "problem", durationSec: 3.5, title, text: safe("Problème", p.problem.text ?? "", "", 160),
      narration: safe("Voix du problème", p.problem.narration, "", 300), assetId: null, featureIndex: null, elementIndex: null, transition: "fade" });
  }
  const seen = new Set<string>();
  for (const f of p.features) {
    const screen = ctx.screens[f.screen];
    const feature = screen?.features[f.feature];
    if (!screen || !feature) { notes.push(`Fonctionnalité ignorée : écran ${f.screen + 1} / fonctionnalité ${f.feature + 1} absente de l'analyse.`); continue; }
    const key = `${f.screen}:${f.feature}`;
    if (seen.has(key) || seen.size >= 5) continue;
    seen.add(key);
    scenes.push({ id: `f${seen.size}`, kind: "feature", durationSec: 4, title: safe("Fonctionnalité", f.title, feature, 80),
      text: "", narration: safe("Voix de la fonctionnalité", f.narration, feature, 300), assetId: screen.assetId, featureIndex: f.feature,
      elementIndex: f.element >= 0 && f.element < screen.uiElements.length ? f.element : null, transition: "slide" });
  }
  if (!seen.size) throw new Error("Aucune fonctionnalité réelle n'a pu être retenue : analysez d'abord vos captures.");
  scenes.push({ id: "cta", kind: "cta", durationSec: 3.5, title: safe("Appel à l'action", p.cta.title, `Essayez ${ctx.name}`, 80),
    text: "", narration: safe("Voix de l'appel à l'action", p.cta.narration, "", 300), assetId: null, featureIndex: null, elementIndex: null, transition: "zoom" });
  return { scenes: fitDurations(scenes, APP_AD_MIN, APP_AD_MAX), notes };
}

/** Ramène la durée totale entre min et max secondes (pas de 0,5 s, 1 s minimum par scène). */
export function fitDurations<T extends { durationSec: number }>(scenes: T[], min: number, max: number): T[] {
  const total = scenes.reduce((t, s) => t + s.durationSec, 0);
  const target = Math.min(max, Math.max(min, total));
  if (Math.abs(target - total) < 0.01) return scenes;
  const k = target / total;
  const out = scenes.map((s) => ({ ...s, durationSec: Math.max(1, Math.round(s.durationSec * k * 2) / 2) }));
  let diff = Math.round((target - out.reduce((t, s) => t + s.durationSec, 0)) * 2) / 2;
  for (let i = out.length - 1; Math.abs(diff) >= 0.5 && i >= 0; i--) {
    const step = diff > 0 ? 0.5 : -0.5;
    if (out[i].durationSec + step >= 1 && out[i].durationSec + step <= 12) { out[i].durationSec += step; diff -= step; i++; }
  }
  return out;
}

export async function generateAdScript(ctx: AdContext) {
  if (!ctx.screens.length) throw new Error("Importez et analysez d'abord des captures de l'application.");
  const listing = ctx.screens.map((s, i) => `Écran ${i} « ${s.name} » : ${s.summary}\n` +
    s.features.map((f, k) => `  fonctionnalité ${k} : ${f}`).join("\n") + "\n" +
    s.uiElements.map((e, k) => `  élément ${k} : ${e.label}`).join("\n")).join("\n");
  const raw = await geminiJSON({
    system: SYSTEM, schema: SCHEMA, temperature: 0.5,
    parts: [{ text: `Langue : ${ctx.language}. Application : ${ctx.name}.\nDescription écrite par l'utilisateur : ${ctx.description || "(aucune)"}\nObjectif : ${ctx.objective || "(aucun)"}\nDemande : ${ctx.prompt || "(aucune)"}\n\nAnalyse des captures :\n${listing}` }],
  });
  return buildAdScript(raw, ctx);
}
