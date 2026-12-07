import fs from "node:fs";
import sharp from "sharp";
import {
  contrast, bestTextColor, hsl, INK, WHITE, MIN_CONTRAST, minContrast, frameStyle, legacyBackground, colorName, accentColor,
} from "../src/lib/color";
import { extractPalette } from "../src/lib/palette";
import {
  backgroundCandidates, sanitizeBackground, pickCandidate, LEGACY_BACKGROUND, tooCloseToScreens, screensDominant,
} from "../src/lib/background";
import { StoryboardDoc, toRenderStoryboard } from "../src/lib/storyboard";
import { buildStoryboard } from "../src/lib/scenarist";
import { Storyboard as RemotionStoryboard, backgroundOf } from "../../src/schemas/storyboard";

const ok = (n: string, c: boolean, extra = "") => { console.log(c ? "OK   " : "ÉCHEC", n, extra); if (!c) process.exitCode = 1; };
const throws = (f: () => unknown) => { try { f(); return false; } catch { return true; } };

// ---------- 1. Contraste WCAG ----------
ok("contraste blanc/noir = 21:1", Math.abs(contrast("#ffffff", "#000000") - 21) < 0.01);
ok("contraste #777777 sur blanc ≈ 4.48 (< 4.5)", Math.abs(contrast("#777777", "#ffffff") - 4.48) < 0.01);
ok("contraste symétrique", contrast("#123456", "#abcdef") === contrast("#abcdef", "#123456"));
ok("texte presque noir sur blanc", bestTextColor(["#ffffff"]) === INK);
ok("texte blanc sur bleu nuit", bestTextColor(["#0b0f1a"]) === WHITE);
ok("dégradé blanc → noir : aucun texte lisible", bestTextColor(["#ffffff", "#000000"]) === null);
ok("noms de couleurs", colorName("#0b1a3a") === "bleu nuit" && colorName("#bfe3ff") === "bleu ciel" && colorName("#f5f3ee") === "blanc cassé" && colorName("#d32f2f") === "rouge");

// ---------- 2. Palettes extraites de vraies images ----------
// Images de test : fond + bandeau + bouton, comme une capture d'application.
async function makeShot(bg: string, band: string, button: string, format: "png" | "jpeg" = "png") {
  const w = 360, h = 720;
  const rect = (fill: string, x: number, y: number, rw: number, rh: number) =>
    ({ input: Buffer.from(`<svg width="${rw}" height="${rh}"><rect width="100%" height="100%" fill="${fill}"/></svg>`), left: x, top: y });
  const img = sharp({ create: { width: w, height: h, channels: 3, background: bg } })
    .composite([rect(band, 0, 0, w, 110), rect(button, 40, 600, 280, 60)]);
  return new Uint8Array(await (format === "png" ? img.png() : img.jpeg({ quality: 85 })).toBuffer());
}
fs.mkdirSync("tests/fixtures", { recursive: true });
const shots = {
  claire: await makeShot("#f7f7f2", "#2f80ed", "#2f80ed"),
  sombre: await makeShot("#0f1420", "#1c2333", "#00c2a8"),
  rouge: await makeShot("#d32f2f", "#b71c1c", "#ffffff", "jpeg"),
};
for (const [k, v] of Object.entries(shots)) fs.writeFileSync(`tests/fixtures/${k}.${k === "rouge" ? "jpg" : "png"}`, v);

const pal = {
  claire: await extractPalette(shots.claire),
  sombre: await extractPalette(shots.sombre),
  rouge: await extractPalette(shots.rouge),
};
console.log("     palettes :", JSON.stringify(Object.fromEntries(Object.entries(pal).map(([k, p]) => [k, { lum: p.luminance, top: p.colors.slice(0, 3).map((c) => `${c.hex} ${Math.round(c.share * 100)}%`) }]))));
ok("image claire : luminosité moyenne élevée", pal.claire.luminance > 0.6, `(${pal.claire.luminance})`);
ok("image claire : dominante ≈ blanc cassé", contrast(pal.claire.colors[0].hex, "#f7f7f2") < 1.05);
ok("image claire : accent bleu détecté", pal.claire.colors.some((c) => hsl(c.hex).h > 200 && hsl(c.hex).h < 230 && hsl(c.hex).s > 0.5));
ok("image sombre : luminosité moyenne faible", pal.sombre.luminance < 0.05, `(${pal.sombre.luminance})`);
ok("image sombre : accent turquoise détecté", pal.sombre.colors.some((c) => colorName(c.hex).startsWith("turquoise")));
ok("image rouge (JPEG) : dominante rouge", colorName(pal.rouge.colors[0].hex) === "rouge" && hsl(pal.rouge.colors[0].hex).s > 0.5);
ok("parts des couleurs ≤ 100 %", Object.values(pal).every((p) => p.colors.reduce((s, c) => s + c.share, 0) <= 1.001));
let fakeImage = false; try { await extractPalette(new TextEncoder().encode("<script>")); } catch { fakeImage = true; }
ok("faux fichier image refusé", fakeImage);

