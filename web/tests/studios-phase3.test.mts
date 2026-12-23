// Phase 3 : les 5 studios. Anti-invention, documents zod, plans de rendu, limites serveur, temps forts, détourage.
import { readFileSync, existsSync } from "node:fs";
import { unsupportedClaims } from "../src/lib/claims";
import { buildAdScript, fitDurations, type AdContext } from "../src/lib/ad-script";
import { buildProductScript, type ProductContext } from "../src/lib/product-analysis";
import { parseElements } from "../src/lib/elements-ai";
import { contains, maskPolygon } from "../src/lib/contour";
import { spotsFor } from "../src/lib/spots";
import { PlaceAnswer } from "../src/lib/place-ai";
import { DECORS, DECOR_IDS } from "../src/lib/library";
import { checkDoc, DOCS, emptyDoc, projectDuration, type AssetInfo } from "../src/lib/studio-docs";
import { parseProbe, limitError } from "../src/lib/media-probe";
import { replicate, bria, pickProvider, bgConfig, trustedOutput } from "../src/lib/bg-removal";
import { cleanSegments } from "../src/lib/transcribe";
import { STUDIOS, openTo } from "../src/lib/studios";
import { cardsFor, DEFAULT_CARDS } from "../src/lib/hero";
import { AppAdProps, BirthdayProps, ProductAdProps, MusicClipProps, CreatorProps } from "../../src/schemas/studios";
// @ts-ignore script Node du moteur vidéo
import { analyzeBeats, buildCuts } from "../../scripts/beats.mjs";

const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/* ---------- Garde anti-invention ---------- */
ok("garde : chiffre absent des sources refusé", unsupportedClaims("Plus de 10 000 utilisateurs", ["Une appli de notes"]).includes("10"));
ok("garde : chiffre présent dans les sources accepté", unsupportedClaims("Rechargeable en 2 heures", ["Rechargeable en 2 heures"]).length === 0);
ok("garde : « gratuit » inventé refusé", unsupportedClaims("Application gratuite", ["Gérez vos tâches"]).includes("gratuite"));
ok("garde : « meilleur » inventé refusé", unsupportedClaims("La meilleure appli", ["Gérez vos tâches"]).includes("meilleure"));
ok("garde : promesse écrite par l'utilisateur acceptée", unsupportedClaims("Livraison gratuite", ["livraison gratuite dès l'achat"]).length === 0);
ok("garde : prix inventé refusé", unsupportedClaims("Seulement 19 €", ["Lampe douce"]).length >= 2);
ok("garde : pourcentage inventé refusé", unsupportedClaims("-50% aujourd'hui", ["Lampe"]).includes("50"));
ok("garde : texte simple accepté", unsupportedClaims("Organisez vos journées", ["Planning"]).length === 0);

