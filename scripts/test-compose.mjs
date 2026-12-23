// Tests des calculs du remplacement d'arrière-plan (sans modèle ni vidéo). Lancement : node scripts/test-compose.mjs
import * as C from "./matting/compose.mjs";
import * as P from "../web/src/lib/placement.mjs";
import { anchors, expandMask, pickNext } from "./matting/follow.mjs";
import { OldScene, cleanEdges, dropCrumbs } from "./matting/clean.mjs";
import { moved as shifted, shiftOf } from "./matting/follow.mjs";
import { RvmEngine } from "./matting/rvm.mjs";
let ok = 0, ko = 0;
const t = (name, v) => { if (v) ok++; else { ko++; console.error("ÉCHEC :", name); } };
const fails = (name, f, re) => { try { f(); t(name, false); } catch (e) { t(name, re.test(e.message)); } };
const near = (a, b, e = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);
const F = [1, 0.5, 0], B = [0, 0.25, 1];

// Formule
t("alpha 0 → décor", near(C.compositePixel(F, 0, B), B));
t("alpha 1 → sujet", near(C.compositePixel(F, 1, B), F));
t("alpha 0,5 → moyenne", near(C.compositePixel(F, 0.5, B), [0.5, 0.375, 0.5]));
fails("alpha NaN refusé", () => C.compositePixel(F, NaN, B), /fini/);
fails("canaux manquants refusés", () => C.compositePixel([1, 2], 1, B), /3 canaux/);

// Chaîne réelle : prémultiplication 8 bits puis pose sur le décor
const planar = (px) => { const n = px.length, o = new Float32Array(n * 3); px.forEach((p, i) => p.forEach((v, c) => (o[i + c * n] = v))); return o; };
const bg4 = Buffer.from([0, 64, 255, 0, 64, 255, 0, 64, 255, 0, 64, 255]);
const sub = C.premultiply(planar([F, F, F, F]), Float32Array.of(0, 1, 0.5, 0.25), 4);
const res = C.compositeOver(sub, 4, 1, bg4, 4, 1, 0, 0);
t("chaîne : alpha 0 = décor exact", near([...res.subarray(0, 3)], [0, 64, 255]));
t("chaîne : alpha 1 = sujet exact, ordre RVB", near([...res.subarray(3, 6)], [255, 128, 0]));
t("chaîne : alpha 0,5", near([...res.subarray(6, 9)], [128, 96, 128], 1));
let worst = 0; for (let i = 0; i < 2000; i++) { const f = [Math.random(), Math.random(), Math.random()], a = Math.random(), b = Buffer.from([0, 0, 0].map(() => (Math.random() * 256) | 0));
  const out = C.compositeOver(C.premultiply(Float32Array.from(f), Float32Array.of(a), 1), 1, 1, b, 1, 1, 0, 0), want = C.compositePixel(f, a, [...b].map((v) => v / 255));
  for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(out[c] - want[c] * 255)); }
t(`écart maximal à la formule exacte ≤ 1,6/255 (mesuré ${worst.toFixed(2)})`, worst <= 1.6);
fails("sujet de mauvaise taille refusé", () => C.compositeOver(Buffer.alloc(8), 1, 1, Buffer.alloc(3), 1, 1, 0, 0), /attendus/);
fails("décor de mauvaise taille refusé", () => C.compositeOver(Buffer.alloc(4), 1, 1, Buffer.alloc(4), 1, 1, 0, 0), /Décor/);
fails("alpha et couleurs incompatibles refusés", () => C.premultiply(new Float32Array(3), new Float32Array(2), 1), /tailles différentes/);
const shifted = C.compositeOver(C.premultiply(planar([F, F]), Float32Array.of(1, 1), 2), 2, 1, bg4, 4, 1, 3, 0);
t("décalage : seule la partie visible est posée", near([...shifted.subarray(9)], [255, 128, 0]) && near([...shifted.subarray(0, 9)], [0, 64, 255, 0, 64, 255, 0, 64, 255]));

