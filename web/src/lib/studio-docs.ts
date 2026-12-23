// Documents des studios (enregistrés dans storyboards.content), validés avec zod côté serveur.
// Le serveur vérifie aussi chaque média (appartenance au projet, type, durée réelle mesurée)
// puis construit le « plan » : les propriétés exactes de la composition Remotion,
// que scripts/studio-render.mjs rend sans rien inventer.
import { z } from "zod";
import { SceneAudio, VoiceSettings, DEFAULT_VOICE, type SceneAudioT } from "./voice";
import { DECOR_IDS, MUSIC_IDS } from "./library";
import type { StudioId } from "./studios";

export const MAX_TOTAL_SEC = 180;
export const CREATOR_MAX_SEC = 60;
export const APP_AD_MIN = 15, APP_AD_MAX = 30;
export const PRODUCT_AD_MAX = 60;

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur invalide");
export const Palette = z.object({ bg1: Hex, bg2: Hex, text: Hex, accent: Hex });
export const DEFAULT_PALETTE = { bg1: "#0b1a4a", bg2: "#2938e3", text: "#ffffff", accent: "#ffb01f" };
const Id = z.string().uuid();
const Transition = z.enum(["none", "fade", "slide", "zoom"]);
export const TRANSITION_LABEL = { none: "Coupe", fade: "Fondu", slide: "Glissement", zoom: "Zoom" } as const;
const Volume = z.number().min(0).max(1);
const Cue = z.object({ start: z.number().min(0), end: z.number().min(0), text: z.string().trim().min(1).max(200) })
  .refine((c) => c.end > c.start, "Sous-titre : la fin doit être après le début.");

/** Musique : bibliothèque libre de droits, ou fichier importé avec droits confirmés. */
export const MusicChoice = z.discriminatedUnion("source", [
  z.object({ source: z.literal("library"), id: z.enum(MUSIC_IDS), volume: Volume.default(0.5) }),
  z.object({ source: z.literal("upload"), assetId: Id, volume: Volume.default(0.6),
    rights: z.literal(true, { error: "Cochez « J'ai les droits sur cette musique »." }) }),
]);
export type MusicChoiceT = z.infer<typeof MusicChoice>;

const base = { format: z.enum(["16:9", "9:16", "1:1"]) };

/* ---------- Publicité application ---------- */
export const AppAdScene = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(["hook", "problem", "feature", "cta"]),
  durationSec: z.number().min(1).max(12),
  title: z.string().trim().min(1, "Chaque scène a besoin d'un titre.").max(80),
  text: z.string().trim().max(160).default(""),
  narration: z.string().trim().max(300).default(""),
  assetId: Id.nullable().default(null),
  featureIndex: z.number().int().min(0).nullable().default(null), // fonctionnalité de l'analyse de la capture
  elementIndex: z.number().int().min(0).nullable().default(null), // élément à entourer
  transition: Transition.default("fade"),
  audio: SceneAudio.nullable().optional(),
});
export const AppAdDoc = z.object({
  studio: z.literal("app_ad"), ...base, format: z.enum(["9:16", "16:9"]),
  appName: z.string().trim().min(1, "Nom de l'application manquant.").max(60),
  palette: Palette.default(DEFAULT_PALETTE),
  music: MusicChoice.nullable().default(null),
  voice: VoiceSettings.default(DEFAULT_VOICE),
  scenes: z.array(AppAdScene).min(2, "Au moins 2 scènes.").max(10, "10 scènes au maximum."),
});
export type AppAdDocT = z.infer<typeof AppAdDoc>;