/* ---------- Script de publicité d'application ---------- */
const adCtx: AdContext = { name: "Tâchio", description: "Pour les étudiants débordés.", objective: "", prompt: "", language: "fr", screens: [
  { assetId: U(1), name: "Accueil", summary: "Liste des tâches", visibleTexts: ["Mes tâches", "Ajouter"], features: ["Ajouter une tâche", "Cocher une tâche faite"], uiElements: [{ label: "Bouton Ajouter" }] },
  { assetId: U(2), name: "Agenda", summary: "Agenda", visibleTexts: ["Semaine"], features: ["Voir la semaine"], uiElements: [] },
] };
const ad = buildAdScript({
  hook: { title: "Fini le stress", narration: "Vos tâches enfin rangées." },
  problem: { title: "Débordé ?", text: "Trop de choses à retenir", narration: "Trop de choses à retenir." },
  features: [
    { screen: 0, feature: 0, element: 0, title: "Ajoutez en 1 clic", narration: "Ajoutez une tâche." },
    { screen: 1, feature: 0, element: 5, title: "Voir la semaine", narration: "Toute la semaine d'un coup d'œil." },
    { screen: 3, feature: 0, title: "Synchronisation cloud", narration: "Tout est synchronisé." },
    { screen: 0, feature: 9, title: "Mode hors ligne", narration: "Même sans réseau." },
  ],
  cta: { title: "Téléchargez Tâchio gratuitement", narration: "Essayez Tâchio." },
}, adCtx);
const feats = ad.scenes.filter((s) => s.kind === "feature");
ok("pub appli : fonctionnalités inventées (écran ou numéro absents) ignorées", feats.length === 2 && feats.every((s) => s.assetId && s.featureIndex != null));
ok("pub appli : « 1 clic » refusé → texte de l'analyse recopié", feats[0].title === "Ajouter une tâche");
ok("pub appli : « gratuitement » refusé dans l'appel à l'action", !/gratuit/i.test(ad.scenes[ad.scenes.length - 1].title));
ok("pub appli : élément hors liste ignoré", feats[1].elementIndex === null && feats[0].elementIndex === 0);
const adTotal = ad.scenes.reduce((t, s) => t + s.durationSec, 0);
ok(`pub appli : durée totale entre 15 et 30 s (${adTotal} s)`, adTotal >= 15 && adTotal <= 30);
ok("pub appli : notes expliquent les refus", ad.notes.length >= 3);
let threw = false; try { buildAdScript({ hook: { title: "a", narration: "" }, features: [{ screen: 7, feature: 0, title: "x", narration: "" }], cta: { title: "b", narration: "" } }, adCtx); } catch { threw = true; }
ok("pub appli : aucune fonctionnalité réelle → refus", threw);
const fit = fitDurations([{ durationSec: 3 }, { durationSec: 4 }], 15, 30);
ok("durées ramenées à 15 s minimum", fit.reduce((t, s) => t + s.durationSec, 0) === 15);

/* ---------- Analyse produit ---------- */
const pCtx: ProductContext = { productName: "Lampe Lune", description: "", features: ["Rechargeable par USB", "Lumière chaude"], price: "", audience: "Parents", language: "fr",
  media: [{ assetId: U(3), kind: "image", filename: "a.jpg" }, { assetId: U(4), kind: "video", filename: "b.mp4" }] };
const prod = buildProductScript({
  visible: [{ media: 0, facts: ["Lampe ronde blanche", "Autonomie de 40 heures"] }],
  hooks: ["Une lumière douce pour le soir", "La meilleure lampe du monde", "Garantie 5 ans"],
  scenes: [{ media: 0, title: "Une lumière douce", text: "Rechargeable par USB", narration: "Elle se recharge par USB.", showPrice: true },
    { media: 1, title: "Seulement 29 €", text: "", narration: "", showPrice: true }],
  cta: "Commander",
}, pCtx);
ok("produit : fait « visible » avec chiffre inventé écarté", prod.visible.length === 1 && prod.visible[0] === "Lampe ronde blanche");
ok("produit : accroches avec promesse inventée refusées", prod.hooks.length === 1 && prod.hooks[0].startsWith("Une lumière"));
ok("produit : prix inventé dans un titre refusé", !prod.scenes.some((s) => /29/.test(s.title)));
ok("produit : sans prix saisi, le prix n'est jamais affiché", prod.scenes.every((s) => !s.showPrice));
const prod2 = buildProductScript({ visible: [], hooks: [], scenes: [{ media: 0, title: "Lampe Lune", narration: "" }], cta: "" }, { ...pCtx, price: "39 €" });
ok("produit : avec prix saisi, prix affiché sur une scène", prod2.scenes.some((s) => s.showPrice) && prod2.cta === "Commander");

