// Analyse produit (Gemini) : ce qui est visible sur les photos, plusieurs accroches, script de vente.
// Interdit d'inventer des caractéristiques, des prix ou des promesses : chaque texte est vérifié
// contre les sources (ce que l'utilisateur a écrit + ce qui est visible), le prix n'est affiché que s'il a été saisi.
import { z } from "zod";
import { geminiJSON } from "./gemini";
import { claimsError, unsupportedClaims } from "./claims";
import { PRODUCT_AD_MAX, type ProductAdDocT } from "./studio-docs";
import { fitDurations } from "./ad-script";

export type ProductMedia = { assetId: string; kind: "image" | "video"; filename: string; bytes?: Uint8Array; mime?: string };
export type ProductContext = { productName: string; description: string; features: string[]; price: string; audience: string; language: string; media: ProductMedia[] };

export const RawProduct = z.object({
  visible: z.array(z.object({ media: z.number().int(), facts: z.array(z.string().max(160)).max(8) })).max(20).default([]),
  hooks: z.array(z.string().max(200)).max(6),
  scenes: z.array(z.object({ media: z.number().int(), title: z.string().max(200), text: z.string().max(300).default(""), narration: z.string().max(600).default(""), showPrice: z.boolean().default(false) })).max(12),
  cta: z.string().max(80),
});

const SCHEMA = {
  type: "object",
  properties: {
    visible: { type: "array", items: { type: "object", properties: { media: { type: "integer" }, facts: { type: "array", items: { type: "string" } } }, required: ["media", "facts"] } },
    hooks: { type: "array", items: { type: "string" } },
    scenes: { type: "array", items: { type: "object", properties: {
      media: { type: "integer" }, title: { type: "string" }, text: { type: "string" }, narration: { type: "string" }, showPrice: { type: "boolean" },
    }, required: ["media", "title", "narration"] } },
    cta: { type: "string" },
  },
  required: ["visible", "hooks", "scenes", "cta"],
};

const SYSTEM = `Tu es le Scénariste publicitaire produit de DoneStudio-AI.
Règles absolues :
- "visible" : décris seulement ce qu'on VOIT sur chaque photo (couleur, forme, matière apparente, contexte). Aucune supposition.
- N'utilise comme caractéristiques QUE celles écrites par l'utilisateur ou visibles sur les photos.
- N'invente aucun chiffre, prix, pourcentage, avis, label, garantie ni promesse (gratuit, meilleur, n°1, garanti, prouvé…).
- Le prix n'apparaît jamais dans les textes : mets "showPrice": true sur la scène où il doit s'afficher, seulement si un prix est fourni.
- 3 accroches courtes et différentes. 3 à 6 scènes de 3 à 5 secondes, titres de 6 mots maximum, narration d'une ou deux phrases.
- "media" = numéro du média à montrer dans la scène.`;

export function productSources(ctx: ProductContext, visible: string[] = []) {
  return [ctx.productName, ctx.description, ctx.audience, ctx.price, ...ctx.features, ...visible];
}

/** Vérifie la proposition et construit les scènes. Les faits « visibles » eux-mêmes ne peuvent contenir ni chiffre ni promesse. */
export function buildProductScript(raw: unknown, ctx: ProductContext): { hooks: string[]; scenes: ProductAdDocT["scenes"]; cta: string; visible: string[]; notes: string[] } {
  const p = RawProduct.parse(raw);
  const notes: string[] = [];
  const user = productSources(ctx);
  const visible = p.visible.filter((v) => ctx.media[v.media]?.kind === "image").flatMap((v) => v.facts)
    .map((f) => f.trim()).filter((f) => f && unsupportedClaims(f, user).length === 0);
  const src = productSources(ctx, visible);
  const ok = (label: string, t: string) => { const e = claimsError(label, t, src); if (e) notes.push(e + " Texte refusé."); return !e; };
  const hooks = p.hooks.map((h) => h.trim().slice(0, 120)).filter((h) => h && ok("Accroche", h)).slice(0, 3);
  const scenes: ProductAdDocT["scenes"] = [];
  p.scenes.forEach((s, i) => {
    const m = ctx.media[s.media] ?? ctx.media[i % Math.max(1, ctx.media.length)];
    if (!m) return;
    const fallback = i === 0 ? ctx.productName : ctx.features[i - 1] ?? ctx.productName;
    const title = ok("Titre", s.title) ? s.title.trim().slice(0, 80) : fallback.slice(0, 80);
    scenes.push({ id: `s${i + 1}`, assetId: m.assetId, durationSec: 4, title: title || ctx.productName.slice(0, 80),
      text: s.text && ok("Texte", s.text) ? s.text.trim().slice(0, 160) : "",
      narration: s.narration && ok("Voix off", s.narration) ? s.narration.trim().slice(0, 300) : "",
      transition: i === 0 ? "fade" : (["slide", "zoom", "fade"] as const)[i % 3], showPrice: Boolean(ctx.price) && s.showPrice, volume: 0 });
  });
  if (!scenes.length) ctx.media.slice(0, 4).forEach((m, i) => scenes.push({ id: `s${i + 1}`, assetId: m.assetId, durationSec: 4,
    title: (i === 0 ? ctx.productName : ctx.features[i - 1] ?? ctx.productName).slice(0, 80), text: "", narration: "", transition: "fade", showPrice: false, volume: 0 }));
  if (ctx.price && !scenes.some((s) => s.showPrice)) scenes[scenes.length - 1].showPrice = true;
  const cta = ok("Appel à l'action", p.cta) && p.cta.trim() ? p.cta.trim().slice(0, 40) : "Commander";
  return { hooks, scenes: fitDurations(scenes, Math.min(10, scenes.length * 3), PRODUCT_AD_MAX), cta, visible, notes };
}

export async function analyzeProduct(ctx: ProductContext) {
  if (!ctx.media.length) throw new Error("Importez d'abord des photos ou vidéos du produit.");
  const parts: ({ text: string } | { inline_data: { mime_type: string; data: string } })[] = [{ text:
    `Langue : ${ctx.language}. Produit : ${ctx.productName}.\nDescription écrite par l'utilisateur : ${ctx.description || "(aucune)"}\n` +
    `Caractéristiques écrites par l'utilisateur :\n${ctx.features.map((f) => `- ${f}`).join("\n") || "(aucune)"}\n` +
    `Prix fourni : ${ctx.price ? "oui" : "non"}. Public cible : ${ctx.audience || "(non précisé)"}.\nMédias :` }];
  ctx.media.forEach((m, i) => {
    if (m.kind === "image" && m.bytes && m.mime) { parts.push({ text: `Média ${i} (photo) :` }); parts.push({ inline_data: { mime_type: m.mime, data: Buffer.from(m.bytes).toString("base64") } }); }
    else parts.push({ text: `Média ${i} : vidéo « ${m.filename} » (non analysée, à utiliser sans la décrire).` });
  });
  const raw = await geminiJSON({ system: SYSTEM, schema: SCHEMA, parts, temperature: 0.6, timeoutMs: 180_000 });
  return buildProductScript(raw, ctx);
}