/* ---------- Anniversaire ---------- */
export const THEMES = { elegante: "Élégante", festive: "Festive", romantique: "Romantique", familiale: "Familiale", moderne: "Moderne", luxueuse: "Luxueuse" } as const;
export const BirthdayDoc = z.object({
  studio: z.literal("birthday"), ...base,
  theme: z.enum(["elegante", "festive", "romantique", "familiale", "moderne", "luxueuse"]),
  name: z.string().trim().min(1, "Indiquez le prénom.").max(40),
  message: z.string().trim().max(240).default(""),
  titleSec: z.number().min(2).max(8).default(3),
  endSec: z.number().min(2).max(10).default(4),
  music: MusicChoice.nullable().default(null),
  items: z.array(z.object({
    assetId: Id, durationSec: z.number().min(1).max(30), caption: z.string().trim().max(80).default(""),
    volume: Volume.default(0), transition: Transition.default("fade"),
  })).min(1, "Ajoutez au moins une photo ou une vidéo.").max(60),
});
export type BirthdayDocT = z.infer<typeof BirthdayDoc>;

/* ---------- Clip musical ---------- */
export const AMBIANCES = { neon: "Néon", doux: "Doux", retro: "Rétro", noir_blanc: "Noir et blanc", energique: "Énergique" } as const;
export const MusicClipDoc = z.object({
  studio: z.literal("music_clip"), ...base,
  ambiance: z.enum(["neon", "doux", "retro", "noir_blanc", "energique"]),
  title: z.string().trim().max(60).default(""),
  artist: z.string().trim().max(60).default(""),
  music: z.object({
    assetId: Id, volume: Volume.default(1), startSec: z.number().min(0).default(0), endSec: z.number().positive().nullable().default(null),
    rights: z.literal(true, { error: "Cochez « J'ai les droits sur cette musique »." }),
  }),
  beatsPerCut: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(8)]).default(4),
  items: z.array(z.object({
    assetId: Id, beats: z.number().int().min(1).max(32).nullable().default(null),
    caption: z.string().trim().max(80).default(""), volume: Volume.default(0),
  })).min(1, "Ajoutez au moins une photo ou une vidéo.").max(100),
  lyrics: z.array(Cue).max(300).default([]),
});
export type MusicClipDocT = z.infer<typeof MusicClipDoc>;

/* ---------- Publicité produit ---------- */
export const ProductScene = z.object({
  id: z.string().min(1).max(40), assetId: Id, durationSec: z.number().min(1).max(12),
  title: z.string().trim().min(1, "Chaque scène a besoin d'un titre.").max(80),
  text: z.string().trim().max(160).default(""), narration: z.string().trim().max(300).default(""),
  transition: Transition.default("fade"), showPrice: z.boolean().default(false), volume: Volume.default(0),
  audio: SceneAudio.nullable().optional(),
});
export const ProductAdDoc = z.object({
  studio: z.literal("product_ad"), ...base,
  productName: z.string().trim().min(1, "Nom du produit manquant.").max(60),
  features: z.array(z.string().trim().min(1).max(120)).max(12).default([]), // caractéristiques écrites par l'utilisateur
  price: z.string().trim().max(30).default(""),
  audience: z.string().trim().max(160).default(""),
  cta: z.string().trim().min(1, "Appel à l'action manquant.").max(40).default("Commander"),
  hooks: z.array(z.string().max(120)).max(5).default([]), // propositions d'accroche
  palette: Palette.default(DEFAULT_PALETTE),
  music: z.object({ source: z.literal("library"), id: z.enum(MUSIC_IDS), volume: Volume.default(0.5) }).nullable().default(null),
  voice: VoiceSettings.default(DEFAULT_VOICE),
  scenes: z.array(ProductScene).max(12).default([]),
});
export type ProductAdDocT = z.infer<typeof ProductAdDoc>;