/* ---------- Documents zod et plans de rendu ---------- */
const img = (id: number, extra: Partial<AssetInfo> = {}): AssetInfo => ({ id: U(id), kind: "image", storage_path: `u/p/${id}.jpg`, filename: `${id}.jpg`, meta: { width: 1080, height: 1920 }, ...extra });
const vid = (id: number, sec: number): AssetInfo => ({ id: U(id), kind: "video", storage_path: `u/p/${id}.mp4`, filename: `${id}.mp4`, meta: { durationSec: sec, width: 720, height: 1280, hasAudio: true } });
const aud = (id: number, sec: number): AssetInfo => ({ id: U(id), kind: "audio", storage_path: `u/p/${id}.mp3`, filename: `${id}.mp3`, meta: { durationSec: sec } });
const assets = [img(1, { analysis: { features: ["Ajouter une tâche"], uiElements: [{ label: "Ajouter", x: 0.1, y: 0.2, w: 0.3, h: 0.1 }] } }), img(2), vid(3, 8), aud(4, 95), vid(5, 75), vid(6, 20)];

const appDoc = DOCS.app_ad.parse({ studio: "app_ad", format: "9:16", appName: "Tâchio", music: { source: "library", id: "elan" }, scenes: [
  { id: "a", kind: "hook", durationSec: 4, title: "Fini le stress" },
  { id: "b", kind: "feature", durationSec: 6, title: "Ajouter une tâche", assetId: U(1), featureIndex: 0, elementIndex: 0 },
  { id: "c", kind: "cta", durationSec: 6, title: "Essayez" }] });
const app = checkDoc(appDoc, assets);
ok("pub appli : document valide → plan", app.errors.length === 0 && Boolean(app.plan));
ok("pub appli : plan conforme au schéma de la composition", AppAdProps.safeParse(app.plan).success);
ok("pub appli : cadre de l'élément repris de l'analyse", JSON.stringify((app.plan as any).scenes[1].highlight) === JSON.stringify({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 }));
ok("pub appli : musique de la bibliothèque", (app.plan as any).music.src === "library:elan");
const appShort = checkDoc({ ...appDoc, scenes: appDoc.scenes.map((s) => ({ ...s, durationSec: 2 })) }, assets);
ok("pub appli : moins de 15 s refusé", appShort.errors.some((e) => e.includes("15")) && !appShort.plan);
const appBadFeat = checkDoc({ ...appDoc, scenes: appDoc.scenes.map((s) => (s.id === "b" ? { ...s, featureIndex: 4 } : s)) }, assets);
ok("pub appli : fonctionnalité absente de l'analyse refusée", appBadFeat.errors.some((e) => e.includes("absente")));
ok("pub appli : format 1:1 refusé par zod", !DOCS.app_ad.safeParse({ ...appDoc, format: "1:1" }).success);
ok("pub appli : voix obsolète non utilisée", !("voice" in (checkDoc({ ...appDoc, scenes: appDoc.scenes.map((s, i) => i === 0 ? { ...s, narration: "Nouveau texte", audio: { assetId: U(9), storagePath: "v.wav", durationSec: 2, text: "Ancien", voice: "Kore", tone: "calme", speed: 1, model: "m", subtitles: [], generatedAt: "x" } } : s) }, assets).plan as any).scenes[0]));

const bday = DOCS.birthday.parse({ studio: "birthday", format: "1:1", theme: "festive", name: "Camille", message: "Bon anniversaire !",
  music: { source: "upload", assetId: U(4), rights: true }, items: [{ assetId: U(2), durationSec: 4 }, { assetId: U(3), durationSec: 12, volume: 0.5 }] });
const b = checkDoc(bday, assets);
ok("anniversaire : plan valide et conforme au schéma", !b.errors.length && BirthdayProps.safeParse(b.plan).success);
ok("anniversaire : durée d'une vidéo ramenée à sa durée réelle", (b.plan as any).items[1].durationSec === 8 && b.warnings.length === 1);
ok("anniversaire : musique importée sans « j'ai les droits » refusée", !DOCS.birthday.safeParse({ ...bday, music: { source: "upload", assetId: U(4), rights: false } }).success);
ok("anniversaire : média d'un autre projet refusé", checkDoc({ ...bday, items: [{ ...bday.items[0], assetId: U(99) }] }, assets).errors.length === 1);
ok("anniversaire : thème inconnu refusé", !DOCS.birthday.safeParse({ ...bday, theme: "disco" }).success);

