// Test d'intégration du remplacement d'arrière-plan, avec les vrais modèles et de vraies vidéos fabriquées à partir de
// scripts/fixtures/personne.mp4 : cadence, durée, taille, son, rotation, vues de contrôle, annulation, nettoyage, sujet conservé.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NO_PERSON, probe, replaceBackground } from "./matting/job.mjs";
const FF = createRequire(import.meta.url)("ffmpeg-static"), root = path.resolve(import.meta.dirname, "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "detourage-")), f = (n) => path.join(dir, n), ff = (...a) => execFileSync(FF, ["-y", "-v", "error", ...a], { maxBuffer: 1e9 });
let ok = 0, ko = 0, msg0 = ""; const t = (n, v) => { if (v) { ok++; console.log("OK :", n); } else { ko++; console.error("ÉCHEC :", n); } };
const person = path.join(root, "scripts/fixtures/personne.mp4"), background = f("rouge.png"); ff("-f", "lavfi", "-i", "color=0xC80000:s=640x360", "-frames:v", "1", background);
const pixels = (file, n) => { const b = ff("-i", file, "-vf", `select=eq(n\\,${n})`, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"); return b; };
const count = (file) => ff("-i", file, "-an", "-vf", "scale=2:2", "-pix_fmt", "gray", "-f", "rawvideo", "-").length / 4;
const go = (source, o = {}) => replaceBackground({ source, background, out: f("sortie.mp4"), width: 540, height: 960, workDir: dir, modelsDir: path.join(root, "out/modeles"), quality: "performance", ...o });
const leftovers = () => fs.readdirSync(dir).filter((x) => /sujet-|images\.raw|partiel|vues\.mkv|resultat\.mkv/.test(x));

try {
  // Cadences et son
  for (const [fps, want] of [[24, 24], [25, 25], [60, 30]]) {
    const src = f(`v${fps}.mp4`); ff("-i", person, "-f", "lavfi", "-i", "sine=440", "-vf", `fps=${fps}`, "-c:v", "libx264", "-c:a", "aac", "-shortest", "-t", "0.8", src);
    const r = await go(src, fps === 25 ? { debugFile: f("controle.mp4") } : {}), p = await probe(f("sortie.mp4")), n = count(f("sortie.mp4"));
    t(`${fps} i/s → ${want} i/s, ${n} images, ${p.durationSec} s, son gardé`, r.fps === want && p.fps === want && n === r.frames && Math.abs(p.durationSec - (await probe(src)).durationSec) < 0.1 && p.audio);
    if (fps === 60) t("cadence réduite signalée", r.notes.some((x) => x.includes("60")));
    if (fps === 25) {
      t("vidéo de contrôle à quatre vues", count(f("controle.mp4")) === n);
      const px = pixels(f("sortie.mp4"), 5), at = (x, y) => [...px.subarray((y * 540 + x) * 3, (y * 540 + x) * 3 + 3)], c = at(20, 20);
      t(`décor exact dans les coins (${c})`, Math.abs(c[0] - 200) < 8 && c[1] < 8 && c[2] < 8);
      const B = r.stats.sujet, L = r.layout, k = L.width / +r.stats.travail.split("×")[0], m = at(Math.round(((B.l + B.r) / 2) * k + L.x), Math.round((B.t * 0.3 + B.b * 0.7) * k + L.y));
      t(`corps opaque et couleur du vêtement gardée (${m})`, m[0] > 120 && m[1] > 60 && m[2] < 90);
      t("tout le sujet est dans l'image", B.l * k + L.x >= -2 && B.r * k + L.x <= 542 && B.t * k + L.y >= -2);
    }
  }
  // Placement choisi, zones, premier plan, aperçu court
  const at2 = (file, n, x, y) => { const px = pixels(file, n); return [...px.subarray((y * 540 + x) * 3, (y * 540 + x) * 3 + 3)]; };
  const red = (c) => c[0] > 170 && c[1] < 25 && c[2] < 25;
  let q = await go(f("v24.mp4"), { placement: { x: 0.25, y: 0.25, w: 0.4, rot: 0, flip: false }, maxSec: 0.5 });
  t(`placement : personne en haut à gauche, reste vide, durée limitée (${q.frames} images)`, q.frames === 12 && !red(at2(f("sortie.mp4"), 5, 135, 290)) && red(at2(f("sortie.mp4"), 5, 400, 290)) && red(at2(f("sortie.mp4"), 5, 135, 700)));
  await go(f("v24.mp4"), { placement: { x: 0.25, y: 0.25, w: 0.4, rot: 90, flip: true }, maxSec: 0.2, light: true, shadow: true }); t("rotation, miroir, lumière et ombre : vidéo valide", count(f("sortie.mp4")) === 5);
  await go(f("v24.mp4"), { placement: { x: 0.5, y: 0.5, w: 1, rot: 0, flip: false }, maxSec: 0.2, front: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }); t("premier plan du décor devant la personne", red(at2(f("sortie.mp4"), 2, 270, 560)));
  await go(f("v24.mp4"), { placement: { x: 0.5, y: 0.5, w: 1, rot: 0, flip: false }, maxSec: 0.2, keep: [[[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]]], erase: [[[0.2, 0.3], [0.9, 0.3], [0.9, 1], [0.2, 1]]] });
  t("zone gardée visible, zone enlevée remplacée par le décor", !red(at2(f("sortie.mp4"), 2, 90, 270)) && red(at2(f("sortie.mp4"), 2, 300, 650)));
  msg0 = ""; await go(f("v24.mp4"), { placement: { x: -0.5, y: 0.5, w: 0.1, rot: 0, flip: false }, maxSec: 0.2 }).catch((e) => (msg0 = e.message)); t("personne hors de l'image : refus clair", /hors de l'image/.test(msg0));
  // Objet cadré au toucher : suivi pendant qu'il se déplace (carré bleu qui traverse l'image)
  ff("-i", person, "-f", "lavfi", "-i", "color=0x1040E0:s=50x50:r=30", "-filter_complex", "[0:v][1:v]overlay=x=10+130*t:y=20:shortest=1", "-t", "1.2", "-c:v", "libx264", "-crf", "14", f("carre.mp4"));
  const cube = (t0) => { const x = 10 + 130 * t0; return { p: [[x, 20], [x + 50, 20], [x + 50, 70], [x, 70]].map(([u, v]) => [u / 360, v / 360]), at: [(x + 25) / 360, 45 / 360], t: t0 }; }, blue = (c) => c[2] > 150 && c[0] < 90;
  q = await go(f("carre.mp4"), { placement: { x: 0.5, y: 0.5, w: 1, rot: 0, flip: false }, keep: [cube(0.5)] });
  const cx = (n) => Math.round((10 + 130 * (n / 30) + 25) * 1.5), cy = Math.round(45 * 1.5 + 210);
  t(`objet suivi du début à la fin (perdu ${q.stats.suiviPerdu})`, blue(at2(f("sortie.mp4"), 2, cx(2), cy)) && blue(at2(f("sortie.mp4"), 32, cx(32), cy)) && red(at2(f("sortie.mp4"), 32, cx(2) - 20, cy))); // (à droite au début : la tête de la personne, gardée)
  await go(f("carre.mp4"), { placement: { x: 0.5, y: 0.5, w: 1, rot: 0, flip: false }, erase: [cube(0.5)], maxSec: 0.6 }); t("objet enlevé pendant son déplacement", red(at2(f("sortie.mp4"), 2, cx(2), cy)) && red(at2(f("sortie.mp4"), 15, cx(15), cy)));
  // Rotation du téléphone
  ff("-i", person, "-vf", "scale=360:480,setsar=1,transpose=1", "-t", "0.4", "-c:v", "libx264", f("couche.mp4")); ff("-display_rotation", "90", "-i", f("couche.mp4"), "-c", "copy", f("tourne.mp4"));
  const rot = await go(f("tourne.mp4")); t(`rotation appliquée (${rot.stats.source})`, rot.stats.source.startsWith("360×480")); t("vidéo sans son : signalée", rot.notes.some((x) => /pas de son/.test(x)));
  // Deux passages identiques : aucun état gardé d'une vidéo à l'autre
  await go(f("v24.mp4")); const one = pixels(f("sortie.mp4"), 3); await go(f("v24.mp4")); t("même vidéo deux fois : résultat identique", one.equals(pixels(f("sortie.mp4"), 3)));
  t("fichiers temporaires supprimés", leftovers().length === 0);
  // Annulation
  const stop = new AbortController(); fs.rmSync(f("sortie.mp4")); let msg = "";
  await go(person, { signal: stop.signal, onProgress: (p) => p > 0.2 && stop.abort() }).catch((e) => (msg = e.message));
  t("annulation : arrêt propre, aucun fichier", msg === "Traitement annulé." && !fs.existsSync(f("sortie.mp4")) && leftovers().length === 0);
  // Refus clairs
  ff("-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=0.5", "-pix_fmt", "yuv420p", f("mire.mp4"));
  msg = ""; await go(f("mire.mp4")).catch((e) => (msg = e.message)); t("vidéo sans personne refusée", msg === NO_PERSON);
  fs.writeFileSync(f("faux.mp4"), "pas une vidéo"); msg = ""; await go(f("faux.mp4")).catch((e) => (msg = e.message)); t("faux fichier refusé", /illisible/.test(msg));
  // Vitesse réelle de cette machine en Full HD, réglage automatique
  ff("-i", person, "-vf", "scale=1080:1080,pad=1080:1920:0:840", "-t", "0.4", "-c:v", "libx264", f("hd.mp4"));
  const hd = await go(f("hd.mp4"), { quality: "auto", width: 1080, height: 1920 }); console.log(`Full HD : ${hd.stats.msParImage} ms par image, soit ${Math.round((hd.stats.msParImage * 1800) / 60000)} min pour 60 s à 30 i/s (${os.cpus().length} processeurs). ${JSON.stringify(hd.stats)}`);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log(`${ok} vérifications OK, ${ko} échec(s).`); process.exit(ko ? 1 : 0);
