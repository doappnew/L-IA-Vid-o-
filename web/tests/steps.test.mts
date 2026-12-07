import http from "node:http";
import fs from "node:fs";
import { writeStoryboard, proposeSteps } from "../src/lib/scenarist";
import { StoryboardDoc, applyEdits, toRenderStoryboard, type Screen } from "../src/lib/storyboard";
import { resolveSteps, phraseRatio, stepStartSec, wordAt, wordRatio } from "../src/lib/steps";

const ok = (n: string, c: boolean, extra = "") => { console.log(c ? "OK   " : "ÉCHEC", n, extra); if (!c) process.exitCode = 1; };
let reply: unknown = null; let seen: any = null;
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    seen = JSON.parse(body); res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }));
  });
}).listen(0);
await new Promise((r) => srv.once("listening", r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(srv.address() as any).port}`;
process.env.GEMINI_API_KEY = "cle-test";

// Données réelles du projet « Learning Local demo (EN 90 s) »
const fx = JSON.parse(fs.readFileSync(new URL("./fixtures/learning-local-steps.json", import.meta.url), "utf8"));
const screens: Screen[] = fx.screens.map((s: any) => ({ assetId: s.assetId, storagePath: `u/p/${s.assetId}.png`, filename: "x.png",
  analysis: { screenName: s.screenName, summary: "", visibleTexts: [], uiElements: s.uiElements, features: [], ambiguities: [] } }));
const [home, langs, catalog] = screens;
const [sHome, sLangs, sCat] = fx.scenes;

// 1. Format : anciens storyboards sans steps
const base = { projectName: "P", language: "en", style: "tech-moderne", targetDurationSec: 150, warnings: [], source: { agent: "scenariste", model: "m", generatedAt: "" } };
const oldScene = { id: "s1", assetId: home.assetId, durationSec: 5, title: "T", caption: "", narration: "", animation: "none", transition: "fade", highlight: null, features: [] };
const old = StoryboardDoc.safeParse({ ...base, scenes: [oldScene] });
ok("ancien storyboard sans steps : accepté, liste vide", old.success && old.data.scenes[0].steps.length === 0);
ok("ancien storyboard : rendu sans marqueurs", old.success && !("steps" in toRenderStoryboard(old.data, screens).sequences[0]));

// 2. Validation zod sur l'analyse de la capture
const els = home.analysis.uiElements;
ok("elementIndex inexistant refusé", (() => { try { resolveSteps(els, "Home", [{ elementIndex: 42, startRatio: 0.2, style: "pulse" }]); return false; } catch (e) { return String(e).includes("n°42") && String(e).includes("Home"); } })());
ok("elementIndex négatif refusé", (() => { try { resolveSteps(els, "Home", [{ elementIndex: -1, startRatio: 0.2, style: "pulse" }]); return false; } catch { return true; } })());
ok("5 marqueurs refusés (4 maximum)", (() => { try { resolveSteps(els, "Home", Array(5).fill({ elementIndex: 3, startRatio: 0, style: "tap" })); return false; } catch (e) { return String(e).includes("4"); } })());
ok("style inconnu refusé", (() => { try { resolveSteps(els, "Home", [{ elementIndex: 3, startRatio: 0, style: "laser" }]); return false; } catch { return true; } })());
const ok1 = resolveSteps(els, "Home", [{ elementIndex: 4, startRatio: 0.4, style: "badge", text: "Plans" }, { elementIndex: 3, startRatio: 0.1, style: "tap" }]);
ok("zone recopiée depuis l'analyse et ordre de la voix", ok1[0].label === "Browse courses" && ok1[0].x === 0.08 && ok1[1].label === "See the plans");

// 3. Éditeur : les coordonnées envoyées par le navigateur sont ignorées ; élément inexistant refusé
const prev = StoryboardDoc.parse({ ...base, scenes: [{ ...oldScene, narration: sHome.narration }] });
const edited = (steps: unknown[]) => [{ id: "s1", assetId: home.assetId, durationSec: 7.2, title: "T", caption: "", narration: sHome.narration, animation: "none" as const, transition: "fade" as const, elementIndex: null, features: [], steps: steps as any }];
const { doc } = applyEdits(prev, edited([{ elementIndex: 3, startRatio: 0.5, style: "pulse", text: "", x: 0.9, y: 0.9 }]), screens);
ok("éditeur : marqueur enregistré avec la zone de l'analyse", doc.scenes[0].steps[0].x === 0.08 && doc.scenes[0].steps[0].label === "Browse courses");
ok("éditeur : élément inexistant refusé", (() => { try { applyEdits(prev, edited([{ elementIndex: 99, startRatio: 0.5, style: "pulse" }]), screens); return false; } catch (e) { return String(e).includes("Scène 1") && String(e).includes("n°99"); } })());

// 4. Synchronisation sur la voix (sous-titres réels)
const r = phraseRatio(sHome.narration, "Pick a course");
ok("mot exact retrouvé dans la narration", r !== null && Math.abs(r - sHome.narration.indexOf("Pick") / sHome.narration.length) < 0.002);
ok("phrase absente : null (aucun marqueur inventé)", phraseRatio(sHome.narration, "Pay with card") === null);
ok("ponctuation et casse ignorées", phraseRatio(sLangs.narration, "languages offers") !== null);
const tPick = stepStartSec(r!, sHome.narration, sHome.durationSec, sHome.audio);
ok("« Pick a course » au début du 2e sous-titre (3,21 s)", Math.abs(tPick - 3.21) < 0.05, `(${tPick} s)`);
const rSpanish = phraseRatio(sLangs.narration, "Spanish")!;
const tSpanish = stepStartSec(rSpanish, sLangs.narration, sLangs.durationSec, sLangs.audio);
ok("« Spanish » dans le sous-titre 1,97 → 5,09 s", tSpanish > 4 && tSpanish < 5.09, `(${tSpanish} s)`);
ok("sans voix : proportion de la durée de scène", stepStartSec(0.5, sHome.narration, 8, null) === 4);
ok("voix périmée (texte changé) : proportion de la scène", stepStartSec(0.5, sHome.narration + " New.", 8, sHome.audio) === 4);
ok("choix « au mot » aller-retour", wordAt(sHome.narration, wordRatio(sHome.narration, 10)) === 10);

// 5. Scénariste : marqueurs vérifiés (élément de l'écran, mots de la voix)
const brief = { name: "Learning Local", description: "", objective: "", prompt: "", duration_sec: 150, language: "en", style: "tech-moderne" };
const rawScene = (o: object) => ({ screenNumber: 3, durationSec: 7.9, title: "Courses", caption: "", narration: sCat.narration, animation: "zoom-in", transition: "fade", highlightElement: -1, features: [], ...o });
reply = { background: { candidate: 1, rationale: "r" }, warnings: [], scenes: [rawScene({ steps: [
  { elementNumber: 1, phrase: "languages", style: "pulse", text: "Languages" },
  { elementNumber: 2, phrase: "math and science", style: "arrow", text: "" },
  { elementNumber: 17, phrase: "business", style: "badge", text: "" },
  { elementNumber: 4, phrase: "Business & Finance", style: "badge", text: "" },
  { elementNumber: 0, phrase: "search bar", style: "tap", text: "" },
] })] };
const sb = await writeStoryboard(brief, screens);
const st = sb.scenes[0].steps;
ok("la consigne impose les éléments de l'écran et les mots exacts", seen.systemInstruction.parts[0].text.includes("mots EXACTS") && JSON.stringify(seen.generationConfig.responseSchema).includes("elementNumber"));
ok("marqueurs valides gardés, dans l'ordre de la voix", st.length === 2 && st[0].label === "Languages" && st[1].label === "Math & Science" && st[0].startRatio < st[1].startRatio);
ok("élément inexistant (n°17) retiré avec remarque", sb.warnings.some((w) => w.includes("n°17")));
ok("mots absents de la voix retirés (aucun marqueur inventé)", sb.warnings.some((w) => w.includes("Business & Finance")));
ok("au-delà de 4 marqueurs : ignorés avec remarque", sb.warnings.some((w) => w.includes("4 premiers")));
const render = toRenderStoryboard(sb, screens).sequences[0] as any;
ok("moteur : marqueurs avec moment en secondes et numéro", render.steps.length === 2 && render.steps[1].number === 2 && render.steps[0].startSec < render.steps[1].startSec);

// 6. « Proposer des marqueurs » sur le storyboard existant (sous-titres envoyés comme repère)
reply = { scenes: [
  { number: 1, steps: [{ elementNumber: 3, phrase: "Pick a course", style: "tap", text: "Browse courses" }, { elementNumber: 4, phrase: "3 plans", style: "badge", text: "" }] },
  { number: 2, steps: [{ elementNumber: 4, phrase: "Languages offers", style: "pulse", text: "" }, { elementNumber: 9, phrase: "Chinese", style: "arrow", text: "" }, { elementNumber: 5, phrase: "Swahili", style: "arrow", text: "" }] },
  { number: 3, steps: [{ elementNumber: 99, phrase: "languages", style: "pulse", text: "" }] },
] };
const p = await proposeSteps(fx.scenes, screens, "en");
const txt = seen.contents[0].parts[0].text;
ok("sous-titres synchronisés transmis à Gemini", txt.includes("\"start\": 3.21") && txt.includes("Pick a course and learn"));
const p1 = p.proposals.find((x) => x.id === sHome.id)!.steps, p2 = p.proposals.find((x) => x.id === sLangs.id)!.steps, p3 = p.proposals.find((x) => x.id === sCat.id)!.steps;
ok("scène Home : « 3 plans » puis « Pick a course »", p1.length === 2 && p1[0].label === "See the plans" && p1[1].label === "Browse courses");
ok("scène Languages : « Swahili » absent de la voix, retiré", p2.length === 2 && p2[1].label.startsWith("Chinese") && p.warnings.some((w) => w.includes("Swahili")));
ok("scène Courses : élément n°99 retiré", p3.length === 0 && p.warnings.some((w) => w.includes("n°99")));
srv.close();