const clip = DOCS.music_clip.parse({ studio: "music_clip", format: "16:9", ambiance: "neon", music: { assetId: U(4), rights: true, startSec: 10 }, items: [{ assetId: U(1) }, { assetId: U(3) }],
  lyrics: [{ start: 1, end: 3, text: "La la" }] });
const c = checkDoc(clip, assets);
ok("clip : plan valide (durée = musique − début)", !c.errors.length && c.totalSec === 85);
ok("clip : piste d'origine non bouclée", (c.plan as any).music.loop === false && (c.plan as any).music.startSec === 10);
ok("clip : droits obligatoires", !DOCS.music_clip.safeParse({ ...clip, music: { ...clip.music, rights: false } }).success);
const longClip = checkDoc({ ...clip, music: { ...clip.music, assetId: U(10), startSec: 0 } }, [...assets, aud(10, 400)]);
ok("clip : limité à 180 s", longClip.totalSec === 180 && longClip.warnings.length === 1);

const prodDoc = DOCS.product_ad.parse({ studio: "product_ad", format: "9:16", productName: "Lampe", cta: "Commander", scenes: [{ id: "a", assetId: U(2), durationSec: 4, title: "Douce", showPrice: true }] });
ok("produit : prix affiché sans prix saisi refusé", checkDoc(prodDoc, assets).errors.some((e) => e.includes("prix")));
const p2 = checkDoc({ ...prodDoc, price: "39 €" }, assets);
ok("produit : plan valide et conforme au schéma", !p2.errors.length && ProductAdProps.safeParse(p2.plan).success);
ok("produit : musique importée interdite (bibliothèque libre de droits seulement)", !DOCS.product_ad.safeParse({ ...prodDoc, music: { source: "upload", assetId: U(4), rights: true } }).success);

const cr = DOCS.creator.parse({ studio: "creator", format: "9:16", sourceAssetId: U(6), subtitles: [{ start: 0, end: 2, text: "Bonjour" }] });
const cr0 = checkDoc(cr, assets);
ok("créateur : sans clé ni masque → détourage gratuit par le moteur", !cr0.errors.length && (cr0.plan as any).mask === undefined && (cr0.plan as any).source.startsWith("media:"));
const cr2 = checkDoc(cr, assets, { maskPath: "u/p/detourage/j.mp4" });
ok("créateur : avec masque → plan (source, masque, décor)", !cr2.errors.length && (cr2.plan as any).mask === "media:u/p/detourage/j.mp4" && (cr2.plan as any).background === "decor:bureau-bleu");
ok("créateur : vidéo de plus de 60 s refusée", checkDoc({ ...cr, sourceAssetId: U(5) }, assets, { maskPath: "m.mp4" }).errors.some((e) => e.includes("60")));
ok("créateur : décor inconnu refusé", !DOCS.creator.safeParse({ ...cr, background: { source: "library", id: "plage-celebre" } }).success);
ok("créateur : props finales conformes au schéma", CreatorProps.safeParse({ format: "9:16", durationSec: 20, video: { src: "x.mp4" }, subtitles: [], palette: (cr2.plan as any).palette }).success);
ok("clip : props finales conformes au schéma", MusicClipProps.safeParse({ format: "1:1", ambiance: "neon", music: { src: "a.mp3" }, durationSec: 4, beats: [0.5, 1], cuts: [{ media: { type: "image", src: "a.jpg" }, startSec: 0, durationSec: 4 }] }).success);

for (const s of ["app_ad", "birthday", "music_clip", "product_ad", "creator"] as const) {
  const r = DOCS[s].safeParse(emptyDoc(s, "9:16", "Projet"));
  ok(`document de départ ${s} : ${s === "birthday" || s === "music_clip" ? "incomplet (à remplir)" : "valide"}`, s === "birthday" || s === "music_clip" ? !r.success : r.success);
}
ok("durée enregistrée en base : valeur autorisée", projectDuration(22) === 30 && projectDuration(61) === 90 && projectDuration(400) === 180);

