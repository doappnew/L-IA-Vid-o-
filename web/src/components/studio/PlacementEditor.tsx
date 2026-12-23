"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MAX_POINTS, MAX_ZONES, type CreatorDocT, type ZoneT } from "@/lib/studio-docs";
import { EDGE, SHADOW, autoPlacement, decorCrop, decorToOutput, innerEdges, lightGain, placeAtSpot, placementRect, type Box, type Spot } from "@/lib/placement.mjs";
import { spotsFor } from "@/lib/spots";
import { personMask } from "@/lib/selfie";
import { Framing, type Choice } from "@/lib/framing";
import type { ElementT } from "@/lib/elements-ai";
import { contains, type Pt } from "@/lib/contour";

type Mode = "place" | "keep" | "erase" | "front" | "decor";
type Poly = Pt[];
type Past = Pick<CreatorDocT, "placement" | "decorView" | "keep" | "erase" | "front" | "light" | "shadow">;
const past = (d: CreatorDocT): Past => ({ placement: d.placement, decorView: d.decorView, keep: d.keep, erase: d.erase, front: d.front, light: d.light, shadow: d.shadow });
const LEVELS = [["Exact"], ["Petit", "Grand"], ["Petit", "Moyen", "Grand"]];
const GRID: Poly = Array.from({ length: 30 }, (_, i) => [((i % 6) + 0.5) / 6, (Math.floor(i / 6) + 0.5) / 5]);
const RATIO = { "9:16": [540, 960], "16:9": [960, 540], "1:1": [720, 720] } as const;
const MODES: { id: Mode; label: string }[] = [
  { id: "place", label: "Placer" }, { id: "keep", label: "Garder" }, { id: "erase", label: "Enlever" }, { id: "front", label: "Mettre devant" }, { id: "decor", label: "Décor" },
];
const HELP: Record<Mode, string> = {
  place: "Glissez la personne avec un doigt. Avec deux doigts, agrandissez-la et tournez-la.",
  keep: "Touchez ce qu'il faut garder : la table, l'ordinateur, le gobelet… Le contour se fait tout seul. La personne est déjà gardée.",
  erase: "Touchez ce qu'il faut enlever : un passant, un objet gênant. Le contour se fait tout seul.",
  front: "Touchez dans le décor ce qui doit passer devant la personne : un bureau, une table.",
  decor: "Glissez pour choisir la partie du décor à montrer.",
};
const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const trace = (g: CanvasRenderingContext2D, p: number[][], w: number, h: number) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h))); g.closePath(); };
const jpeg = (src: HTMLCanvasElement | HTMLImageElement, w: number, h: number, side: number) => { const k = Math.min(1, side / Math.max(w, h)), c = canvas(w * k, h * k); c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.82).split(",")[1]; };
/** Couleur moyenne ; pour la personne, pondérée par la transparence. */
function mean(c: HTMLCanvasElement): number[] {
  const s = canvas(48, 48), g = s.getContext("2d", { willReadFrequently: true })!; g.drawImage(c, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data, m = [0, 0, 0]; let n = 0;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a < 0.5) continue; for (let k = 0; k < 3; k++) m[k] += d[i + k] * a; n += a; }
  return m.map((v) => (n ? v / n : 128));
}

