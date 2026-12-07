import { frameLayout, safeScale, MAX_ZOOM } from "../../src/video/layout";
const ok = (n: string, c: boolean, x = "") => { console.log(c ? "OK   " : "ÉCHEC", n, x); if (!c) process.exitCode = 1; };
const near = (a: number, b: number, e = 0.01) => Math.abs(a - b) < e;
// Dimensions exactes (pixels, vidéo 1920 × 1080)
for (const [w, h, side, sw, sh, cx] of [[900, 2000, "right", 454.5, 1010, 1400], [1080, 1921, "left", 567.8, 1010, 520], [1280, 800, "center", 640, 400, 960], [1000, 1000, "right", 640, 640, 1400]] as const) {
  const L = frameLayout(1920, 1080, w, h, side);
  ok(`${w}×${h} : écran ${sw} × ${sh}`, near(L.screenW, sw, 0.1) && near(L.screenH, sh, 0.1), `(${L.screenW.toFixed(1)} × ${L.screenH.toFixed(1)})`);
  ok(`${w}×${h} : bordure 24 px, cadre ${sw + 48} × ${sh + 48}`, L.border === 24 && near(L.frameW, sw + 48, 0.1) && near(L.frameH, sh + 48, 0.1));
  ok(`${w}×${h} : centré verticalement, centre x = ${cx}`, near(L.frameTop, (1080 - sh - 48) / 2, 0.01) && near(L.frameLeft + L.frameW / 2, cx, 0.01));
  ok(`${w}×${h} : largeur d'écran ≤ 640`, L.screenW <= 640 + 1e-9);
}
ok("9:20 → 454 × 1010, cadre 502 × 1058, marge 11", (() => { const L = frameLayout(1920, 1080, 9, 20); return near(L.screenW, 454.5, 0.01) && near(L.frameH, 1058, 0.01) && near(L.frameTop, 11, 0.01); })());
ok("taille inconnue : proportions 9:20 par défaut", near(frameLayout(1920, 1080).aspect, 9 / 20));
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
ok("choix explicite respecté (dont center)", phoneSide("left", 0) === "left" && phoneSide("right", 1) === "right" && phoneSide("center", 0) === "center");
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
