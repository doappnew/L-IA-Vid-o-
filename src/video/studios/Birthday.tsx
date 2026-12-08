import React from "react";
import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { BirthdayPropsT } from "../../schemas/studios";
import { AnimatedText, KenBurns, MusicBed, Scenes, sec } from "./common";

type Theme = { bg1: string; bg2: string; text: string; accent: string; font: string; titleFont: string; particles: string[]; shape: "confetti" | "sparkle" | "heart" | "dot" };
export const THEMES: Record<BirthdayPropsT["theme"], Theme> = {
  elegante: { bg1: "#1c1b22", bg2: "#3a3240", text: "#f8f4ec", accent: "#d4af37", font: "Inter, sans-serif", titleFont: "Georgia, 'DejaVu Serif', serif", particles: ["#d4af37", "#f8f4ec"], shape: "sparkle" },
  festive: { bg1: "#ff3d7f", bg2: "#7b2ff7", text: "#ffffff", accent: "#ffd60a", font: "Inter, sans-serif", titleFont: "Inter, sans-serif", particles: ["#ffd60a", "#22d3ee", "#ffffff", "#ff8fab"], shape: "confetti" },
  romantique: { bg1: "#ffd1dc", bg2: "#ff8fab", text: "#5c1630", accent: "#b5174a", font: "Inter, sans-serif", titleFont: "Georgia, 'DejaVu Serif', serif", particles: ["#ffffff", "#b5174a"], shape: "heart" },
  familiale: { bg1: "#fff4e0", bg2: "#ffd8a8", text: "#4a2a0c", accent: "#e8590c", font: "Inter, sans-serif", titleFont: "Inter, sans-serif", particles: ["#e8590c", "#2b8a3e", "#1971c2"], shape: "dot" },
  moderne: { bg1: "#0f172a", bg2: "#1e293b", text: "#f1f5f9", accent: "#22d3ee", font: "Inter, sans-serif", titleFont: "Inter, sans-serif", particles: ["#22d3ee", "#a78bfa"], shape: "dot" },
  luxueuse: { bg1: "#050505", bg2: "#1a1a1a", text: "#f5e6b3", accent: "#c9a227", font: "Inter, sans-serif", titleFont: "Georgia, 'DejaVu Serif', serif", particles: ["#c9a227", "#f5e6b3"], shape: "sparkle" },
};

