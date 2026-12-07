import http from "node:http";
import { writeStoryboard, buildPrompt } from "../src/lib/scenarist";
import { applyEdits, toRenderStoryboard, type Screen } from "../src/lib/storyboard";
import { NotConfiguredError } from "../src/lib/gemini";

// Faux serveur Gemini : renvoie la réponse préparée dans `reply`.
let reply: unknown = null; let seen: any = null;
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    seen = { url: req.url, key: req.headers["x-goog-api-key"], body: JSON.parse(body) };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }));
  });
}).listen(0);
await new Promise((r) => srv.once("listening", r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(srv.address() as any).port}`;
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };

const A1 = "11111111-1111-4111-8111-111111111111", A2 = "22222222-2222-4222-8222-222222222222";
const screens: Screen[] = [
  { assetId: A1, storagePath: "u/p/a1.png", filename: "accueil.png", analysis: {
    screenName: "Accueil", summary: "Écran d'accueil", visibleTexts: ["Bienvenue", "Commencer"],
    uiElements: [{ label: "Commencer", type: "button", x: 0.15, y: 0.88, w: 0.7, h: 0.06 }],
    features: ["Démarrage rapide"], ambiguities: [] } },
  { assetId: A2, storagePath: "u/p/a2.png", filename: "cours.png", analysis: {
    screenName: "Mes cours", summary: "Liste des cours", visibleTexts: ["Mes cours"],
    uiElements: [{ label: "Cours 1", type: "card", x: 0.1, y: 0.2, w: 0.8, h: 0.1 }, { label: "Rechercher", type: "input", x: 0.1, y: 0.1, w: 0.8, h: 0.05 }],
    features: ["Liste des cours", "Recherche"], ambiguities: [] } },
];
const brief = { name: "Appli test", description: "Une appli de cours", objective: "Concours", prompt: "Montre le paiement",
  duration_sec: 30, language: "fr", style: "tech-moderne" };
const scene = (o: object) => ({ screenNumber: 1, durationSec: 5, title: "T", caption: "", narration: "N", animation: "zoom-in",
  transition: "fade", highlightElement: -1, features: [], ...o });

// 1. Sans clé
delete process.env.GEMINI_API_KEY;
try { await writeStoryboard(brief, screens); ok("sans clé -> erreur", false); } catch (e) { ok("sans clé -> NotConfiguredError", e instanceof NotConfiguredError); }
process.env.GEMINI_API_KEY = "cle-test";

// 2. Consigne
const prompt = buildPrompt(brief, screens);
ok("la consigne contient les écrans et la demande", prompt.includes("Mes cours") && prompt.includes("Montre le paiement") && prompt.includes("30 secondes"));
ok("la consigne ne contient pas la clé", !prompt.includes("cle-test"));

// 3. Réponse avec inventions
reply = { background: { candidate: 1, rationale: "r" }, warnings: ["Aucun écran de paiement fourni."], scenes: [
  scene({ screenNumber: 1, highlightElement: 0, features: ["Démarrage rapide", "Paiement en ligne"], durationSec: 6 }),
  scene({ screenNumber: 7, title: "Écran inventé" }),
  scene({ screenNumber: 2, highlightElement: 5, features: ["recherche"] }),
] };
const sb = await writeStoryboard(brief, screens);
ok("clé envoyée en en-tête", seen.key === "cle-test" && !seen.url.includes("cle-test"));
ok("sortie JSON structurée demandée", seen.body.generationConfig.responseMimeType === "application/json");
ok("écran inexistant retiré", sb.scenes.length === 2 && sb.warnings.some((w) => w.includes("n°7")));
ok("fonctionnalité inventée retirée", sb.scenes[0].features.join() === "Démarrage rapide" && sb.warnings.some((w) => w.includes("Paiement en ligne")));
ok("fonctionnalité reconnue malgré la casse", sb.scenes[1].features.join() === "Recherche");
ok("zone de mise en évidence issue de l'analyse", sb.scenes[0].highlight?.x === 0.15 && sb.scenes[0].highlight?.label === "Commencer");
ok("élément inexistant -> pas de mise en évidence", sb.scenes[1].highlight === null);
ok("remarque de l'IA conservée", sb.warnings.includes("Aucun écran de paiement fourni."));

// 4. Durée trop longue
reply = { background: { candidate: 1, rationale: "r" }, warnings: [], scenes: [1, 2, 1, 2, 1].map((n) => scene({ screenNumber: n, durationSec: 12 })) };
const long = await writeStoryboard(brief, screens);
ok("durée ramenée sous 30 s", long.scenes.reduce((s, q) => s + q.durationSec, 0) <= 30);

// 5. Réponse vide ou mal formée
reply = { background: { candidate: 1, rationale: "r" }, warnings: [], scenes: [scene({ screenNumber: 9 })] };
try { await writeStoryboard(brief, screens); ok("aucune scène valide -> erreur", false); } catch { ok("aucune scène valide -> erreur", true); }
reply = { scenes: "n'importe quoi" };
try { await writeStoryboard(brief, screens); ok("réponse mal formée rejetée", false); } catch { ok("réponse mal formée rejetée", true); }

// 6. Modifications de l'utilisateur
const edit = (o: object) => ({ id: "s1", assetId: A2, durationSec: 5, title: "Mes cours", caption: "", narration: "",
  animation: "none" as const, transition: "fade" as const, elementIndex: 1, features: ["Recherche", "Inventée"], ...o });
const ed = applyEdits(sb, [edit({})], screens).doc;
ok("modif : zone recalculée depuis l'analyse", ed.scenes[0].highlight?.label === "Rechercher" && ed.scenes[0].highlight?.y === 0.1);
ok("modif : fonctionnalité inconnue retirée", ed.scenes[0].features.join() === "Recherche");
const fails = (o: object) => { try { applyEdits(sb, [edit(o)], screens); return false; } catch { return true; } };
ok("modif : capture étrangère refusée", fails({ assetId: "33333333-3333-4333-8333-333333333333" }));
ok("modif : élément inexistant refusé", fails({ elementIndex: 9 }));
ok("modif : titre vide refusé", fails({ title: "  " }));
ok("modif : durée hors limites refusée", fails({ durationSec: 1 }));
let over = false; try { applyEdits(sb, [edit({ durationSec: 20 }), edit({ id: "s2", durationSec: 20 })], screens); } catch (e) { over = String(e).includes("supérieure"); }
ok("modif : durée totale > demandée refusée", over);

// 7. Conversion vers le moteur de rendu
const r = toRenderStoryboard(ed, screens);
ok("conversion Remotion", r.sequences[0].media.src === "u/p/a2.png" && r.sequences[0].highlight?.w === 0.8 && r.fps === 30);
srv.close();