// Sorties du modèle
const T = (data, dims, type = "float32") => ({ data: Float32Array.from(data), dims, type });
C.checkTensor("pha", T([0, 1], [1, 2]), [1, 2]); t("tenseur correct accepté", true);
fails("NaN détecté", () => C.checkTensor("pha", T([0, NaN], [1, 2]), [1, 2]), /invalide/);
fails("infini détecté", () => C.checkTensor("pha", T([0, Infinity], [1, 2]), [1, 2]), /invalide/);
fails("hors plage détecté", () => C.checkTensor("pha", T([0, 3], [1, 2]), [1, 2]), /invalide/);
fails("dimensions détectées", () => C.checkTensor("pha", T([0, 1], [2, 1]), [1, 2]), /dimensions/);
fails("type détecté", () => C.checkTensor("pha", T([0, 1], [1, 2], "float16"), [1, 2]), /float32/);
t("RVB → plans", near([...C.toPlanar(Buffer.from([255, 0, 51, 0, 255, 102]), 2)], [1, 0, 0, 1, 0.2, 0.4]));

// downsample_ratio
t("ratio : repères officiels en 1920", C.chooseRatio(1920, 1080, "quality") === 0.4 && Math.abs(C.chooseRatio(1920, 1080, "balanced") - 0.267) < 0.001);
t("ratio auto : en pied → plus fin", C.chooseRatio(1080, 1920, "auto", 0.07) === 0.4 && C.chooseRatio(1080, 1920, "auto", 0.3) < 0.3);
t("ratio jamais > 1", C.chooseRatio(300, 200, "quality") === 1);
fails("réglage inconnu refusé", () => C.chooseRatio(10, 10, "turbo"), /inconnu/);

// Stabilisation : immobile → moins de clignotement ; mouvement → aucune mémoire
const W = 64, H = 64, N = W * H, still = Buffer.alloc(N * 3, 90), moved = Buffer.alloc(N * 3, 200);
let a = new Float32Array(N).fill(0.4); C.stabilize(a, new Float32Array(N).fill(1), still, still, W, H); t("stabilise une zone immobile", Math.abs(a[0] - 0.76) < 1e-5);
a = new Float32Array(N).fill(0); C.stabilize(a, new Float32Array(N).fill(1), moved, still, W, H); t("aucune traînée quand l'image bouge", a.every((v) => v === 0));

// Fantômes : grande surface indécise tranchée, bord fin conservé
const gw = 640, gh = 640, g = new Float32Array(gw * gh);
for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) g[y * gw + x] = x < 300 ? 0.8 : x < 304 ? 0.5 : 0;
C.resolveGhosts(g, gw, gh); t("large zone à 80 % rendue pleine", g[320 * gw + 100] > 0.99);
const e = new Float32Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) e[y * gw + x] = x < 300 ? 1 : x < 306 ? 0.5 : 0;
C.resolveGhosts(e, gw, gh); t("bord doux de 6 px inchangé", e[320 * gw + 302] === 0.5);

// Objets tenus
const S = 100, person = new Float32Array(S * S), map = new Float32Array(S * S), box = (m, x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * S + x] = v; };
box(person, 30, 20, 60, 100, 1); box(map, 30, 20, 60, 100, 1); box(map, 60, 50, 68, 58, 0.95); box(person, 60, 50, 68, 58, 0.25); box(map, 80, 10, 95, 25, 0.95); box(map, 20, 60, 30, 75, 0.95);
const held = C.heldObjects(map, person, S);
t("objet touchant la main gardé", held && held[54 * S + 64] > 0.9); t("objet isolé du fond ignoré", held && !held[17 * S + 87]); t("élément du fond collé mais sûr pour RVM ignoré", held && !held[67 * S + 24]);
const track = {}; const seen = [1, 2, 3, 4, 5].map(() => Boolean(C.heldObjects(map, person, S, { track }))); t("objet confirmé sur 4 images avant d'apparaître", seen.join() === "false,false,false,true,true");

// Cadrage
const inside = (L, b, w, h, W2, H2) => { const kx = L.width / w, ky = L.height / h; return b.l * kx + L.x >= -2 && b.r * kx + L.x <= W2 + 2 && b.t * ky + L.y >= -2 && b.b * ky + L.y <= H2 + 2; };
t("même format : cadrage d'origine", (() => { const L = C.placeSubject(720, 1280, 1080, 1920, { l: 100, t: 50, r: 600, b: 1280 }); return L.x === 0 && L.y === 0 && L.width === 1080 && L.height === 1920; })());
let bad = 0; for (let i = 0; i < 5000; i++) { const [w, h] = [[1920, 1080], [1280, 720], [720, 1600], [1080, 1920], [640, 480], [1000, 1000]][i % 6], [W2, H2] = [[1080, 1920], [1920, 1080], [1080, 1080]][(i / 6 | 0) % 3];
  const l = Math.random() * w * 0.8, tt = Math.random() * h * 0.8, b = { l, t: tt, r: l + 20 + Math.random() * (w - l - 20), b: tt + 20 + Math.random() * (h - tt - 20) }; if (!inside(C.placeSubject(w, h, W2, H2, b), b, w, h, W2, H2)) bad++; }