/* ---------- Limites mesurées côté serveur ---------- */
const probe = parseProbe(`Input #0, mov,mp4
  Duration: 00:01:05.50, start: 0.000000, bitrate: 2000 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1920x1080 [SAR 1:1 DAR 16:9], 30 fps
    Side data:
      displaymatrix: rotation of -90.00 degrees
  Stream #0:1[0x2](und): Audio: aac (LC), 48000 Hz, stereo`);
ok("mesure : durée, taille pivotée et son lus", probe.durationSec === 65.5 && probe.width === 1080 && probe.height === 1920 && probe.hasAudio === true);
ok("limite : vidéo créateur > 60 s refusée", (limitError("video", probe, "creator") ?? "").includes("60"));
ok("limite : même vidéo acceptée pour l'anniversaire", limitError("video", probe, "birthday") === null);
ok("limite : vidéo créateur sans son refusée", (limitError("video", { durationSec: 10, hasAudio: false }, "creator") ?? "").includes("son"));
ok("limite : durée illisible refusée", limitError("audio", {}, "music_clip") !== null);

/* ---------- Détourage (fournisseurs interchangeables) ---------- */
delete process.env.REPLICATE_API_TOKEN; delete process.env.BRIA_API_KEY;
ok("détourage : sans clé → non configuré, état affiché", pickProvider() === null && bgConfig().every((c) => !c.configured) && bgConfig()[0].envVar === "REPLICATE_API_TOKEN");
process.env.BRIA_API_KEY = "test";
ok("détourage : Bria seul configuré → secours utilisé", pickProvider()?.id === "bria");
process.env.REPLICATE_API_TOKEN = "test";
ok("détourage : Replicate prioritaire", pickProvider()?.id === "replicate" && pickProvider("bria")?.id === "bria");
ok("détourage : estimation du coût affichée avant lancement", replicate.estimateUsd(60) > 0 && replicate.estimateUsd(60) < 1 && bria.estimateUsd(10) === 0.4);
const calls: string[] = [];
const fake = (async (url: string, init?: RequestInit) => {
  calls.push(`${init?.method ?? "GET"} ${url}`);
  if (url.includes("/models/")) return new Response(JSON.stringify({ latest_version: { id: "v123" } }));
  if (url.endsWith("/predictions")) { const b = JSON.parse(String(init?.body)); return new Response(JSON.stringify({ id: b.version === "v123" && b.input.output_type === "alpha-mask" ? "pred1" : "" })); }
  return new Response(JSON.stringify({ status: "succeeded", output: "https://replicate.delivery/x/mask.mp4" }));
}) as unknown as typeof fetch;
const started = await replicate.start("https://exemple.test/v.mp4", fake);
const st = await replicate.status(started.externalId, fake);
ok("détourage : Replicate lancé (dernière version, masque alpha) puis terminé", started.externalId === "pred1" && st.state === "done" && calls.length === 3);
ok("détourage : résultat accepté seulement depuis les domaines des fournisseurs", trustedOutput("https://replicate.delivery/x/mask.mp4") && !trustedOutput("https://pirate.example/x.mp4") && !trustedOutput("http://replicate.delivery/x"));
const runningState = await replicate.status("p", (async () => new Response(JSON.stringify({ status: "processing" }))) as unknown as typeof fetch);
ok("détourage : état « en cours » remonté", runningState.state === "running");
delete process.env.REPLICATE_API_TOKEN; delete process.env.BRIA_API_KEY;

/* ---------- Sous-titres automatiques ---------- */
const cues = cleanSegments({ segments: [{ start: 2, end: 4, text: "deuxième" }, { start: 0, end: 2.2, text: "première phrase" }, { start: 50, end: 60, text: "hors durée" }] }, 10);
ok("sous-titres : triés, sans chevauchement, dans la durée réelle", cues.length === 2 && cues[0].text === "première phrase" && cues[1].start >= cues[0].end && cues.every((c) => c.end <= 10));
ok("sous-titres : réponse mal formée → vide (repli)", cleanSegments({ nope: 1 }, 10).length === 0);

