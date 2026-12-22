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

/** Zone de l'écran, en fractions de la largeur et de la hauteur. */
export type Area = { x: number; y: number; w: number; h: number };
const FULL: Area = { x: 0, y: 0, w: 1, h: 1 };

/**
 * Photo ou vidéo toujours entière, avec un mouvement doux.
 * Mêmes proportions que l'écran (à 8 % près) : plein cadre. Sinon : le média entier dans sa zone, sur son propre flou.
 */
export const KenBurns: React.FC<{
  media: MediaT; frames: number; index: number; volume?: number; intensity?: number; filter?: string; area?: Area; tint?: string;
}> = ({ media, frames, index, volume = 0, intensity = 1, filter, area, tint }) => {
  const f = useCurrentFrame(); const { width, height } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  const p = Math.min(1, f / Math.max(1, frames)), k = index % 2 === 0 ? p : 1 - p;
  const ratio = media.width && media.height ? media.width / media.height : null;
  const isVideo = media.type === "video";
  const full = !area && ratio !== null && Math.abs(Math.log(ratio / (width / height))) < 0.08;
  if (full) {
    const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", filter };
    return (
      <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
        {isVideo ? <OffthreadVideo src={src(media.src)} volume={volume} style={style} />
          : <Img src={src(media.src)} style={{ ...style, transform: `scale(${1 + 0.05 * intensity * k})` }} />}
      </AbsoluteFill>
    );
  }
  const z = area ?? FULL, m = area ? 0 : 0.03; // petite marge : le fond flouté encadre l'image
  const zw = width * (z.w - 2 * m), zh = height * (z.h - 2 * m);
  const w = ratio ? Math.min(zw, zh * ratio) : zw, h = ratio ? w / ratio : zh;
  const scale = 1 - 0.05 * Math.min(1.2, intensity) * (1 - k); // le zoom s'arrête à la taille de la zone
  const back: React.CSSProperties = { position: "absolute", width: "100%", height: "100%", objectFit: "cover", transform: "scale(1.2)", filter: `blur(${40 * u}px) brightness(.55) ${filter ?? ""}` };
  const front: React.CSSProperties = { width: "100%", height: "100%", objectFit: "contain", display: "block", filter };
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
      {isVideo ? <OffthreadVideo src={src(media.src)} muted style={back} /> : <Img src={src(media.src)} style={back} />}
      {tint && <AbsoluteFill style={{ background: tint }} />}
      <div style={{ position: "absolute", left: width * (z.x + z.w / 2) - w / 2, top: height * (z.y + z.h / 2) - h / 2, width: w, height: h, transform: `scale(${scale})`,
        ...(ratio ? { borderRadius: 28 * u, overflow: "hidden", boxShadow: `0 ${24 * u}px ${70 * u}px rgba(0,0,0,.45)` } : {}) }}>
        {isVideo ? <OffthreadVideo src={src(media.src)} volume={volume} style={front} /> : <Img src={src(media.src)} style={front} />}
      </div>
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