t(`5000 cadrages au hasard : corps jamais coupé (${bad} défaut)`, bad === 0);
t("corps coupé par le bas : posé sur le bas", (() => { const L = C.placeSubject(1920, 1080, 1080, 1920, { l: 500, t: 100, r: 1400, b: 1080 }); return L.y + L.height === 1920; })());
t("boîte du sujet, bruit ignoré", (() => { const m = new Float32Array(200 * 200); for (let y = 50; y < 200; y++) for (let x = 60; x < 120; x++) m[y * 200 + x] = 1; m[3] = 1; const b = C.subjectBox(m, 200, 200); return b.l === 60 && b.r === 120 && b.t === 50 && b.b === 200; })());

// États récurrents (faux modèle qui compte ses passages) : enchaînés, isolés, remis à zéro
class Fake { constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; this.free = 0; } dispose() { this.free++; } }
const session = (delay = 0) => ({ inputNames: ["src", "r1i", "r2i", "r3i", "r4i", "downsample_ratio"], outputNames: ["fgr", "pha", "r1o", "r2o", "r3o", "r4o"],
  async run(x) { if (delay) await new Promise((r) => setTimeout(r, delay)); const n = 4, next = (k) => new Fake("float32", Float32Array.of(x[k].data[0] + 1), [1]);
    return { fgr: new Fake("float32", new Float32Array(n * 3), [1, 3, 2, 2]), pha: new Fake("float32", new Float32Array(n).fill(x.r1i.data[0] / 100), [1, 1, 2, 2]), r1o: next("r1i"), r2o: next("r2i"), r3o: next("r3i"), r4o: next("r4i") }; }, async release() { this.closed = true; } });
const ort = { Tensor: Fake }, img = Buffer.alloc(12), A = new RvmEngine(session(), ort), Z = new RvmEngine(session(), ort), seq = [];
for (let i = 0; i < 3; i++) { seq.push(Math.round((await A.run(img, 2, 2, 0.5)).pha[0] * 100)); if (i < 1) await Z.run(img, 2, 2, 0.5); }
t("états réinjectés d'une image à l'autre", seq.join() === "0,1,2"); t("deux vidéos : états séparés", A.states[0].data[0] === 3 && Z.states[0].data[0] === 1);
const old = A.states[0]; await A.run(img, 2, 2, 0.5); t("anciens états libérés", old.free === 1);
A.reset(); t("nouvelle vidéo : états remis à zéro", A.states.every((s) => s.data[0] === 0) && (await A.run(img, 2, 2, 0.5)).pha[0] === 0);
await A.run(img, 2, 2, 0.5); await A.run(img, 2, 2, 1); t("autre définition : mémoire remise à zéro", A.states[0].data[0] === 1);
const slow = new RvmEngine(session(30), ort), first = slow.run(img, 2, 2, 0.5); let refused = false; await slow.run(img, 2, 2, 0.5).catch((x) => (refused = /en même temps/.test(x.message))); await first; t("deux images en parallèle refusées", refused);
const sess = session(), X = new RvmEngine(sess, ort), st = X.states[0]; await X.close(); t("fermeture : états et modèle libérés", st.free === 1 && sess.closed);
fails("modèle sans « fgr » refusé", () => new RvmEngine({ ...session(), outputNames: ["pha"] }, ort), /fgr/);

// Placement, zones et premier plan
t("décor : sans déformation, centré", (() => { const c = P.decorCrop(2560, 1440, 1080, 1920); return Math.abs(c.w / c.h - 1080 / 1920) < 1e-9 && Math.abs(c.x - (2560 - c.w) / 2) < 1e-6 && c.y === 0; })());
let off = 0; for (let i = 0; i < 3000; i++) { // la personne arrive exactement à la place choisie, à la bonne hauteur
  const [w, h] = [[1280, 720], [720, 1280], [720, 1600]][i % 3], [W2, H2] = [[1080, 1920], [1920, 1080], [1080, 1080]][(i / 3 | 0) % 3], s = { label: "x", pose: "standing", x: 0.2 + Math.random() * 0.6, y: 0.6 + Math.random() * 0.4, h: 0.3 + Math.random() * 0.4 };
  const b = { l: Math.random() * 0.4, t: Math.random() * 0.4, r: 0.6 + Math.random() * 0.4, b: 0.6 + Math.random() * 0.4 }, { placement: q, decor: v } = P.placeAtSpot(s, b, w, h, W2, H2, 2560, 1440);
  if (q.x <= -0.5 || q.x >= 1.5 || q.y <= -0.5 || q.y >= 1.5 || q.w >= 6) continue; // valeurs plafonnées
   const r = P.placementRect(q, w, h, W2, H2), c = P.decorCrop(2560, 1440, W2, H2, v), [[tx, ty]] = P.decorToOutput([[s.x, s.y]], 2560, 1440, c);
  const fx = r.cx + ((b.l + b.r) / 2 - 0.5) * r.width, fy = r.cy + (b.b - 0.5) * r.height, ph = (b.b - b.t) * r.height, want = (s.h * 1440 / c.h) * H2; if (Math.hypot(fx - tx * W2, fy - ty * H2) > 1 || Math.abs(ph - want) > 1) off++; }