/* ---------- Temps forts (sans IA) et coupes ---------- */
const lib = JSON.parse(readFileSync(new URL("../public/music/library.json", import.meta.url), "utf8")) as { id: string; bpm: number }[];
for (const t of lib) {
  const r = await analyzeBeats(new URL(`../public/music/${t.id}.mp3`, import.meta.url).pathname);
  const P = 60 / t.bpm;
  const err = Math.max(...r.beats.map((x: number) => Math.abs(x - Math.round(x / P) * P)));
  ok(`temps forts « ${t.id} » : ${r.bpm} BPM (réel ${t.bpm}), écart max ${(err * 1000).toFixed(0)} ms < 1 image`, Math.abs(r.bpm - t.bpm) < 1 && err < 1 / 30);
}
const beats = Array.from({ length: 20 }, (_, i) => +(0.5 + i * 0.5).toFixed(3));
const cuts = buildCuts({ beats, durationSec: 10.2, beatsPerCut: 2, items: [{ media: { type: "image" } }, { media: { type: "video", durationSec: 0.8 } }, { media: { type: "image" }, beats: 4 }] });
ok("coupes : chaque coupe commence sur un temps (ou à 0)", cuts.every((c: any, i: number) => (i === 0 ? c.startSec === 0 : beats.includes(c.startSec))));
ok("coupes : sans trou ni chevauchement jusqu'à la fin", cuts.every((c: any, i: number) => i === 0 || Math.abs(cuts[i - 1].startSec + cuts[i - 1].durationSec - c.startSec) < 1e-6) && Math.abs(cuts.at(-1).startSec + cuts.at(-1).durationSec - 10.2) < 1e-6);
ok("coupes : vidéo plus courte que sa coupe raccourcie à 1 temps", cuts[1].durationSec <= 0.8 + 1e-6);
ok("coupes : durée propre d'un média respectée (4 temps)", Math.abs(cuts[2].durationSec - 2) < 1e-6);

/* ---------- Bibliothèques et accès ---------- */
ok("décors : au moins 25, titres et identifiants cohérents", DECORS.length >= 25 && DECORS.map((d) => d.id).join() === DECOR_IDS.join());
ok("4 musiques originales présentes", lib.length === 4 && lib.every((t) => existsSync(new URL(`../public/music/${t.id}.mp3`, import.meta.url))));
for (const d of DECOR_IDS)
  ok(`décor « ${d} » présent (image et vignette)`, existsSync(new URL(`../public/decors/${d}.jpg`, import.meta.url)) && existsSync(new URL(`../public/decors/${d}-mini.webp`, import.meta.url)));
ok("formats : 9:16 et 16:9 pour la pub appli, 3 formats ailleurs", STUDIOS.find((s) => s.id === "app_ad")!.formats.join() === "9:16,16:9" && STUDIOS.filter((s) => s.adminOnly && s.id !== "app_ad").every((s) => s.formats.length === 3));
ok("accueil : non-admin → « Bientôt », admin → « Démarrer »", DEFAULT_CARDS.find((s) => s.primary.href.endsWith("birthday"))!.primary.label === "Bientôt" && cardsFor(true).find((s) => s.primary.href.endsWith("birthday"))!.primary.href === "/projects/new?studio=birthday");
ok("accès : non-admin n'ouvre aucun nouveau studio", STUDIOS.filter((s) => s.adminOnly).every((s) => !openTo(s, false)));