/** Placement de la personne sur le décor AVANT la création : même géométrie que le moteur de rendu (lib/placement.mjs). */
export function PlacementEditor({ projectId, doc, update: write, videoUrl, decorUrl, decorId, ai }: {
  projectId: string; doc: CreatorDocT; update: (p: Partial<CreatorDocT>) => void; videoUrl: string | null; decorUrl: string | null; decorId: string | null; ai: boolean;
}) {
  const stage = useRef<HTMLCanvasElement>(null), video = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>("place");
  const [frame, setFrame] = useState<HTMLCanvasElement | null>(null);
  const [mask, setMask] = useState<HTMLCanvasElement | null>(null);
  const [decor, setDecor] = useState<HTMLImageElement | null>(null);
  const [time, setTime] = useState(0), [len, setLen] = useState(0);
  const [busy, setBusy] = useState(""), [err, setErr] = useState(""), [note, setNote] = useState("");
  const [found, setFound] = useState<Spot[]>([]);
  const [draft, setDraft] = useState<Poly>([]);
  const [W, H] = RATIO[doc.format];
  const [byHand, setByHand] = useState(false);
  const [aim, setAim] = useState<{ state: "off" | "load" | "study" | "ready" | "ask" | "error"; part: number }>({ state: "off", part: 0 });
  const [dots, setDots] = useState<Poly>([]);
  const [pick, setPick] = useState<{ mode: "keep" | "erase" | "front"; list: Choice[]; level: number; at: Pt } | null>(null); // dernier objet cadré : sa taille reste réglable

  /* ---------- Retour et refaire ---------- */
  const history = useRef<{ back: Past[]; next: Past[]; key: string; when: number }>({ back: [], next: [], key: "", when: 0 }), [, tick] = useState(0);
  const update = (p: Partial<CreatorDocT>, key = "") => { // une suite de petits mouvements (glisser, curseur) compte pour une seule étape
    const h = history.current, now = Date.now(); if (!key || key !== h.key || now - h.when > 1200) h.back = [...h.back.slice(-39), past(doc)]; h.next = []; h.key = key; h.when = now; write(p); tick((n) => n + 1);
  };
  const travel = (to: "back" | "next") => { const h = history.current, s = h[to].pop(); if (!s) return; h[to === "back" ? "next" : "back"].push(past(doc)); h.key = ""; setPick(null); setDraft([]); setNote(""); write(s); tick((n) => n + 1); };
  useEffect(() => { history.current = { back: [], next: [], key: "", when: 0 }; setPick(null); }, [decorUrl, doc.format]);

  useEffect(() => { // décor
    setDecor(null); setFound([]); if (!decorUrl) return;
    const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => setDecor(i); i.onerror = () => setErr("Décor illisible dans l'aperçu."); i.src = decorUrl;
    return () => { i.onload = i.onerror = null; };
  }, [decorUrl]);

  const grab = useCallback(async () => { // image de la vidéo à l'instant choisi, puis repérage de la personne
    const v = video.current; if (!v?.videoWidth) return;
    const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)), c = canvas(v.videoWidth * k, v.videoHeight * k);
    try { c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height); c.getContext("2d")!.getImageData(0, 0, 1, 1); }
    catch { setBusy(""); setErr("Aperçu indisponible sur ce navigateur. La vidéo peut quand même être créée."); return; }
    setFrame(c); setBusy("Repérage de la personne…");
    try { setMask(await personMask(c)); setErr(""); }
    catch { setMask(null); setErr("Repérage impossible sur ce téléphone : l'image entière est affichée. Le détourage sera fait pendant la création."); }
    setBusy("");
  }, []);

  const box = useMemo<Box | null>(() => { // zone occupée par la personne (0..1)
    if (!mask) return null;
    const w = 160, h = Math.max(1, Math.round((160 * mask.height) / mask.width)), s = canvas(w, h), g = s.getContext("2d", { willReadFrequently: true })!; g.drawImage(mask, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, col = new Array(w).fill(0), row = new Array(h).fill(0);
    for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d[i] > 128) { col[x]++; row[y]++; }
    const l = col.findIndex((n) => n > 1), t = row.findIndex((n) => n > 1); if (l < 0 || t < 0) return null;
    return { l: l / w, t: t / h, r: (w - [...col].reverse().findIndex((n) => n > 1)) / w, b: (h - [...row].reverse().findIndex((n) => n > 1)) / h };
  }, [mask]);

  const auto = useMemo(() => {
    if (!frame) return null; let b = box;
    for (const z of doc.keep) for (const [x, y] of z.p) b = b ? { l: Math.min(b.l, x), t: Math.min(b.t, y), r: Math.max(b.r, x), b: Math.max(b.b, y) } : { l: x, t: y, r: x, b: y };
    return autoPlacement(frame.width, frame.height, W, H, b && { l: b.l * frame.width, t: b.t * frame.height, r: b.r * frame.width, b: b.b * frame.height });
  }, [frame, box, doc.keep, W, H]);
  const place = doc.placement ?? auto;

  const cut = useMemo(() => { // personne détourée, avec les zones gardées et enlevées
    if (!frame || !place) return null;
    const c = canvas(frame.width, frame.height), g = c.getContext("2d")!, w = c.width, h = c.height;
    if (mask) g.drawImage(mask, 0, 0); else g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "destination-out"; for (const z of doc.erase) { trace(g, z.p, w, h); g.fill(); }
    g.globalCompositeOperation = "source-over"; for (const z of doc.keep) { trace(g, z.p, w, h); g.fill(); }
    g.globalCompositeOperation = "source-in"; g.drawImage(frame, 0, 0);
    g.globalCompositeOperation = "destination-out"; const e = innerEdges(place, w, h, W, H);
    const fade = (x0: number, y0: number, x1: number, y1: number, r: [number, number, number, number]) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, "#000"); q.addColorStop(1, "transparent"); g.fillStyle = q; g.fillRect(...r); };
    const ex = w * EDGE, ey = h * EDGE;
    if (e.left) fade(0, 0, ex, 0, [0, 0, ex, h]); if (e.right) fade(w, 0, w - ex, 0, [w - ex, 0, ex, h]); if (e.top) fade(0, 0, 0, ey, [0, 0, w, ey]); if (e.bottom) fade(0, h, 0, h - ey, [0, h - ey, w, ey]);
    return c;
  }, [frame, mask, doc.keep, doc.erase, place, W, H]);

  const back = useMemo(() => { // partie visible du décor
    if (!decor) return null; const c = canvas(W, H), r = decorCrop(decor.naturalWidth, decor.naturalHeight, W, H, doc.decorView);
    c.getContext("2d")!.drawImage(decor, r.x, r.y, r.w, r.h, 0, 0, W, H); return c;
  }, [decor, doc.decorView, W, H]);

  const lit = useMemo(() => { // lumière accordée au décor
    if (!cut || !back || !doc.light) return cut;
    const k = lightGain(mean(back), mean(cut)), c = canvas(cut.width, cut.height), g = c.getContext("2d")!; g.drawImage(cut, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) for (let j = 0; j < 3; j++) d.data[i + j] *= k[j]; g.putImageData(d, 0, 0); return c;
  }, [cut, back, doc.light]);

  const zones = mode === "keep" || mode === "erase" || mode === "front" ? doc[mode] : null;
  const onSource = mode === "keep" || mode === "erase";
  const size: [number, number] = onSource && frame ? [frame.width, frame.height] : [W, H];
  useEffect(() => { // dessin
    const c = stage.current; if (!c) return; const [w, h] = size; if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
    const g = c.getContext("2d")!; g.clearRect(0, 0, w, h);
    const zone = (p: number[][], color: string) => { trace(g, p, w, h); g.fillStyle = color + "4d"; g.fill(); g.lineJoin = "round"; g.strokeStyle = "#fff"; g.lineWidth = Math.max(4, w / 110); g.stroke(); g.strokeStyle = color; g.lineWidth = Math.max(2, w / 240); g.stroke(); };
    if (onSource) {
      if (frame) g.drawImage(frame, 0, 0);
      doc.keep.forEach((z) => zone(z.p, "#16a34a")); doc.erase.forEach((z) => zone(z.p, "#dc2626")); if (draft.length > 1) zone(draft, mode === "keep" ? "#16a34a" : "#dc2626"); return;
    }
    if (back) g.drawImage(back, 0, 0); else { g.fillStyle = "#d9dbe8"; g.fillRect(0, 0, w, h); }
    const r = decor && decorCrop(decor.naturalWidth, decor.naturalHeight, w, h, doc.decorView);
    const fronts = r ? doc.front.map((z) => decorToOutput(z.p, decor!.naturalWidth, decor!.naturalHeight, r)) : [];
    if (mode !== "front" && lit && cut && place) {
      const q = placementRect(place, cut.width, cut.height, w, h);
      const put = (img: CanvasImageSource, dx = 0, dy = 0) => { g.save(); g.translate(q.cx + dx, q.cy + dy); g.rotate(q.angle); if (place.flip) g.scale(-1, 1); g.drawImage(img, -q.width / 2, -q.height / 2, q.width, q.height); g.restore(); };
      if (doc.shadow) {
        const s = canvas(cut.width, cut.height), sg = s.getContext("2d")!; sg.drawImage(cut, 0, 0); sg.globalCompositeOperation = "source-in"; sg.fillStyle = "#000"; sg.fillRect(0, 0, s.width, s.height);
        g.save(); g.globalAlpha = SHADOW.ambient; g.filter = `blur(${Math.round(h * SHADOW.blur)}px)`; put(s, w * SHADOW.dx, h * SHADOW.dy); g.restore();
        if (box && box.b < 0.985 && Math.abs(place.rot) < 20) { // pieds visibles : ombre au sol
          const fx = q.cx + ((box.l + box.r) / 2 - 0.5) * q.width * (place.flip ? -1 : 1), fy = q.cy + (box.b - 0.5) * q.height, rx = Math.max(10, ((box.r - box.l) * q.width) / 2.4);
          g.save(); g.translate(fx, fy); g.scale(1, 0.2); const o = g.createRadialGradient(0, 0, 0, 0, 0, rx * 1.5); o.addColorStop(0, `rgba(0,0,0,${SHADOW.contact})`); o.addColorStop(1, "transparent"); g.fillStyle = o; g.fillRect(-rx * 1.5, -rx * 1.5, rx * 3, rx * 3); g.restore();
        }
      }
      put(lit);
      if (back) for (const p of fronts) { g.save(); trace(g, p, w, h); g.clip(); g.drawImage(back, 0, 0); g.restore(); }
    }
    if (mode === "front") { fronts.forEach((p) => zone(p, "#2938e3")); if (draft.length > 1) zone(draft, "#2938e3"); }
  });

  /* ---------- Cadrage automatique ---------- */
  const target = onSource ? frame : mode === "front" ? back : null; // image sur laquelle on touche
  const framing = useRef<Framing | null>(null), studied = useRef<HTMLCanvasElement | null>(null), asked = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => () => { framing.current?.close(); framing.current = null; }, []);
  useEffect(() => {
    setPick(null); if (!target || byHand) return;
    if (studied.current === target) { setAim({ state: "ready", part: 1 }); return; } // déjà étudiée : rien à refaire
    setDots([]);
    framing.current ??= new Framing((e) => {
      if (e.type === "load") setAim({ state: "load", part: e.part }); else if (e.type === "study") setAim({ state: "study", part: 1 });
      else if (e.type === "ready") { studied.current = asked.current; setAim({ state: "ready", part: 1 }); framing.current?.scan(GRID); }
      else if (e.type === "spot") setDots((d) => [...d, [e.x, e.y]]);
      else { setAim({ state: "error", part: 0 }); setByHand(true); setErr("Cadrage automatique indisponible sur ce téléphone : entourez au doigt."); }
    }, MAX_POINTS);
    setAim({ state: "study", part: 0 }); asked.current = target; studied.current = null; framing.current.study(target);
  }, [target, byHand]);

  const toDecor = (p: Poly): Poly => { if (!decor) return p; const r = decorCrop(decor.naturalWidth, decor.naturalHeight, W, H, doc.decorView); return p.map(([x, y]) => [clamp((x * r.w + r.x) / decor.naturalWidth, 0, 1), clamp((y * r.h + r.y) / decor.naturalHeight, 0, 1)]); };
  const local = (z: ZoneT): Poly => { if (mode !== "front" || !decor) return z.p; return decorToOutput(z.p, decor.naturalWidth, decor.naturalHeight, decorCrop(decor.naturalWidth, decor.naturalHeight, W, H, doc.decorView)) as Poly; };
  const asZone = (c: Choice, at: Pt): ZoneT => (mode === "front" ? { p: toDecor(c.p) } : { p: c.p, at, t: Math.round(time * 100) / 100 });
  async function tap(x: number, y: number) {
    if (mode !== "keep" && mode !== "erase" && mode !== "front") return; const list = doc[mode];
    const hit = list.findLastIndex((z) => contains(local(z), x, y)); // toucher un objet déjà choisi le retire
    if (hit >= 0) { update({ [mode]: list.filter((_, i) => i !== hit) } as Partial<CreatorDocT>); setPick(null); return; }
    if (list.length >= MAX_ZONES) { setNote(`${MAX_ZONES} zones au maximum.`); return; }
    setAim({ state: "ask", part: 1 }); const found = (await framing.current?.touch(x, y)) ?? []; setAim({ state: "ready", part: 1 });
    if (!found.length) { setNote("Aucun objet net à cet endroit. Touchez plus au centre de l'objet, ou entourez-le au doigt."); return; }
    setNote(""); const level = found.reduce((b, c, i) => (c.score > found[b].score ? i : b), 0);
    update({ [mode]: [...list, asZone(found[level], [x, y])] } as Partial<CreatorDocT>); setPick({ mode, list: found, level, at: [x, y] });
  }
  /* ---------- Liste des objets par l'IA ---------- */
  const [items, setItems] = useState<ElementT[] | null>(null);
  useEffect(() => { setItems(null); }, [frame]);
  async function listObjects() {
    if (!frame) return; setBusy("L'IA repère les objets…"); setErr(""); setNote("");
    const r = await fetch(`/api/projects/${projectId}/studio/elements`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: jpeg(frame, frame.width, frame.height, 1024) }) }).catch(() => null);
    const j = await r?.json().catch(() => null); setBusy("");
    if (!r?.ok || !j) { setErr(j?.error ?? "L'IA ne répond pas. Touchez directement les objets sur l'image."); return; }
    setItems(j.items); if (!j.items.length) setNote("L'IA n'a repéré aucun objet à garder. Vous pouvez toucher l'image.");
  }
  async function toggle(e: ElementT) {
    if (mode !== "keep" && mode !== "erase") return; const list = doc[mode], has = list.findIndex((z) => z.label === e.label); setPick(null);
    if (has >= 0) { update({ [mode]: list.filter((_, i) => i !== has) } as Partial<CreatorDocT>); return; }
    if (list.length >= MAX_ZONES) { setNote(`${MAX_ZONES} zones au maximum.`); return; }
    const b = e.box, at: Pt = [(b.l + b.r) / 2, (b.t + b.b) / 2]; setAim({ state: "ask", part: 1 }); const found = (await framing.current?.touch(at[0], at[1], b)) ?? []; setAim({ state: "ready", part: 1 });
    const fit = (c: Choice) => { const x = c.p.map((q) => q[0]), y = c.p.map((q) => q[1]), l = Math.min(...x), r = Math.max(...x), t = Math.min(...y), d = Math.max(...y), i = Math.max(0, Math.min(r, b.r) - Math.max(l, b.l)) * Math.max(0, Math.min(d, b.b) - Math.max(t, b.t)); return i / ((r - l) * (d - t) + (b.r - b.l) * (b.b - b.t) - i); };
    const best = [...found].sort((x, y) => fit(y) * y.score - fit(x) * x.score)[0];
    if (!best || fit(best) < 0.3) { setNote(`« ${e.label} » n'a pas pu être cadré : touchez-le directement sur l'image.`); return; }
    const inner = contains(best.p, at[0], at[1]) ? at : best.p[0]; setNote(""); update({ [mode]: [...list, { ...asZone(best, inner), label: e.label }] } as Partial<CreatorDocT>);
  }
  const resize = (level: number) => { if (!pick || pick.mode !== mode) return; const list = doc[pick.mode]; update({ [pick.mode]: [...list.slice(0, -1), asZone(pick.list[level], pick.at)] } as Partial<CreatorDocT>, "cadrage"); setPick({ ...pick, level }); };

  /* ---------- Gestes ---------- */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const at = (e: React.PointerEvent) => { const r = stage.current!.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) }; };
  const down = (e: React.PointerEvent) => {
    if (!frame && mode !== "decor" && mode !== "front") return;
    e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, at(e));
    if (onSource || mode === "front") { if (byHand) setDraft([[at(e).x, at(e).y]]); else if (aim.state === "ready") tap(at(e).x, at(e).y); }
  };
  const move = (e: React.PointerEvent) => {
    const a = fingers.current.get(e.pointerId); if (!a) return; const p = at(e), dx = p.x - a.x, dy = p.y - a.y;
    if (onSource || mode === "front") { if (!byHand) return; fingers.current.set(e.pointerId, p); setDraft((d) => { const l = d[d.length - 1]; return l && Math.hypot(p.x - l[0], p.y - l[1]) < 0.008 ? d : [...d, [p.x, p.y]]; }); return; }
    if (mode === "decor") {
      if (decor) { const r = decorCrop(decor.naturalWidth, decor.naturalHeight, W, H, doc.decorView), fx = decor.naturalWidth - r.w, fy = decor.naturalHeight - r.h;
        update({ decorView: { ...doc.decorView, x: fx > 1 ? clamp(doc.decorView.x - (dx * r.w) / fx, 0, 1) : 0.5, y: fy > 1 ? clamp(doc.decorView.y - (dy * r.h) / fy, 0, 1)   : 0.5 } }, "decor"); }
      fingers.current.set(e.pointerId, p); return;
    }
    if (!place) return; let n = { ...place };
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) { // deux doigts : taille et rotation autour du milieu
      const v = (q: { x: number; y: number }) => ({ x: (q.x - other.x) * W, y: (q.y - other.y) * H }), u = v(a), t = v(p), k = Math.hypot(t.x, t.y) / Math.max(1, Math.hypot(u.x, u.y));
      let rot = n.rot + ((Math.atan2(t.y, t.x) - Math.atan2(u.y, u.x)) * 180) / Math.PI; rot = ((rot + 540) % 360) - 180;
      n = { ...n, w: clamp(n.w * k, 0.05, 6), rot };
    }
    n = { ...n, x: clamp(n.x + (other ? dx / 2 : dx), -0.5, 1.5), y: clamp(n.y + (other ? dy / 2 : dy), -0.5, 1.5) };
    fingers.current.set(e.pointerId, p); update({ placement: n }, "geste");
  };
  const up = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (!(onSource || mode === "front") || !draft.length) return;
    const step = Math.ceil(draft.length / MAX_POINTS); let p = draft.filter((_, i) => i % step === 0); setDraft([]);
    const area = Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0)) / 2;
    if (p.length < 3 || area < 0.0008) return;
    if (mode === "front") p = toDecor(p);
    const key = mode as "keep" | "erase" | "front"; if (doc[key].length >= MAX_ZONES) { setNote(`${MAX_ZONES} zones au maximum.`); return; }
    setPick(null); update({ [key]: [...doc[key], { p }] } as Partial<CreatorDocT>);
  };

  const go = (s: Spot) => {
    if (!frame || !decor) return; const b = box ?? { l: 0, t: 0, r: 1, b: 1 };
    const r = placeAtSpot(s, b, frame.width, frame.height, W, H, decor.naturalWidth, decor.naturalHeight);
    update({ placement: r.placement, decorView: r.decor, front: (s.front ?? []).map((p) => ({ p: p as Poly })) }); setMode("place");
    // Debout en pied (silhouette haute et étroite, pieds visibles) alors que la place est assise : on le dit, le détourage ne plie pas un corps.
    const upright = box && box.b < 0.985 && ((box.b - box.t) * frame.height) / ((box.r - box.l) * frame.width) > 2.1;
    setNote(s.pose === "sitting" && upright ? "Vous semblez filmé debout : la personne ne peut pas être assise automatiquement. Filmez-vous assis sur une chaise, de face, puis choisissez cette place." : s.note ?? "");
  };
  async function ask() {
    if (!frame || !decor) return; setBusy("L'IA étudie le décor…"); setErr(""); setNote("");
    const r = await fetch(`/api/projects/${projectId}/studio/place`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ person: jpeg(frame, frame.width, frame.height, 640), decor: jpeg(decor, decor.naturalWidth, decor.naturalHeight, 1024) }) }).catch(() => null);
    const j = await r?.json().catch(() => null); setBusy("");
    if (!r?.ok || !j) { setErr(j?.error ?? "L'IA ne répond pas. Placez la personne à la main."); return; }
    const s: Spot[] = j.places.map((p: Spot & { advice: string }) => ({ ...p, note: p.advice })); setFound(s);
    if (s[0]) go(s[0]); else setNote("L'IA n'a trouvé aucune place adaptée dans ce décor.");
  }

  const p = place;
  return (
    <div className="placer">
      <video ref={video} src={videoUrl ?? undefined} crossOrigin="anonymous" muted playsInline preload="auto" hidden
        onLoadedMetadata={(e) => { const v = e.currentTarget, d = Number.isFinite(v.duration) ? v.duration : 0; setLen(d); setBusy("Lecture de la vidéo…"); v.currentTime = Math.min(1, d / 2); setTime(Math.min(1, d / 2)); }}
        onSeeked={grab} onError={() => { setBusy(""); setErr("Vidéo illisible dans l'aperçu."); }} />
      <div className="seg placer-modes" role="radiogroup" aria-label="Outil">
        {MODES.map((m) => <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={mode === m.id ? "on" : ""} onClick={() => { setMode(m.id); setNote(""); setPick(null); }}>{m.label}{(m.id === "keep" || m.id === "erase" || m.id === "front") && doc[m.id].length ? ` (${doc[m.id].length})` : ""}</button>)}
      </div>
      <div className="placer-row placer-undo">
        <button type="button" className="btn ghost" disabled={!history.current.back.length} onClick={() => travel("back")}>↶ Retour</button>
        <button type="button" className="btn ghost" disabled={!history.current.next.length} onClick={() => travel("next")}>↷ Refaire</button>
        {zones && <button type="button" className="btn ghost" aria-pressed={byHand} onClick={() => { setByHand(!byHand); setErr(""); }}>{byHand ? "✨ Cadrage automatique" : "✏️ Entourer au doigt"}</button>}
      </div>
      <p className="mut">{byHand && zones ? "Entourez l'objet avec le doigt, sans lever." : HELP[mode]}</p>
      <div className="placer-stage" style={{ aspectRatio: `${size[0]} / ${size[1]}`, maxWidth: size[1] > size[0] ? 260 : size[1] === size[0] ? 380 : undefined }}>
        <canvas ref={stage} width={size[0]} height={size[1]} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Aperçu du placement de la personne sur le décor" />
        {zones && !byHand && aim.state !== "ask" && dots.filter(([x, y]) => !zones.some((z) => contains(local(z), x, y))).map(([x, y]) => <span key={`${x}-${y}`} className="placer-dot" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />)}
        {zones && !byHand && !busy && aim.state !== "ready" && aim.state !== "off" && <span className="placer-busy" role="status">{aim.state === "load" ? `Préparation (une seule fois) : ${Math.round(aim.part * 100)} %` : aim.state === "study" ? "Repérage des objets…" : "Cadrage…"}</span>}
        {busy && <span className="placer-busy" role="status">{busy}</span>}
      </div>
      {onSource && ai && !byHand && (items === null
        ? <div className="placer-spots"><button type="button" className="btn small" disabled={!frame || !!busy || aim.state !== "ready"} onClick={listObjects}>✨ Lister les objets</button></div>
        : items.length > 0 && <fieldset className="placer-list"><legend>{mode === "keep" ? "Cochez ce qu'il faut garder" : "Cochez ce qu'il faut enlever"}</legend>
            {items.map((e) => <label key={e.label} className="check"><input type="checkbox" disabled={aim.state !== "ready"} checked={(mode === "keep" ? doc.keep : doc.erase).some((z) => z.label === e.label)} onChange={() => toggle(e)} /> {e.label}</label>)}</fieldset>)}
      {pick && pick.mode === mode && pick.list.length > 1 && (
        <div className="placer-row" role="radiogroup" aria-label="Taille du cadrage"><span className="mut">Cadrage :</span>
          {pick.list.map((_, i) => <button key={i} type="button" role="radio" aria-checked={i === pick.level} className={`chip${i === pick.level ? " on" : ""}`} onClick={() => resize(i)}>{LEVELS[pick.list.length - 1][i]}</button>)}
        </div>)}
      {note && <p className="card notice" role="status">💡 {note}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      {mode === "place" && p && (<>
        <div className="placer-spots">
          {ai && <button type="button" className="btn small" disabled={!frame || !decor || !!busy} onClick={ask}>✨ L'IA place la personne</button>}
          {found.map((s, i) => <button key={`f${i}`} type="button" className="chip" onClick={() => go(s)}>✨ {s.label}</button>)}
          {spotsFor(decorId).map((s) => <button key={s.label} type="button" className="chip" disabled={!frame || !decor} onClick={() => go(s)}>{s.pose === "sitting" ? "🪑 " : ""}{s.label}</button>)}
        </div>
        <label>Taille<input type="range" min={5} max={300} value={Math.round(p.w * 100)} onChange={(e) => update({ placement: { ...p, w: +e.target.value / 100 } }, "taille")} /></label>
        <label>Rotation : {Math.round(p.rot)}°<input type="range" min={-180} max={180} value={Math.round(p.rot)} onChange={(e) => update({ placement: { ...p, rot: +e.target.value } }, "rotation")} /></label>
        <div className="placer-row">
          <button type="button" className="btn ghost" onClick={() => update({ placement: { ...p, x: 0.5 } })}>Centrer</button>
          <button type="button" className="btn ghost" onClick={() => update({ placement: { ...p, flip: !p.flip } })}>Retourner</button>
          <button type="button" className="btn ghost" disabled={!doc.placement} onClick={() => { update({ placement: null, front: [], decorView: { x: 0.5, y: 0.5, zoom: 1 } }); setNote(""); }}>Position automatique</button>
        </div>
        <label className="check"><input type="checkbox" checked={doc.light} onChange={(e) => update({ light: e.target.checked })} /> Accorder la lumière au décor</label>
        <label className="check"><input type="checkbox" checked={doc.shadow} onChange={(e) => update({ shadow: e.target.checked })} /> Ajouter une ombre</label>
      </>)}
      {mode === "decor" && <label>Zoom du décor<input type="range" min={100} max={300} value={Math.round(doc.decorView.zoom * 100)} onChange={(e) => update({ decorView: { ...doc.decorView, zoom: +e.target.value / 100 } }, "zoom")} /></label>}
      {zones && zones.length > 0 && (
        <div className="placer-row">
          <button type="button" className="btn ghost danger" onClick={() => update({ [mode]: [] } as Partial<CreatorDocT>)}>Tout effacer</button>
        </div>)}
      {len > 0.5 && <label>Moment de la vidéo : {time.toFixed(1)} s<input type="range" min={0} max={Math.max(0.1, len - 0.1)} step={0.1} value={time}
        onChange={(e) => { const t = +e.target.value; setTime(t); if (video.current) video.current.currentTime = t; }} /></label>}
      <p className="mut">Cet aperçu montre la position exacte. Le détourage de la vidéo finale est plus précis.{ai ? " Les boutons ✨ envoient une image de votre vidéo, et le décor pour le placement, à Google Gemini." : ""}</p>
    </div>
  );
}