t(`3000 placements : pieds au point choisi, bonne hauteur (${off} écart)`, off === 0);
t("cadrage automatique et placement équivalents", (() => { const b = { l: 300, t: 100, r: 900, b: 720 }, L = C.placeSubject(1280, 720, 1080, 1920, b), r = P.placementRect(P.autoPlacement(1280, 720, 1080, 1920, b), 1280, 720, 1080, 1920); return Math.abs(r.cx - r.width / 2 - L.x) < 1 && Math.abs(r.width - L.width) < 1; })());
const zone = C.polygonMask([[[0, 0.5], [1, 0.5], [1, 1], [0, 1]]], 100, 100, 2);
t("zone : pleine dedans et jusqu'au bord, nulle dehors", zone[80 * 100 + 50] === 1 && zone[99 * 100] === 1 && zone[20 * 100 + 50] === 0 && zone[50 * 100 + 50] > 0.3 && zone[50 * 100 + 50] < 1);
const al = Float32Array.of(0, 1, 0.5), fg = new Float32Array(9).fill(0.2), sr = new Float32Array(9).fill(0.9); C.applyZones(al, fg, sr, Float32Array.of(1, 0, 0), Float32Array.of(0, 1, 0), 3);
t("garder : opaque, couleurs d'origine ; enlever : transparent ; reste inchangé", al[0] === 1 && Math.abs(fg[0] - 0.9) < 1e-6 && al[1] === 0 && al[2] === 0.5 && Math.abs(fg[2] - 0.2) < 1e-6);
const both = Float32Array.of(0); C.applyZones(both, new Float32Array(3), new Float32Array(3), Float32Array.of(1), Float32Array.of(1), 1); t("zone à la fois enlevée et gardée : gardée", both[0] === 1);
const im = Buffer.from([10, 10, 10, 10, 10, 10]); C.restoreFront(im, Buffer.from([200, 100, 50, 200, 100, 50]), Float32Array.of(1, 0)); t("premier plan du décor remis devant", [...im].join() === "200,100,50,10,10,10");
t("lumière : accord léger et borné", [[[0, 0, 0], [255, 255, 255]], [[255, 40, 0], [20, 20, 90]], [[128, 128, 128], [128, 128, 128]]].every(([a, b]) => P.lightGain(a, b).every((v) => v >= 0.72 && v <= 1.19)) && P.lightGain([128, 128, 128], [128, 128, 128]).every((v) => Math.abs(v - 1) < 1e-9));
const ed = new Float32Array(10000).fill(1); C.fadeEdges(ed, 100, 100, { left: true }, 0.1); t("bord de prise adouci d'un seul côté", ed[5000] < 0.05 && ed[5015] === 1 && ed[5099] === 1);

// Suivi des objets cadrés
const Q = 192, sq = (x0, y0, n) => { const m = new Float32Array(Q * Q).fill(-6); for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) m[y * Q + x] = 6; return m; };
const an = anchors(sq(40, 30, 20), 192, 108); t("repères : boîte exacte, point au cœur", an.box.join() === "40,30,60,50" && Math.abs(an.at[0] - 50) <= 1 && Math.abs(an.at[1] - 40) <= 1); t("repères : masque vide", anchors(new Float32Array(Q * Q).fill(-1), 192, 108) === null);
const pv = sq(40, 30, 20); t("suivi : cadrage le plus proche choisi", pickNext([sq(100, 60, 20), sq(43, 31, 20), sq(20, 10, 80)], [0.99, 0.9, 0.95], pv, 400)?.[31 * Q + 62] === 6); t("suivi : objet disparu reconnu", pickNext([sq(120, 60, 20)], [0.99], pv, 400) === null);
const i8 = (m) => Int8Array.from(m, (v) => v * 12), ex = expandMask(i8(pv), i8(pv), 0, 768, 432, 384, 216); t("masque agrandi à sa place", ex[80 * 384 + 100] === 1 && ex[80 * 384 + 140] === 0 && ex[20 * 384 + 100] === 0);
const col = new Float32Array(3).fill(0), a1 = Float32Array.of(1); C.applyZones(a1, col, new Float32Array(3).fill(0.8), Float32Array.of(1), null, 1); t("zone gardée : couleur d'origine même là où le modèle était sûr", Math.abs(col[0] - 0.8) < 1e-6);