// ---------- 3. Candidats dérivés des palettes ----------
for (const [k, p] of Object.entries(pal)) {
  const cands = backgroundCandidates({ screens: [p] });
  const dom = screensDominant([p]);
  ok(`candidats « ${k} » : tous lisibles (≥ 4.5:1)`, cands.length >= 3 && cands.every((c) => minContrast(c.textColor, c.colors) >= MIN_CONTRAST),
    `(${cands.length} : ${cands.map((c) => c.label).join(" | ")})`);
  ok(`candidats « ${k} » : aucun ne se confond avec les écrans`,
    cands.filter((c) => c.label !== "Fond d'origine DoneStudio-AI").every((c) => !tooCloseToScreens(c.colors, dom)));
  ok(`candidats « ${k} » : fonds clairs ET sombres proposés`, cands.some((c) => c.light) && cands.some((c) => !c.light));
}
ok("image rouge → un fond rouge proposé", backgroundCandidates({ screens: [pal.rouge] }).some((c) => c.label.toLowerCase().includes("rouge")));
ok("image claire → un bleu ciel proposé", backgroundCandidates({ screens: [pal.claire] }).some((c) => c.label.includes("Bleu ciel")));
ok("ancien fond toujours proposé", backgroundCandidates({ screens: [] }).length === 1 && backgroundCandidates({ screens: [] })[0].label.includes("origine"));

const branded = backgroundCandidates({ screens: [pal.claire], brand: { primary: "#00a86b", secondary: null } });
ok("couleurs de marque en tête", branded[0].source === "marque" && branded[0].colors[0] === "#00a86b");
const warn: string[] = [];
const picked = pickCandidate(branded, branded.findIndex((c) => c.source === "captures") + 1, "choix IA", warn);
ok("marque prioritaire sur le choix de l'IA", picked.colors[0] === "#00a86b" && warn.length === 1);
const warn2: string[] = [];
ok("candidat inexistant → premier candidat", pickCandidate(branded, 99, "", warn2).colors[0] === "#00a86b" && warn2[0].includes("99"));

// ---------- 4. Garde-fous serveur ----------
const base = { mode: "solid", colors: ["#ffffff"], angle: 135, textColor: "#0f172a", rationale: "" };
for (const bad of ["#12345", "red", "#GGGGGG", "url(javascript:alert(1))", "#fff", "", "#0000001"])
  ok(`couleur invalide refusée : « ${bad} »`, throws(() => sanitizeBackground({ ...base, colors: [bad] })));
ok("texte invalide refusé", throws(() => sanitizeBackground({ ...base, textColor: "white" })));
ok("4 couleurs refusées", throws(() => sanitizeBackground({ ...base, mode: "gradient", colors: ["#000000", "#111111", "#222222", "#333333"] })));
ok("dégradé à 1 couleur refusé", throws(() => sanitizeBackground({ ...base, mode: "gradient", colors: ["#000000"] })));
ok("mode inconnu refusé", throws(() => sanitizeBackground({ ...base, mode: "image" })));
let refusal = ""; try { sanitizeBackground({ ...base, mode: "gradient", colors: ["#ffffff", "#000000"] }); } catch (e) { refusal = String(e); }
ok("fond sans texte lisible refusé avec message", refusal.includes("aucun texte"));
const fixed = sanitizeBackground({ ...base, textColor: "#ffffff" });
ok("texte blanc sur blanc → corrigé en presque noir", fixed.background.textColor === INK && fixed.notes.length === 1);
const norm = sanitizeBackground({ mode: "gradient", colors: ["#0B1A3A", "#000000"], angle: 160.4, textColor: "#FFFFFF" });
ok("couleurs normalisées en minuscules", norm.background.colors[0] === "#0b1a3a" && norm.background.textColor === "#ffffff" && norm.background.angle === 160);