/** Particules décoratives déterministes (même rendu à chaque fois). */
const Particles: React.FC<{ theme: Theme; count?: number }> = ({ theme, count = 36 }) => {
  const f = useCurrentFrame(); const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {Array.from({ length: count }, (_, i) => {
        const r = (n: number) => ((Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1;
        const size = (8 + r(1) * 18) * Math.min(width, height) / 1080;
        const x = r(2) * width, speed = 0.6 + r(3) * 1.4;
        const y = ((r(4) * height + f * speed * 3) % (height + 60)) - 30;
        const color = theme.particles[i % theme.particles.length];
        const rot = f * (r(5) - 0.5) * 6;
        const common: React.CSSProperties = { position: "absolute", left: x, top: theme.shape === "confetti" || theme.shape === "dot" ? y : height - y, opacity: 0.85, transform: `rotate(${rot}deg)` };
        if (theme.shape === "confetti") return <div key={i} style={{ ...common, width: size * 0.6, height: size, background: color, borderRadius: 2 }} />;
        if (theme.shape === "heart") return <div key={i} style={{ ...common, color, fontSize: size * 1.4, lineHeight: 1 }}>♥</div>;
        if (theme.shape === "sparkle") return <div key={i} style={{ ...common, color, fontSize: size * 1.2, lineHeight: 1, opacity: 0.4 + 0.5 * Math.abs(Math.sin((f + i * 9) / 14)) }}>✦</div>;
        return <div key={i} style={{ ...common, width: size, height: size, borderRadius: "50%", background: color, opacity: 0.5 }} />;
      })}
    </AbsoluteFill>
  );
};

const TitleCard: React.FC<{ theme: Theme; top: string; name: string; sub?: string }> = ({ theme, top, name, sub }) => {
  const f = useCurrentFrame(); const { fps, width, height } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  const pop = spring({ frame: f - 10, fps, config: { damping: 10, stiffness: 120 } });
  return (
    <AbsoluteFill style={{ background: `linear-gradient(140deg, ${theme.bg1}, ${theme.bg2})`, color: theme.text, alignItems: "center", justifyContent: "center", textAlign: "center", padding: 80 * u }}>
      <Particles theme={theme} />
      <AnimatedText text={top} style={{ fontFamily: theme.titleFont, fontSize: 70 * u, fontWeight: 700, letterSpacing: "0.02em" }} />
      <div style={{ fontFamily: theme.titleFont, fontSize: 150 * u, fontWeight: 900, color: theme.accent, lineHeight: 1.05, marginTop: 20 * u,
        transform: `scale(${0.6 + 0.4 * pop})`, opacity: pop, textShadow: `0 10px 40px ${theme.accent}66` }}>{name}</div>
      {sub && <div style={{ fontFamily: theme.font, fontSize: 46 * u, marginTop: 40 * u, maxWidth: 1500 * u, lineHeight: 1.35,
        opacity: interpolate(f, [24, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>{sub}</div>}
    </AbsoluteFill>
  );
};

const MediaCard: React.FC<{ item: BirthdayPropsT["items"][number]; index: number; frames: number; theme: Theme; name: string }> = ({ item, index, frames, theme, name }) => {
  const f = useCurrentFrame(); const { width, height } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  const portrait = item.media.width && item.media.height ? item.media.height > item.media.width : false;
  const fit = portrait !== height > width ? "contain" : "cover"; // photo d'une autre orientation : entière, fond flouté
  return (
    <AbsoluteFill>
      <KenBurns media={item.media} frames={frames} index={index} volume={item.volume} fit={fit} />
      <AbsoluteFill style={{ background: "linear-gradient(0deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,0) 35%)" }} />
      {item.caption && (
        <div style={{ position: "absolute", left: 70 * u, right: 70 * u, bottom: 80 * u, color: "#fff", fontFamily: theme.titleFont, fontSize: 56 * u, fontWeight: 700,
          textShadow: "0 4px 20px rgba(0,0,0,.6)", opacity: interpolate(f, [8, 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>{item.caption}</div>
      )}
      <div style={{ position: "absolute", top: 50 * u, right: 50 * u, padding: `${10 * u}px ${24 * u}px`, borderRadius: 999, background: `${theme.bg1}cc`,
        color: theme.accent, fontFamily: theme.titleFont, fontWeight: 700, fontSize: 34 * u }}>{name}</div>
    </AbsoluteFill>
  );
};

/** Montage d'anniversaire : titre animé, photos et vidéos en mouvement, message personnalisé, musique. */
export const Birthday: React.FC<BirthdayPropsT> = (props) => {
  const { fps, durationInFrames } = useVideoConfig();
  const theme = THEMES[props.theme];
  const items = [
    { key: "titre", frames: sec(props.titleSec, fps), transition: "none" as const, render: () => <TitleCard theme={theme} top="Joyeux anniversaire" name={props.name} /> },
    ...props.items.map((it, i) => ({ key: `m${i}`, frames: sec(it.durationSec, fps), transition: it.transition,
      render: (fr: number) => <MediaCard item={it} index={i} frames={fr} theme={theme} name={props.name} /> })),
    { key: "fin", frames: sec(props.endSec, fps), transition: "fade" as const, render: () => <TitleCard theme={theme} top="Bon anniversaire" name={props.name} sub={props.message} /> },
  ];
  return (
    <AbsoluteFill style={{ background: theme.bg1 }}>
      <Scenes items={items} />
      {props.music && <Sequence from={0} durationInFrames={durationInFrames}><MusicBed music={props.music} totalFrames={durationInFrames} fadeOutFrames={45} /></Sequence>}
    </AbsoluteFill>
  );
};
