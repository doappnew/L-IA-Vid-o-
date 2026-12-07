import React from "react";
import {
  AbsoluteFill, Audio, Img, OffthreadVideo, Sequence as RSequence, interpolate,
  spring, staticFile, useCurrentFrame, useVideoConfig, Easing,
} from "remotion";
import { StoryboardT, SequenceT, backgroundOf } from "../schemas/storyboard";
import { accentColor, cssBackground, frameStyle, type BackgroundT } from "../schemas/color";
import { PhoneFrame } from "./PhoneFrame";
import { Markers, stepZoom } from "./Markers";
import { frameLayout, safeScale, phoneSide, FREE_ZOOM, MAX_ZOOM } from "./layout";

const resolve = (src: string) => (src.startsWith("http") ? src : staticFile(src));

const Scene: React.FC<{ seq: SequenceT; sb: StoryboardT; bg: BackgroundT; frames: number; index: number }> = ({ seq, sb, bg, frames, index }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const p = frame / Math.max(1, frames - 1);

  const fadeIn = seq.transition === "none" ? 1 : interpolate(frame, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = seq.transition === "none" ? 1 : interpolate(frame, [frames - 10, frames], [1, 0], { extrapolateLeft: "clamp" });
  // Alternance : scènes impaires téléphone à droite (x = 1400), paires à gauche (x = 520), sauf choix explicite.
  const side = phoneSide(seq.layout, index);
  const dir = side === "left" ? -1 : 1; // le glissement d'entrée vient du côté du téléphone
  // Entrée du téléphone : glissement avec léger rebond et petite rotation qui se corrige.
  const enter = spring({ frame, fps, config: { damping: 11, stiffness: 110, mass: 0.7 } });
  const phoneX = dir * 160 * (1 - enter);
  const phoneRot = (side === "center" ? 0 : dir) * 2.5 * (1 - enter);

  // Zooms : +12 % au plus ; sans cible, zoom léger (+6 %) pour ne couper aucun bord utile.
  let scale = 1, ty = 0;
  if (seq.animation === "zoom-in") scale = 1 + (FREE_ZOOM - 1) * p;
  if (seq.animation === "zoom-out") scale = FREE_ZOOM - (FREE_ZOOM - 1) * p;
  if (seq.animation === "pan-up") { scale = FREE_ZOOM; ty = -2.5 * p; }
  // Zoom ciblé sur la zone mise en évidence, sans jamais la couper.
  const hl = seq.highlight;
  let origin = "50% 50%";
  if (hl) {
    const ox = hl.x + hl.w / 2, oy = hl.y + hl.h / 2;
    origin = `${ox * 100}% ${oy * 100}%`;
    scale = 1 + (safeScale(ox, oy, hl, MAX_ZOOM) - 1) * Easing.inOut(Easing.cubic)(Math.min(1, p * 1.6));
    ty = 0;
  }
  // Marqueurs : un seul zoom doux, sur le marqueur actif (remplace les autres zooms).
  const steps = seq.steps ?? [];
  if (steps.length) {
    const z = stepZoom(steps, frame, fps);
    scale = z.scale; ty = 0; origin = `${z.ox * 100}% ${z.oy * 100}%`;
  }

  // Sous-titre affiché selon le temps réel de la voix.
  const t = frame / fps;
  const cue = seq.subtitles?.find((c) => t >= c.start && t < c.end);

  const titleSpring = spring({ frame: frame - 6, fps, config: { damping: 18 } });
  // Cadre aux proportions réelles de la capture ; les marqueurs utilisent la taille exacte de l'écran affiché.
  const L = frameLayout(width, height, seq.media.width, seq.media.height, side);
  const screenW = L.screenW, screenH = L.screenH;
  const accent = accentColor(sb.brand.primary, bg);
  const frameLook = frameStyle(bg.colors);

  const media = seq.media.type === "image"
    ? <Img src={resolve(seq.media.src)} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
    : <OffthreadVideo src={resolve(seq.media.src)} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} muted />;

  // Colonne du titre : de l'autre côté du téléphone (à gauche pour « center »).
  const gap = 80 * (width / 1920), edge = 120 * (width / 1920);
  const col = side === "left"
    ? { left: L.frameLeft + L.frameW + gap, right: edge }
    : { left: edge, right: width - L.frameLeft + gap };

  return (
    <AbsoluteFill style={{ opacity: fadeIn * fadeOut }}>
      <div style={{ position: "absolute", top: 0, bottom: 0, left: col.left, right: col.right, display: "flex", flexDirection: "column", justifyContent: "center",
        color: bg.textColor, fontFamily: "Inter, Helvetica, Arial, sans-serif", transform: `translateY(${(1 - titleSpring) * 40}px)`, opacity: titleSpring }}>
        <div style={{ width: 70, height: 8, borderRadius: 4, background: accent, marginBottom: 28 }} />
        <div style={{ fontSize: side === "center" ? 64 : 84, fontWeight: 800, lineHeight: 1.05 }}>{seq.title}</div>
        {seq.caption && <div style={{ fontSize: side === "center" ? 32 : 38, marginTop: 28, fontWeight: 500, lineHeight: 1.3 }}>{seq.caption}</div>}
      </div>
      {/* Téléphone : centre horizontal exact (1400 / 520 / 960 px), centré verticalement */}
      <div style={{ position: "absolute", left: L.frameLeft, top: L.frameTop, width: L.frameW, height: L.frameH,
        transform: `translateX(${phoneX}px) rotate(${phoneRot}deg)` }}>
        <PhoneFrame screenW={screenW} screenH={screenH} rim={L.rim} bezel={L.bezel} button={L.button} screenRadius={L.screenRadius}
          shadow={frameLook.shadow} glare={frameLook.glare} light={frameLook.light}>
          <div style={{ width: screenW, height: screenH, transform: `scale(${scale}) translateY(${ty}%)`, transformOrigin: origin, position: "relative" }}>
            {media}
            {steps.length > 0 && <Markers steps={steps} frame={frame} fps={fps} W={screenW} H={screenH} color={accent} />}
            {hl && !steps.length && (
              <div style={{
                position: "absolute", left: `${hl.x * 100}%`, top: `${hl.y * 100}%`,
                width: `${hl.w * 100}%`, height: `${hl.h * 100}%`,
                border: `4px solid ${sb.brand.primary}`, borderRadius: 14,
                boxShadow: `0 0 0 9999px rgba(0,0,0,.35)`,
                opacity: interpolate(frame, [10, 24], [0, 1], { extrapolateRight: "clamp" }),
              }} />
            )}
          </div>
        </PhoneFrame>
      </div>
      {seq.audio && <Audio src={resolve(seq.audio.src)} />}
      {cue && (
        // Sous-titres en bas, centrés dans la colonne de texte : ils ne recouvrent jamais la capture.
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 56, paddingLeft: col.left, paddingRight: col.right }}>
          <div style={{ maxWidth: "100%", padding: "14px 28px", borderRadius: 14, background: "rgba(0,0,0,.72)", color: "#FFFFFF",
            fontFamily: "Inter, Helvetica, Arial, sans-serif", fontSize: 40, fontWeight: 600, lineHeight: 1.25, textAlign: "center" }}>
            {cue.text}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

export const DemoVideo: React.FC<StoryboardT> = (sb) => {
  let start = 0;
  const bg = backgroundOf(sb);
  return (
    <AbsoluteFill style={{ background: cssBackground(bg) }}>
      {sb.sequences.map((seq, index) => {
        const frames = Math.round(seq.durationSec * sb.fps);
        const from = start;
        start += frames;
        return (
          <RSequence key={seq.id} from={from} durationInFrames={frames}>
            <Scene seq={seq} sb={sb} bg={bg} frames={frames} index={index} />
          </RSequence>
        );
      })}
    </AbsoluteFill>
  );
};
