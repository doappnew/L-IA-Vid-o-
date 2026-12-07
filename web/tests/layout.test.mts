import { frameLayout, safeScale, MAX_ZOOM } from "../../src/video/layout";
const ok = (n: string, c: boolean, x = "") => { console.log(c ? "OK   " : "ÉCHEC", n, x); if (!c) process.exitCode = 1; };
const near = (a: number, b: number, e = 0.01) => Math.abs(a - b) < e;
for (const [w, h] of [[1080, 2400], [1170, 2532], [720, 1600], [1280, 800], [1000, 1000], [1920, 1080]]) {
  const L = frameLayout(1920, 1080, w, h);
  ok(`${w}×${h} : proportions réelles conservées`, near(L.screenW / L.screenH, w / h, 0.002));
  ok(`${w}×${h} : hauteur ≤ 86 %, largeur ≤ 42 %`, L.frameH <= 1080 * 0.86 + 0.5 && L.frameW <= 1920 * 0.42 + 0.5, `(${Math.round(L.frameW)}×${Math.round(L.frameH)})`);
  ok(`${w}×${h} : une des deux limites atteinte`, near(L.frameH, 1080 * 0.86, 1) || near(L.frameW + 2 * L.button, 1920 * 0.42, 1));
}
ok("taille inconnue : proportions de téléphone par défaut", near(frameLayout(1920, 1080).aspect, 9 / 19.5));
// Zoom : +12 % maximum, élément visé jamais coupé
const vis = (s: number, ox: number, oy: number) => ({ x0: ox * (1 - 1 / s), x1: ox + (1 - ox) / s, y0: oy * (1 - 1 / s), y1: oy + (1 - oy) / s });
for (const b of [{ x: 0.04, y: 0.92, w: 0.15, h: 0.07 }, { x: 0.08, y: 0.42, w: 0.4, h: 0.08 }, { x: 0.042, y: 0.904, w: 0.956, h: 0.081 }, { x: 0.3, y: 0.3, w: 0.1, h: 0.1 }]) {
  const ox = b.x + b.w / 2, oy = b.y + b.h / 2, s = safeScale(ox, oy, b);
  const v = vis(s, ox, oy);
  ok(`zoom ≤ +12 % et élément entier visible (${JSON.stringify(b)})`, s <= MAX_ZOOM + 1e-9 && s >= 1 && v.x0 <= b.x + 1e-9 && v.x1 >= b.x + b.w - 1e-9 && v.y0 <= b.y + 1e-9 && v.y1 >= b.y + b.h - 1e-9, `(×${s.toFixed(3)})`);
}
ok("élément central : zoom complet +12 %", near(safeScale(0.35, 0.35, { x: 0.3, y: 0.3, w: 0.1, h: 0.1 }), 1.12, 1e-9));
ok("bouton pleine largeur en bas : pas de zoom", near(safeScale(0.52, 0.94, { x: 0.042, y: 0.904, w: 0.956, h: 0.081 }), 1, 1e-6));

// Alternance gauche / droite
import { phoneSide } from "../../src/video/layout";
import { StoryboardDoc, applyEdits, toRenderStoryboard } from "../src/lib/storyboard";
ok("auto : scène 1 téléphone à droite, scène 2 à gauche, scène 3 à droite", phoneSide("auto", 0) === "right" && phoneSide("auto", 1) === "left" && phoneSide(undefined, 2) === "right");
ok("choix explicite respecté", phoneSide("left", 0) === "left" && phoneSide("right", 1) === "right");
const A = "11111111-1111-4111-8111-111111111111";
const base = { projectName: "P", language: "en", style: "tech-moderne", targetDurationSec: 60, warnings: [], source: { agent: "scenariste", model: "m", generatedAt: "" } };
const sc = { id: "s1", assetId: A, durationSec: 5, title: "T", caption: "", narration: "", animation: "none", transition: "fade", highlight: null, features: [] };
const old = StoryboardDoc.parse({ ...base, scenes: [sc] });
ok("ancien storyboard : layout auto", old.scenes[0].layout === "auto");
const screens = [{ assetId: A, storagePath: "a.png", filename: "a.png", analysis: { screenName: "S", summary: "", visibleTexts: [], uiElements: [], features: [], ambiguities: [] } }];
const { doc } = applyEdits(old, [{ ...sc, elementIndex: null, steps: [], layout: "left" } as any], screens);
ok("éditeur : layout enregistré", doc.scenes[0].layout === "left");
ok("moteur : layout transmis", (toRenderStoryboard(doc, screens).sequences[0] as any).layout === "left");
ok("éditeur : layout inconnu refusé", (() => { try { applyEdits(old, [{ ...sc, elementIndex: null, steps: [], layout: "top" } as any], screens); return false; } catch { return true; } })());