/* ---------- Détourage : réglages transmis au moteur ---------- */
{
  const vid = (width: number, height: number) => [{ id: U(6), kind: "video", storage_path: "u/p/v.mp4", filename: "v.mp4", meta: { durationSec: 10, width, height, hasAudio: true } }] as any;
  const base = DOCS.creator.parse({ studio: "creator", format: "9:16", sourceAssetId: U(6) });
  const p: any = checkDoc(base, vid(1080, 1920), {}).plan;
  ok("détourage : réglages par défaut (auto, objets et contrôle désactivés)", p.quality === "auto" && p.keepObjects === false && p.debugViews === false);
  const q: any = checkDoc({ ...base, quality: "quality", keepObjects: true, debugViews: true }, vid(1080, 1920), {}).plan;
  ok("détourage : choix de l'utilisateur transmis", q.quality === "quality" && q.keepObjects && q.debugViews);
  ok("détourage : réglage inconnu refusé", !DOCS.creator.safeParse({ ...base, quality: "turbo" }).success);
  ok("cadrage : vidéo horizontale en 9:16 signalée, pas en 16:9", checkDoc(base, vid(1920, 1080), {}).warnings.some((w) => w.includes("horizontale")) && !checkDoc({ ...base, format: "16:9" }, vid(1920, 1080), {}).warnings.length);
}

/* ---------- Placement de la personne ---------- */
{
  const vid = [{ id: U(6), kind: "video", storage_path: "u/p/v.mp4", filename: "v.mp4", meta: { durationSec: 10, width: 1080, height: 1920, hasAudio: true } }] as any;
  const d0 = DOCS.creator.parse({ studio: "creator", format: "9:16", sourceAssetId: U(6) }), tri = [[0, 0], [1, 0], [1, 1]] as [number, number][];
  const p0: any = checkDoc(d0, vid, {}).plan, p1: any = checkDoc({ ...d0, placement: { x: 0.4, y: 0.6, w: 0.9, rot: 5, flip: true }, keep: [{ p: tri }], front: [{ p: tri }] }, vid, {}).plan;
  ok("placement : automatique par défaut, sans zone", p0.placement === null && p0.keep.length === 0 && p0.light && p0.shadow);
  ok("placement : position et zones transmises au moteur", p1.placement.x === 0.4 && p1.placement.flip && p1.keep.length === 1 && p1.front.length === 1);
  const bad = (x: object) => !DOCS.creator.safeParse({ ...d0, ...x }).success;
  ok("placement : valeurs hors limites refusées", bad({ placement: { x: 9, y: 0, w: 1, rot: 0, flip: false } }) && bad({ keep: [[[0, 0], [1, 1]]] }) && bad({ keep: Array(13).fill(tri) }) && bad({ front: [[[0, 0], [5, 0], [1, 1]]] }) && bad({ decorView: { x: 0, y: 0, zoom: 9 } }));
  ok("places : toutes dans l'image, décors existants", DECOR_IDS.every((id) => spotsFor(id).length >= 2 && spotsFor(id).every((s) => s.x > 0 && s.x < 1 && s.y > 0.3 && s.y <= 1 && s.h > 0.1 && s.h <= 1)));
  const a = { personPose: "standing", places: [{ label: "Canapé", pose: "sitting", x: 0.5, y: 0.8, h: 0.4 }] };
  ok("IA : réponse contrôlée, coordonnées absurdes refusées", PlaceAnswer.safeParse(a).success && !PlaceAnswer.safeParse({ ...a, places: [{ ...a.places[0], x: 40 }] }).success && !PlaceAnswer.safeParse({ personPose: "volante", places: [] }).success);
}