// ---------- 5. Cadre du smartphone et accent ----------
ok("fond clair → contour et ombre foncés", frameStyle(["#f5f3ee"]).light && frameStyle(["#f5f3ee"]).shadow.includes("rgba(15,23,42"));
ok("fond sombre → liseré clair", !frameStyle(["#0b0f1a"]).light && frameStyle(["#0b0f1a"]).shadow.includes("rgba(255,255,255"));
ok("accent de marque invisible → couleur du texte", accentColor("#f5f3ef", { colors: ["#f5f3ee"], textColor: INK }) === INK);
ok("accent de marque visible conservé", accentColor("#6c5ce7", { colors: ["#0b0f1a"], textColor: WHITE }) === "#6c5ce7");

// ---------- 6. Rétrocompatibilité ----------
const A = "11111111-1111-4111-8111-111111111111";
const oldDoc = { projectName: "Ancien", language: "fr", style: "tech-moderne", targetDurationSec: 30, warnings: [],
  source: { agent: "scenariste", model: "gemini-2.5-flash", generatedAt: "2026-12-07T00:00:00Z" },
  scenes: [{ id: "s1", assetId: A, durationSec: 5, title: "T", caption: "", narration: "", animation: "none", transition: "fade", highlight: null, features: [] }] };
const old = StoryboardDoc.safeParse(oldDoc);
ok("ancien storyboard (sans fond) toujours lisible", old.success);
ok("ancien storyboard → ancien fond", old.success && JSON.stringify(old.data.background) === JSON.stringify(LEGACY_BACKGROUND));
const sample = JSON.parse(fs.readFileSync("../src/video/sample-storyboard.json", "utf8"));
const rs = RemotionStoryboard.safeParse(sample);
ok("moteur Remotion : exemple sans fond accepté", rs.success && rs.data.background === undefined);
ok("moteur Remotion : fond par défaut = ancien fond", rs.success && JSON.stringify(backgroundOf(rs.data)) === JSON.stringify(legacyBackground(rs.data.brand)));
ok("ancien fond lisible", minContrast(LEGACY_BACKGROUND.textColor, LEGACY_BACKGROUND.colors) >= MIN_CONTRAST);
ok("moteur Remotion : contraste insuffisant refusé", !RemotionStoryboard.safeParse({ ...sample, background: { mode: "solid", colors: ["#ffffff"], textColor: "#ffffff" } }).success);
ok("moteur Remotion : couleur invalide refusée", !RemotionStoryboard.safeParse({ ...sample, background: { mode: "solid", colors: ["blue"], textColor: "#ffffff" } }).success);

// ---------- 7. Choix par le Scénariste et conversion ----------
const screens = [{ assetId: A, storagePath: "u/p/a.png", filename: "a.png", palette: pal.rouge, analysis: {
  screenName: "Accueil", summary: "", visibleTexts: [], uiElements: [], features: [], ambiguities: [] } }];
const cands = backgroundCandidates({ screens: [pal.rouge] });
const raw = (n: number) => ({ background: { candidate: n, rationale: "Le rouge de l'application, en version profonde." }, warnings: [],
  scenes: [{ screenNumber: 1, durationSec: 5, title: "T", caption: "", narration: "", animation: "none" as const, transition: "fade" as const, highlightElement: -1, features: [] }] });
const brief = { name: "P", description: "", objective: "", prompt: "", duration_sec: 30, language: "fr", style: "publicite" };
const doc = buildStoryboard(raw(2), screens, brief, "m", cands);
ok("le fond choisi par l'IA est le candidat désigné", doc.background.colors.join() === cands[1].colors.join() && doc.background.rationale.startsWith("Le rouge"));
ok("conversion : le fond est transmis au moteur", toRenderStoryboard(doc, screens).background?.colors.join() === cands[1].colors.join());
ok("conversion : accepté par le schéma Remotion", RemotionStoryboard.safeParse(toRenderStoryboard(doc, screens)).success);

// ---------- 8. Module de couleur identique côté site et moteur ----------
ok("color.ts identique (site / moteur)", fs.readFileSync("src/lib/color.ts", "utf8") === fs.readFileSync("../src/schemas/color.ts", "utf8"));