/* ---------- Vidéo créateur ---------- */
export const MAX_ZONES = 12, MAX_POINTS = 160;
const Pts = z.array(z.tuple([z.number().min(-0.01).max(1.01), z.number().min(-0.01).max(1.01)])).min(3).max(MAX_POINTS);
/** Zone : contour, et pour un objet cadré automatiquement le point touché (`at`) et l'instant (`t`), qui permettent de le suivre dans la vidéo. */
const Zone = z.union([Pts.transform((p) => ({ p })), z.object({ p: Pts, at: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(), t: z.number().min(0).max(600).optional(), label: z.string().trim().max(40).optional() })]);
export type ZoneT = { p: [number, number][]; at?: [number, number]; t?: number; label?: string };
const Zones = z.array(Zone).max(MAX_ZONES).default([]).transform((l): ZoneT[] => l);
export const CreatorDoc = z.object({
  studio: z.literal("creator"), ...base,
  sourceAssetId: Id.nullable().default(null),
  background: z.discriminatedUnion("source", [
    z.object({ source: z.literal("library"), id: z.enum(DECOR_IDS) }),
    z.object({ source: z.literal("upload"), assetId: Id }),
  ]).default({ source: "library", id: "bureau-bleu" }),
  title: z.string().trim().max(60).default(""),
  subtitlesOn: z.boolean().default(true),
  subtitles: z.array(Cue).max(400).default([]),
  palette: Palette.default(DEFAULT_PALETTE),
  quality: z.enum(["auto", "quality", "balanced", "performance"]).default("auto"),
  keepObjects: z.boolean().default(false), // second repérage, distinct du détourage de la personne
  debugViews: z.boolean().default(false), // vidéo de contrôle à quatre vues
  // Placement choisi à l'écran (null = automatique) et partie visible du décor : voir lib/placement.mjs.
  placement: z.object({ x: z.number().min(-0.5).max(1.5), y: z.number().min(-0.5).max(1.5), w: z.number().min(0.05).max(6), rot: z.number().min(-180).max(180), flip: z.boolean() }).nullable().default(null),
  decorView: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), zoom: z.number().min(1).max(3) }).default({ x: 0.5, y: 0.5, zoom: 1 }),
  keep: Zones, erase: Zones, // zones entourées sur la vidéo d'origine
  front: Zones, // éléments du décor qui passent devant la personne
  clean: z.enum(["normal", "strong", "off"]).default("normal"), // traces de l'ancien décor sur les contours
  light: z.boolean().default(true), shadow: z.boolean().default(true),
});
export const CLEAN_LABEL = { normal: "Normale (conseillée)", strong: "Forte (si un voile suit encore la personne)", off: "Aucune" } as const;
/** Réglages du détourage proposés à l'écran. */
export const CUT_QUALITY = {
  auto: "Automatique (conseillé)", quality: "Qualité maximale (plus lent)", balanced: "Équilibré", performance: "Rapide (détails fins moins précis)",
} as const;
export type CreatorDocT = z.infer<typeof CreatorDoc>;

export const DOCS = { app_ad: AppAdDoc, birthday: BirthdayDoc, music_clip: MusicClipDoc, product_ad: ProductAdDoc, creator: CreatorDoc } as const;
export type StudioDocId = keyof typeof DOCS;
export const isStudioDoc = (s: string): s is StudioDocId => s in DOCS;

/** Document de départ d'un nouveau projet de studio. */
export function emptyDoc(studio: StudioDocId, format: string, name: string): unknown {
  const f = format;
  switch (studio) {
    case "app_ad": return { studio, format: f === "16:9" ? "16:9" : "9:16", appName: name.slice(0, 60) || "Mon application", scenes: [
      { id: "s1", kind: "hook", durationSec: 3, title: name.slice(0, 80) || "Votre accroche" },
      { id: "s2", kind: "cta", durationSec: 3, title: "Essayez-la" }] };
    case "birthday": return { studio, format: f, theme: "festive", name: "", items: [] };
    case "music_clip": return { studio, format: f, ambiance: "neon", items: [] };
    case "product_ad": return { studio, format: f, productName: name.slice(0, 60), cta: "Commander", scenes: [] };
    case "creator": return { studio, format: f };
  }
}

