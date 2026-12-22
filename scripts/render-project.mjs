// Rend la vidéo MP4 1080p d'un projet : storyboard validé + captures + voix depuis Supabase.
// Variables : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PROJECT_ID. La clé n'est jamais affichée.
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { checkLayout, report } from "./check-layout.mjs";
import path from "node:path";
import fs from "node:fs";

const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const PROJECT = (process.env.PROJECT_ID || "").trim();
const PREVIEW = process.env.PREVIEW === "true"; // images de contrôle du cadrage, sans vidéo ni écriture en base
const RENDER_ID = (process.env.RENDER_ID || "").trim(); // demande créée par le site (facultatif)
if (!URL_ || !KEY) { console.error("Secrets manquants : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY."); process.exit(1); }
if (!/^[0-9a-f-]{36}$/i.test(PROJECT)) { console.error("ID de projet invalide."); process.exit(1); }

const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
async function rest(q, init = {}) {
  const r = await fetch(`${URL_}/rest/v1/${q}`, { ...init, headers: { ...H, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Base de données ${r.status} : ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
async function download(p) {
  if (!String(p).startsWith(`${project.user_id}/`)) throw new Error("Fichier hors du compte du projet."); // la clé de service lit tout : on limite au propriétaire
  const r = await fetch(`${URL_}/storage/v1/object/media/${p.split("/").map(encodeURIComponent).join("/")}`, { headers: H });
  if (!r.ok) throw new Error(`Téléchargement impossible (${r.status}) : ${p}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Largeur et hauteur réelles d'une image (PNG, JPEG, WebP, GIF), lues dans son en-tête. */
export function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString("ascii", 0, 3) === "GIF") return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const c = b.toString("ascii", 12, 16);
    if (c === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (c === "VP8L") { const v = b.readUInt32LE(21); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; }
    if (c === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1];
      if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01 || m === 0xff) { o += m === 0xff ? 1 : 2; continue; }
      const len = b.readUInt16BE(o + 2);
      if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        let h = b.readUInt16BE(o + 5), w = b.readUInt16BE(o + 7);
        const orient = jpegOrientation(b);
        if (orient >= 5 && orient <= 8) [w, h] = [h, w]; // photo pivotée (EXIF) : affichée tournée
        return { width: w, height: h };
      }
      o += 2 + len;
    }
  }
  return null;
}
function jpegOrientation(b) {
  const i = b.indexOf(Buffer.from("Exif\0\0", "binary"));
  if (i < 0 || i > 65536) return 1;
  const t = i + 6, le = b.toString("ascii", t, t + 2) === "II";
  const r16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)), r32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  try {
    const ifd = t + r32(t + 4), n = r16(ifd);
    for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (r16(e) === 0x0112) return r16(e + 8); }
  } catch {}
  return 1;
}

/** Même calcul que web/src/lib/steps.ts (stepStartSec) : position du mot dans les sous-titres synchronisés. */
function stepStartSec(ratio, narration, sceneSec, audio) {
  const text = (narration || "").trim();
  if (audio && audio.text === text && audio.subtitles?.length) {
    const charPos = ratio * text.length; let consumed = 0;
    for (const c of audio.subtitles) {
      const start = text.indexOf(c.text, consumed);
      const from = start < 0 ? consumed : start, to = from + c.text.length;
      if (charPos < to || c === audio.subtitles[audio.subtitles.length - 1]) {
        const k = Math.min(1, Math.max(0, (charPos - from) / Math.max(1, c.text.length)));
        return Math.round((c.start + k * (c.end - c.start)) * 100) / 100;
      }
      consumed = to;
    }
  }
  return Math.round(Math.min(ratio, 0.95) * sceneSec * 100) / 100;
}

const root = path.resolve(import.meta.dirname, "..");
const pub = path.join(root, "out", "render-public");
fs.rmSync(pub, { recursive: true, force: true }); fs.mkdirSync(pub, { recursive: true });

const [project] = await rest(`projects?id=eq.${PROJECT}&select=*`);
if (!project) { console.error("Projet introuvable."); process.exit(1); }
const [sbRow] = await rest(`storyboards?project_id=eq.${PROJECT}&validated=eq.true&order=version.desc&limit=1&select=id,content`);
if (!sbRow) {
  if (RENDER_ID) await rest(`renders?id=eq.${RENDER_ID}&project_id=eq.${PROJECT}`, { method: "PATCH", body: JSON.stringify({ status: "failed", error: "Aucun storyboard validé." }) }).catch(() => {});
  console.error("Aucun storyboard validé pour ce projet : validez-le dans le site."); process.exit(1);
}

let render;
if (PREVIEW) render = { id: "apercu" };
else if (RENDER_ID) {
  if (!/^[0-9a-f-]{36}$/i.test(RENDER_ID)) { console.error("ID de rendu invalide."); process.exit(1); }
  // Seule une demande encore en attente démarre : une demande annulée (et recréditée) est ignorée.
  [render] = await rest(`renders?id=eq.${RENDER_ID}&project_id=eq.${PROJECT}&status=eq.queued`, { method: "PATCH", body: JSON.stringify({ status: "running", progress: 0, storyboard_id: sbRow.id, error: null }) });
  if (!render) { console.error("Demande de rendu introuvable, déjà traitée ou annulée : relancez-la depuis le site."); process.exit(1); }
} else {
  [render] = await rest("renders", { method: "POST", body: JSON.stringify({ project_id: PROJECT, user_id: project.user_id, storyboard_id: sbRow.id, status: "running", progress: 0 }) });
}
const update = (fields) => PREVIEW ? Promise.resolve() : rest(`renders?id=eq.${render.id}`, { method: "PATCH", body: JSON.stringify(fields) });

// Studios (publicité, anniversaire, clip, créateur) : composition choisie selon projects.studio.
if ((project.studio ?? "demo") !== "demo") {
  if (PREVIEW) { console.log("Le contrôle du cadrage ne concerne que le studio Démo."); process.exit(0); }
  const { renderStudio } = await import("./studio-render.mjs");
  try {
    await renderStudio({
      project, doc: sbRow.content, render, update, download, root, pub,
      upload: async (dest, file) => {
        const up = await fetch(`${URL_}/storage/v1/object/media/${dest}`, { method: "POST", headers: { ...H, "Content-Type": "video/mp4", "x-upsert": "true" }, body: file });
        if (!up.ok) throw new Error(`Envoi du MP4 impossible (${up.status}) : ${(await up.text()).slice(0, 200)}`);
        return file.length;
      },
    });
    process.exit(0);
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).replaceAll(KEY, "[clé]").slice(0, 500);
    await update({ status: "failed", error: msg }).catch(() => {});
    console.error("Échec :", msg);
    process.exit(1);
  }
}

try {
  const doc = sbRow.content;
  const assets = await rest(`assets?project_id=eq.${PROJECT}&select=id,storage_path`);
  const pathOf = new Map(assets.map((a) => [a.id, a.storage_path]));
  const sequences = [];
  for (const [i, s] of doc.scenes.entries()) {
    const img = pathOf.get(s.assetId);
    if (!img) throw new Error(`Scène ${i + 1} : capture introuvable.`);
    const imgName = `scene-${i + 1}${path.extname(img) || ".png"}`;
    const bytes = await download(img);
    fs.writeFileSync(path.join(pub, imgName), bytes);
    const size = imageSize(bytes);
    if (size) console.log(`Scène ${i + 1} : capture ${size.width}×${size.height}`);
    else console.log(`Scène ${i + 1} : taille de la capture illisible, proportions par défaut.`);
    let audio, subtitles;
    if (s.audio?.storagePath && s.audio.text === (s.narration || "").trim() && !s.audio.defect) {
      const aName = `voix-${i + 1}.wav`;
      fs.writeFileSync(path.join(pub, aName), await download(s.audio.storagePath));
      audio = { src: aName, durationSec: s.audio.durationSec };
      subtitles = s.audio.subtitles;
    } else if (s.narration?.trim()) console.log(`Scène ${i + 1} : pas de voix à jour, rendue sans voix.`);
    // La voix n'est jamais coupée : la scène dure au moins autant qu'elle.
    const durationSec = Math.max(s.durationSec, audio ? Math.ceil(audio.durationSec * 10) / 10 : 0);
    sequences.push({
      id: s.id, durationSec, media: { type: "image", src: imgName, ...(size ? { width: size.width, height: size.height } : {}) }, title: s.title,
      ...(s.caption ? { caption: s.caption } : {}), ...(s.narration ? { narration: s.narration } : {}),
      animation: s.animation, transition: s.transition, layout: ["left", "right", "center"].includes(s.layout) ? s.layout : "auto",
      ...(s.highlight ? { highlight: { x: s.highlight.x, y: s.highlight.y, w: s.highlight.w, h: s.highlight.h, label: s.highlight.label } } : {}),
      ...(audio ? { audio, subtitles } : {}),
      ...(s.steps?.length ? { steps: s.steps.slice(0, 4).map((st, k) => ({
        x: st.x, y: st.y, w: st.w, h: st.h, style: st.style, number: k + 1, ...(st.text ? { label: st.text.slice(0, 40) } : {}),
        startSec: Math.min(durationSec - 0.5, stepStartSec(st.startRatio, s.narration, durationSec, audio ? s.audio : null)),
      })) } : {}),
    });
  }
  const total = sequences.reduce((t, q) => t + q.durationSec, 0);
  if (total > doc.targetDurationSec) console.log(`Attention : ${total.toFixed(1)} s pour ${doc.targetDurationSec} s demandées (voix plus longues que les scènes).`);
  const inputProps = {
    projectName: doc.projectName, language: doc.language, style: doc.style,
    brand: { primary: project.brand_primary || "#6C5CE7", secondary: project.brand_secondary || "#0B0F1A" },
    ...(doc.background ? { background: doc.background } : {}),
    targetDurationSec: Math.max(doc.targetDurationSec, Math.ceil(total)), fps: 30, width: 1920, height: 1080, sequences,
  };

  const bundled = await bundle({ entryPoint: path.join(root, "src/video/index.ts"), publicDir: pub });
  const comp = await selectComposition({ serveUrl: bundled, id: "DemoVideo", inputProps, browserExecutable: process.env.CHROME_PATH || null });
  console.log(`Rendu ${comp.width}x${comp.height}, ${(comp.durationInFrames / comp.fps).toFixed(1)} s`);
  if (PREVIEW) {
    // Une image par capture, au moment où le dernier marqueur est affiché (ou au milieu de la scène).
    const dir = path.join(root, "out", "apercu"); fs.mkdirSync(dir, { recursive: true });
    // Une image par scène (côté automatique) + la même capture avec le téléphone de l'autre côté, une fois par forme.
    const shapes = new Set(); let startF = 0;
    const sideOf = (q, i) => (["left", "right", "center"].includes(q.layout) ? q.layout : i % 2 === 0 ? "right" : "left");
    for (const [i, q] of sequences.entries()) {
      const frames = Math.round(q.durationSec * 30);
      const last = q.steps?.length ? q.steps[q.steps.length - 1].startSec + 0.9 : q.durationSec * 0.6;
      const f = startF + Math.min(frames - 12, Math.round(last * 30));
      const shape = `${q.media.width ?? "x"}x${q.media.height ?? "x"}`;
      const side = sideOf(q, i);
      const shot = async (props, s) => {
        const name = `scene-${String(i + 1).padStart(2, "0")}-${shape}-telephone-${s === "right" ? "droite" : "gauche"}.png`;
        // Composition recalculée avec ces props (Remotion garde sinon celles de la première sélection).
        const c2 = props === inputProps ? comp : await selectComposition({ serveUrl: bundled, id: "DemoVideo", inputProps: props, browserExecutable: process.env.CHROME_PATH || null });
        await renderStill({ composition: c2, serveUrl: bundled, inputProps: props, frame: f, output: path.join(dir, name), browserExecutable: process.env.CHROME_PATH || null });
        console.log(`Aperçu : ${name}`);
      };
      await shot(inputProps, side);
      if (!shapes.has(shape)) {
        shapes.add(shape);
        const other = side === "left" ? "right" : "left";
        await shot({ ...inputProps, sequences: sequences.map((x, k) => (k === i ? { ...x, layout: other } : x)) }, other);
      }
      startF += frames;
    }
    // Mesures au pixel pour chaque forme réelle de capture, téléphone à droite et à gauche (tolérance 2 px).
    const res = await checkLayout([...shapes].filter((x) => !x.includes("x") || /^\d+x\d+$/.test(x)), ["right", "left"], path.join(root, "out", "controle-cadrage"));
    const txt = report(res);
    fs.writeFileSync(path.join(dir, "mesures.txt"), txt + "\n");
    console.log(txt);
    if (res.some((r) => !r.ok)) { console.error("Cadrage hors tolérance (2 px)."); process.exit(1); }
    console.log("OK : aperçus dans out/apercu");
    process.exit(0);
  }
  const out = path.join(root, "out", `${render.id}.mp4`);
  let last = 0;
  await renderMedia({
    composition: comp, serveUrl: bundled, codec: "h264", audioCodec: "aac", crf: 24, outputLocation: out, inputProps,
    browserExecutable: process.env.CHROME_PATH || null,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 100);
      if (p >= last + 10) { last = p; console.log(`Rendu ${p} %`); update({ progress: Math.min(95, p) }).catch(() => {}); }
    },
  });

  const dest = `${project.user_id}/${PROJECT}/renders/${render.id}.mp4`;
  const file = fs.readFileSync(out);
  const up = await fetch(`${URL_}/storage/v1/object/media/${dest}`, { method: "POST", headers: { ...H, "Content-Type": "video/mp4", "x-upsert": "true" }, body: file });
  if (!up.ok) throw new Error(`Envoi du MP4 impossible (${up.status}) : ${(await up.text()).slice(0, 200)}`);
  await update({ status: "done", progress: 100, output_path: dest });
  console.log(`OK : ${dest} (${(file.length / 1e6).toFixed(1)} Mo)`);
} catch (e) {
  const msg = (e instanceof Error ? e.message : String(e)).replaceAll(KEY, "[clé]").slice(0, 500);
  await update({ status: "failed", error: msg }).catch(() => {});
  console.error("Échec :", msg);
  process.exit(1);
}
