import React from "react";
import {
  AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing,
} from "remotion";
import type { CueT, MediaT, TransitionT } from "../../schemas/studios";
import { TRANSITION_FRAMES } from "../../schemas/studios";

export const src = (s: string) => (s.startsWith("http") ? s : staticFile(s));
export const sec = (s: number, fps: number) => Math.max(1, Math.round(s * fps));

/** Plan de montage : début et durée (en images) de chaque scène, à partir des durées en secondes. */
export function timeline(durations: number[], fps: number) {
  let t = 0;
  return durations.map((d) => { const from = t, frames = sec(d, fps); t += frames; return { from, frames }; });
}

/**
 * Scènes enchaînées avec transition : chaque scène (sauf la première) commence TRANSITION_FRAMES plus tôt
 * et apparaît par-dessus la précédente (fondu, glissement ou zoom). La durée totale n'est pas modifiée.
 */
export const Scenes: React.FC<{
  items: { key: string; frames: number; transition: TransitionT; render: (frames: number, lead: number) => React.ReactNode }[];
}> = ({ items }) => {
  let t = 0;
  return (
    <>
      {items.map((it, i) => {
        const overlap = i === 0 || it.transition === "none" ? 0 : Math.min(TRANSITION_FRAMES, Math.floor(it.frames / 3));
        const from = t - overlap; t += it.frames;
        return (
          <Sequence key={it.key} from={from} durationInFrames={it.frames + overlap} layout="none">
            <Enter transition={it.transition} frames={overlap}>{it.render(it.frames + overlap, overlap)}</Enter>
          </Sequence>
        );
      })}
    </>
  );
};

/** Entrée d'une scène sur `frames` images. */
export const Enter: React.FC<{ transition: TransitionT; frames: number; children: React.ReactNode }> = ({ transition, frames, children }) => {
  const f = useCurrentFrame();
  const k = frames <= 0 ? 1 : interpolate(f, [0, frames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const style: React.CSSProperties = { opacity: transition === "none" ? 1 : k };
  if (transition === "slide") style.transform = `translateX(${(1 - k) * 100}%)`;
  if (transition === "zoom") style.transform = `scale(${1.18 - 0.18 * k})`;
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
};

/** Photo ou vidéo plein cadre, avec mouvement doux (zoom et glissement) sur les photos. */
export const KenBurns: React.FC<{
  media: MediaT; frames: number; index: number; volume?: number; intensity?: number; fit?: "cover" | "contain"; filter?: string;
}> = ({ media, frames, index, volume = 0, intensity = 1, fit = "cover", filter }) => {
  const f = useCurrentFrame();
  const p = Math.min(1, f / Math.max(1, frames));
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]][index % 4];
  const zoomIn = index % 2 === 0;
  const scale = 1 + 0.12 * intensity * (zoomIn ? p : 1 - p);
  const tx = dirs[0] * 2.5 * intensity * (p - 0.5), ty = dirs[1] * 2.5 * intensity * (p - 0.5);
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: fit, filter };
  if (media.type === "video")
    return <AbsoluteFill style={{ background: "#000" }}><OffthreadVideo src={src(media.src)} volume={volume} style={style} /></AbsoluteFill>;
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
      {fit === "contain" && <Img src={src(media.src)} style={{ ...style, position: "absolute", objectFit: "cover", filter: `blur(40px) brightness(.6) ${filter ?? ""}`, transform: "scale(1.2)" }} />}
      <Img src={src(media.src)} style={{ ...style, position: "absolute", transform: `scale(${scale}) translate(${tx}%, ${ty}%)` }} />
    </AbsoluteFill>
  );
};

/** Titre animé mot à mot. */
export const AnimatedText: React.FC<{ text: string; delay?: number; style?: React.CSSProperties; stagger?: number }> = ({ text, delay = 0, style, stagger = 3 }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  return (
    <div style={style}>
      {text.split(/\s+/).filter(Boolean).map((w, i) => {
        const k = spring({ frame: f - delay - i * stagger, fps, config: { damping: 14, stiffness: 140 } });
        return <span key={i} style={{ display: "inline-block", opacity: k, transform: `translateY(${(1 - k) * 40}px)`, marginRight: "0.28em" }}>{w}</span>;
      })}
    </div>
  );
};

/** Sous-titres synchronisés (temps en secondes depuis le début de la séquence). */
export const Subtitles: React.FC<{ cues: CueT[]; style?: React.CSSProperties; boxStyle?: React.CSSProperties }> = ({ cues, style, boxStyle }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const t = f / fps;
  const c = cues.find((q) => t >= q.start && t < q.end);
  if (!c) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", pointerEvents: "none", ...style }}>
      <div style={{ background: "rgba(0,0,0,.62)", color: "#fff", fontFamily: "Inter, sans-serif", fontWeight: 600, borderRadius: 16,
        padding: "12px 22px", textAlign: "center", lineHeight: 1.3, maxWidth: "86%", ...boxStyle }}>{c.text}</div>
    </AbsoluteFill>
  );
};

/** Musique de fond (en boucle si plus courte), baissée pendant la voix off (plages en images). */
export const MusicBed: React.FC<{ music: { src: string; volume: number; startSec?: number; loop?: boolean }; totalFrames: number; duck?: [number, number][]; fadeOutFrames?: number }> = ({ music, totalFrames, duck = [], fadeOutFrames = 30 }) => {
  const { fps } = useVideoConfig();
  return (
    <Audio src={src(music.src)} loop={music.loop ?? true} startFrom={Math.round((music.startSec ?? 0) * fps)}
      volume={(f) => {
        const ducked = duck.some(([a, b]) => f >= a - 6 && f <= b + 6) ? 0.35 : 1;
        const fadeIn = interpolate(f, [0, 12], [0, 1], { extrapolateRight: "clamp" });
        const fadeOut = interpolate(f, [totalFrames - fadeOutFrames, totalFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return music.volume * ducked * fadeIn * fadeOut;
      }} />
  );
};

/** Couche de fond dégradée. */
export const Gradient: React.FC<{ a: string; b: string; angle?: number }> = ({ a, b, angle = 135 }) => (
  <AbsoluteFill style={{ background: `linear-gradient(${angle}deg, ${a}, ${b})` }} />
);

/** Plus grand côté utile selon le format (pour adapter les tailles de texte). */
export const useUnit = () => { const { width, height } = useVideoConfig(); return Math.min(width, height) / 1080; };