/* ---------- Vérification des médias et plan de rendu ---------- */
export type AssetInfo = {
  id: string; kind: string; storage_path: string; filename: string;
  meta?: { durationSec?: number; width?: number; height?: number; hasAudio?: boolean } | null;
  analysis?: { features?: string[]; uiElements?: { label: string; x: number; y: number; w: number; h: number }[] } | null;
};
type Result = { errors: string[]; warnings: string[]; plan: Record<string, unknown> | null; totalSec: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
function mediaOf(a: AssetInfo) {
  const m = a.meta ?? {};
  return {
    type: a.kind === "video" ? "video" : "image", src: `media:${a.storage_path}`,
    ...(m.width ? { width: m.width } : {}), ...(m.height ? { height: m.height } : {}),
    ...(a.kind === "video" && m.durationSec ? { durationSec: m.durationSec } : {}),
  };
}
/** Voix à jour seulement (même texte que la narration) ; sinon la scène est rendue sans voix. */
function voiceOf(narration: string, audio: SceneAudioT | null | undefined) {
  if (!audio || audio.defect || audio.text !== narration.trim()) return null;
  return { src: `media:${audio.storagePath}`, durationSec: audio.durationSec, subtitles: audio.subtitles };
}
function musicPlan(m: MusicChoiceT | null, byId: Map<string, AssetInfo>, errors: string[]) {
  if (!m) return undefined;
  if (m.source === "library") return { src: `library:${m.id}`, volume: m.volume, startSec: 0, loop: true };
  const a = byId.get(m.assetId);
  if (!a || a.kind !== "audio") { errors.push("Musique : fichier introuvable dans ce projet."); return undefined; }
  return { src: `media:${a.storage_path}`, volume: m.volume, startSec: 0, loop: true };
}

/** Vérifie le document contre les médias réels du projet et construit le plan de rendu. */
export function checkDoc(doc: z.infer<(typeof DOCS)[StudioDocId]>, assets: AssetInfo[], extra: { maskPath?: string | null } = {}): Result {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const errors: string[] = [], warnings: string[] = [];
  const visual = (id: string, label: string) => {
    const a = byId.get(id);
    if (!a || (a.kind !== "image" && a.kind !== "video" && a.kind !== "logo")) { errors.push(`${label} : média introuvable dans ce projet.`); return null; }
    if (a.kind === "video" && !a.meta?.durationSec) { errors.push(`${label} : durée de la vidéo non mesurée, réimportez-la.`); return null; }
    return a;
  };
  let plan: Record<string, unknown> | null = null, totalSec = 0;

  if (doc.studio === "app_ad") {
    const scenes = doc.scenes.map((s, i) => {
      const label = `Scène ${i + 1}`;
      const a = s.assetId ? visual(s.assetId, label) : null;
      if (s.kind === "feature" && !a) errors.push(`${label} : une fonctionnalité doit montrer une capture.`);
      if (a && a.kind === "video") errors.push(`${label} : utilisez une capture d'écran (image).`);
      const voice = voiceOf(s.narration, s.audio);
      if (s.narration && !voice) warnings.push(`${label} : voix off à générer (texte modifié ou absent).`);
      const durationSec = Math.max(s.durationSec, voice ? Math.ceil(voice.durationSec * 10) / 10 : 0);
      if (s.kind === "feature" && a && s.featureIndex != null && !a.analysis?.features?.[s.featureIndex])
        errors.push(`${label} : fonctionnalité absente de l'analyse de cette capture.`);
      const el = a && s.elementIndex != null ? a.analysis?.uiElements?.[s.elementIndex] : null;
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      const highlight = el ? { x: clamp(el.x), y: clamp(el.y), w: clamp(el.w), h: clamp(el.h) } : null;
      return { id: s.id, kind: s.kind, durationSec, title: s.title, ...(s.text ? { text: s.text } : {}),
        ...(a ? { media: mediaOf(a) } : {}), ...(highlight ? { highlight } : {}), ...(voice ? { voice } : {}), transition: s.transition };
    });
    totalSec = r2(scenes.reduce((t, s) => t + s.durationSec, 0));
    if (totalSec < APP_AD_MIN || totalSec > APP_AD_MAX) errors.push(`Durée totale ${totalSec} s : une publicité d'application dure de ${APP_AD_MIN} à ${APP_AD_MAX} s.`);
    plan = { format: doc.format, fps: 30, appName: doc.appName, palette: doc.palette, ...(doc.music ? { music: musicPlan(doc.music, byId, errors) } : {}),
      scenes };
  }

  if (doc.studio === "birthday") {
    const items = doc.items.map((it, i) => {
      const a = visual(it.assetId, `Média ${i + 1}`);
      let d = it.durationSec;
      if (a?.kind === "video" && a.meta?.durationSec && d > a.meta.durationSec) { d = r2(Math.max(1, a.meta.durationSec)); warnings.push(`Média ${i + 1} : durée ramenée à celle de la vidéo (${d} s).`); }
      return a ? { media: mediaOf(a), durationSec: d, ...(it.caption ? { caption: it.caption } : {}), volume: it.volume, transition: it.transition } : null;
    }).filter(Boolean) as { durationSec: number }[];
    totalSec = r2(doc.titleSec + doc.endSec + items.reduce((t, s) => t + s.durationSec, 0));
    plan = { format: doc.format, fps: 30, theme: doc.theme, name: doc.name, message: doc.message, titleSec: doc.titleSec, endSec: doc.endSec,
      ...(doc.music ? { music: musicPlan(doc.music, byId, errors) } : {}), items };
  }

  if (doc.studio === "music_clip") {
    const a = byId.get(doc.music.assetId);
    const len = a?.meta?.durationSec;
    if (!a || a.kind !== "audio") errors.push("Musique : fichier introuvable dans ce projet.");
    else if (!len) errors.push("Musique : durée non mesurée, réimportez-la.");
    else {
      const start = Math.min(doc.music.startSec, Math.max(0, len - 3));
      const end = Math.min(len, doc.music.endSec ?? len);
      if (end - start < 3) errors.push("Le clip doit durer au moins 3 s.");
      totalSec = r2(Math.min(end - start, MAX_TOTAL_SEC));
      if (end - start > MAX_TOTAL_SEC) warnings.push(`Clip limité à ${MAX_TOTAL_SEC} s : la musique est coupée à ${r2(start + MAX_TOTAL_SEC)} s.`);
      const items = doc.items.map((it, i) => { const m = visual(it.assetId, `Média ${i + 1}`);
        return m ? { media: mediaOf(m), ...(it.beats ? { beats: it.beats } : {}), ...(it.caption ? { caption: it.caption } : {}), volume: it.volume } : null; }).filter(Boolean);
      plan = { format: doc.format, fps: 30, ambiance: doc.ambiance, ...(doc.title ? { title: doc.title } : {}), ...(doc.artist ? { artist: doc.artist } : {}),
        music: { src: `media:${a.storage_path}`, volume: doc.music.volume, startSec: start, loop: false }, endSec: r2(start + totalSec),
        beatsPerCut: doc.beatsPerCut, items, lyrics: doc.lyrics.filter((l) => l.start < totalSec) };
    }
  }

  if (doc.studio === "product_ad") {
    if (!doc.scenes.length) errors.push("Ajoutez des scènes (bouton « Proposer un script » ou « Ajouter une scène »).");
    const scenes = doc.scenes.map((s, i) => {
      const a = visual(s.assetId, `Scène ${i + 1}`);
      const voice = voiceOf(s.narration, s.audio);
      if (s.narration && !voice) warnings.push(`Scène ${i + 1} : voix off à générer (texte modifié ou absent).`);
      if (s.showPrice && !doc.price) errors.push(`Scène ${i + 1} : aucun prix saisi, impossible de l'afficher.`);
      const durationSec = Math.max(s.durationSec, voice ? Math.ceil(voice.durationSec * 10) / 10 : 0);
      return a ? { id: s.id, media: mediaOf(a), durationSec, title: s.title, ...(s.text ? { text: s.text } : {}), ...(voice ? { voice } : {}),
        transition: s.transition, showPrice: s.showPrice, volume: s.volume } : null;
    }).filter(Boolean) as { durationSec: number }[];
    totalSec = r2(scenes.reduce((t, s) => t + s.durationSec, 0));
    if (totalSec > PRODUCT_AD_MAX) errors.push(`Durée totale ${totalSec} s : ${PRODUCT_AD_MAX} s au maximum pour une publicité produit.`);
    plan = { format: doc.format, fps: 30, productName: doc.productName, ...(doc.price ? { price: doc.price } : {}), cta: doc.cta, palette: doc.palette,
      ...(doc.music ? { music: { src: `library:${doc.music.id}`, volume: doc.music.volume, startSec: 0, loop: true } } : {}), scenes };
  }

  if (doc.studio === "creator") {
    const a = doc.sourceAssetId ? byId.get(doc.sourceAssetId) : null;
    if (!a || a.kind !== "video") errors.push("Importez la vidéo où vous parlez (MP4).");
    else if (!a.meta?.durationSec) errors.push("Durée de la vidéo non mesurée, réimportez-la.");
    else if (a.meta.durationSec > CREATOR_MAX_SEC + 0.5) errors.push(`Vidéo trop longue (${r2(a.meta.durationSec)} s) : ${CREATOR_MAX_SEC} s au maximum.`);
    let bg: string | null = null;
    if (doc.background.source === "library") bg = `decor:${doc.background.id}`;
    else { const b = byId.get(doc.background.assetId); if (!b || b.kind !== "image") errors.push("Décor importé introuvable."); else bg = `media:${b.storage_path}`; }
    // Une vidéo horizontale dans une sortie verticale laisse la personne petite : on ne coupe jamais le corps, on prévient.
    const shape = a?.meta?.width && a.meta.height ? a.meta.width / a.meta.height : null;
    if (shape && shape > 1.2 && doc.format === "9:16") warnings.push("Votre vidéo est horizontale : choisissez le format 16:9 pour que la personne reste grande. En vertical, elle sera plus petite pour ne pas couper le corps.");
    if (shape && shape < 0.8 && doc.format === "16:9") warnings.push("Votre vidéo est verticale : le format 9:16 garde le cadrage d'origine.");
    if (a && a.meta?.durationSec && bg) {
      totalSec = r2(a.meta.durationSec);
      plan = { format: doc.format, fps: 30, ...(doc.title ? { title: doc.title } : {}), palette: doc.palette,
        subtitles: doc.subtitlesOn ? doc.subtitles.filter((c) => c.start < totalSec) : [],
        source: `media:${a.storage_path}`, background: bg, quality: doc.quality, keepObjects: doc.keepObjects, debugViews: doc.debugViews,
        placement: doc.placement, decorView: doc.decorView, keep: doc.keep, erase: doc.erase, front: doc.front, light: doc.light, shadow: doc.shadow, clean: doc.clean,
        ...(extra.maskPath ? { mask: `media:${extra.maskPath}` } : {}) }; // sans masque : détourage gratuit par le moteur de rendu
    }
  }

  if (totalSec > MAX_TOTAL_SEC) errors.push(`Durée totale ${totalSec} s : ${MAX_TOTAL_SEC} s au maximum.`);
  return { errors, warnings, plan: errors.length ? null : plan, totalSec };
}

/** Durée enregistrée dans projects.duration_sec (valeurs autorisées par la base). */
export function projectDuration(sec: number): number {
  const allowed = [30, 60, 90, 120, 150, 180];
  return allowed.find((d) => d >= sec) ?? 180;
}

export type StudioDoc = z.infer<(typeof DOCS)[StudioDocId]>;
export const studioDocSchema = (s: StudioId) => (isStudioDoc(s) ? DOCS[s] : null);