// Suivi : objet qui se déplace
const scene2 = (x0) => { const p = new Uint8Array(Q * Q * 3).fill(90); for (let y = 30; y < 50; y++) for (let x = x0; x < x0 + 20; x++) { const i = (y * Q + x) * 3; p[i] = 200 + (x - x0); p[i + 1] = (y * 7) % 90; } return p; };
t("suivi : déplacement mesuré", shiftOf(pv, scene2(40), scene2(51), 192, 108).join() === "11,0"); t("suivi : masque déplacé", shifted(pv, [11, 0])[35 * Q + 65] === 6 && shifted(pv, [11, 0])[35 * Q + 45] < 0);

// Traces de l'ancien décor : décor vert vu ailleurs dans la vidéo, personne orange, liseré à moitié vert
const w3 = 160, h3 = 160, n3 = w3 * h3, make = (px) => { const rgb = Buffer.alloc(n3 * 3), al = new Float32Array(n3), f = new Float32Array(n3 * 3); for (let y = 0; y < h3; y++) for (let x = 0; x < w3; x++) { const i = y * w3 + x, a = x < px ? 1 : x < px + 4 ? 1 - (x - px + 0.5) / 4 : 0, c = [230 * a + 20 * (1 - a), 120 * a + 180 * (1 - a), 40 * a + 60 * (1 - a)]; al[i] = a; for (let k = 0; k < 3; k++) { rgb[i * 3 + k] = c[k]; f[i + k * n3] = c[k] / 255; } } return { rgb, al, f }; };
const past = new OldScene(n3); for (let k = 0; k < 12; k++) { const q = make(40); past.add(q.rgb, q.al); } t("caméra posée reconnue", past.still());
const cl = make(80), ghost = 100 * w3 + 120; for (let y = 95; y < 105; y++) for (let x = 81; x < 130; x++) if (x > 84) cl.al[y * w3 + x] = 0.4; // voile laissé par le mouvement
const edge = 20 * w3 + 81, before3 = cl.f[edge + n3]; const same = Float32Array.from(cl.al); cleanEdges(cl.al, cl.f, cl.rgb, w3, h3, past, 1);
t("voile identique à l'ancien décor : effacé", cl.al[ghost] === 0); t(`liseré : couleur de l'ancien décor retirée (vert ${(before3 * 255) | 0} → ${(cl.f[edge + n3] * 255) | 0}, vrai 120)`, Math.abs(cl.f[edge + n3] * 255 - 120) < 6 && before3 * 255 > 135); t("personne intacte", cl.al[20 * w3 + 40] === 1);
const no = make(80); no.al[ghost] = 0.4; cleanEdges(no.al, no.f, no.rgb, w3, h3, past, 0); t("nettoyage désactivé : rien ne change", Math.abs(no.al[ghost] - 0.4) < 1e-6);
const lk = make(80), lockAll = new Float32Array(n3).fill(1); lk.al[ghost] = 0.4; cleanEdges(lk.al, lk.f, lk.rgb, w3, h3, past, 2, lockAll); t("zone gardée jamais nettoyée", Math.abs(lk.al[ghost] - 0.4) < 1e-6);
const cr = make(80).al; cr[150 * w3 + 150] = 0.9; dropCrumbs(cr, w3, h3); t("miette isolée effacée", cr[150 * w3 + 150] === 0 && cr[0] === 1);
const mv = new OldScene(n3); for (let k = 0; k < 12; k++) { const b3 = Buffer.alloc(n3 * 3); for (let i = 0; i < b3.length; i++) b3[i] = ((((i / 3) | 0) % w3) + k * 9) % 32 < 16 ? 40 : 200; mv.add(b3, new Float32Array(n3)); } t("caméra mobile reconnue", !mv.still());

console.log(`${ok} vérifications OK, ${ko} échec(s).`); process.exit(ko ? 1 : 0);