/* ---------- Cadrage automatique ---------- */
{
  const W = 192, disc = (cx: number, cy: number, r: number, m = new Float32Array(W * W).fill(-5)) => { for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const v = r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (v > -5) m[y * W + x] = Math.max(m[y * W + x], v); } return m; };
  const c = maskPolygon(disc(90, 50, 30), W, 192, 108, 160)!; const rs = c.p.map(([x, y]) => Math.hypot(x * 192 - 90, y * 108 - 50));
  ok(`contour d'un disque à moins d'une case (${Math.min(...rs).toFixed(1)}–${Math.max(...rs).toFixed(1)} pour 30, ${c.p.length} points)`, rs.every((r) => Math.abs(r - 30) < 1) && Math.abs(c.share - (Math.PI * 900) / (192 * 108)) < 0.005);
  const cut = maskPolygon(disc(0, 108, 40), W, 192, 108, 160)!; ok("objet coupé par le cadre : contour jusqu'au bord", cut.p.some(([x, y]) => x === 0 && y > 0.99) && cut.p.some(([x]) => x > 0.2));
  ok("plusieurs morceaux : le plus grand est gardé", maskPolygon(disc(150, 80, 8, disc(50, 50, 25)), W, 192, 108, 160)!.p.every(([x]) => x < 0.5));
  ok("rien de net : aucun contour", maskPolygon(new Float32Array(W * W).fill(-3), W, 192, 108, 160) === null);
  ok("limite de points respectée", maskPolygon(disc(90, 50, 45), W, 192, 108, 12)!.p.length <= 12);
  ok("point dans une zone", contains(c.p, 90 / 192, 50 / 108) && !contains(c.p, 0.9, 0.9));
  const z = (keep: unknown) => DOCS.creator.safeParse({ studio: "creator", format: "9:16", keep }), t: [number, number][] = [[0, 0], [1, 0], [1, 1]];
  const old = z([t]), now = z([{ p: t, at: [0.7, 0.4], t: 1.5 }]);
  ok("zones : anciens projets lus, objet cadré avec point et instant", old.success && old.data.keep[0].p.length === 3 && now.success && now.data.keep[0].t === 1.5 && !z([{ p: t, at: [4, 0] }]).success);
  const el = parseElements({ items: [{ label: "Table", box: [600, 0, 1000, 1000] }, { label: "Livre", box: [100, 100, 200, 200] }, { label: "Livre", box: [300, 100, 400, 200] }, { label: "Faux", box: [1, 2] }, { label: "Vide", box: [10, 10, 10, 10] }] });
  ok("liste de l'IA : mal formés écartés, doublons numérotés, coordonnées 0..1", el.map((e) => e.label).join() === "Table,Livre,Livre 2" && el[0].box.t === 0.6 && el[0].box.r === 1);
  let bad2 = false; try { parseElements({ rien: 1 }); } catch { bad2 = true; } ok("liste de l'IA : réponse inutilisable signalée", bad2);
  ok("traces : réglage normal par défaut, transmis au moteur", now.data!.clean === "normal" && !DOCS.creator.safeParse({ studio: "creator", format: "9:16", clean: "max" }).success);
  ok("modèles du cadrage présents, moteur hébergé par le site", ["worker.js", "image.onnx", "toucher.onnx", "ort.wasm.min.js", "ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"].every((f) => existsSync(new URL(`../public/cadrage/${f}`, import.meta.url))));
}

/* ---------- Aucune clé dans le code client ---------- */
const client = ["kit.tsx", "AppAdEditor.tsx", "BirthdayEditor.tsx", "MusicClipEditor.tsx", "ProductAdEditor.tsx", "CreatorEditor.tsx", "PlacementEditor.tsx", "StudioMedia.tsx", "ad-parts.tsx"]
  .map((f) => readFileSync(new URL(`../src/components/studio/${f}`, import.meta.url), "utf8")).join("\n");
ok("éditeurs : aucune lecture de variable d'environnement ni d'appel direct aux fournisseurs", !/process\.env|api\.replicate|bria-api|generativelanguage/.test(client));
ok("éditeurs : marqués « use client » et n'importent aucune bibliothèque serveur", !/@\/lib\/(gemini|bg-removal|media-probe|studio-access|tts|transcribe)/.test(client));

/* ---------- Mise en page : images entières ---------- */
{
  const video = (f: string) => readFileSync(new URL(`../../src/video/studios/${f}.tsx`, import.meta.url), "utf8");
  ok("média : entier sauf s'il a les proportions de l'écran", /Math\.abs\(Math\.log\(ratio/.test(video("common")) && /objectFit: "contain"/.test(video("common")));
  ok("publicité produit : image et texte dans deux zones séparées", /area=\{area\}/.test(video("ProductAd")));
  ok("moteur : dimensions lues dans le fichier", /imageSize\(fs\.readFileSync/.test(readFileSync(new URL("../../scripts/studio-render.mjs", import.meta.url), "utf8")));
}
