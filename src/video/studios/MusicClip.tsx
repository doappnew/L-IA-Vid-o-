import React from "react";
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { MusicClipPropsT } from "../../schemas/studios";
import { AnimatedText, KenBurns, MusicBed, Subtitles, sec } from "./common";

type Look = { filter?: string; overlay: string; text: string; accent: string; flash: string; intensity: number };
export const LOOKS: Record<MusicClipPropsT["ambiance"], Look> = {
  neon: { filter: "saturate(1.4) contrast(1.1)", overlay: "linear-gradient(135deg, rgba(255,0,200,.22), rgba(0,200,255,.22))", text: "#ffffff", accent: "#ff3df2", flash: "rgba(255,61,242,.35)", intensity: 1.2 },
  doux: { filter: "saturate(.9) brightness(1.05)", overlay: "linear-gradient(180deg, rgba(255,230,210,.18), rgba(255,255,255,0))", text: "#ffffff", accent: "#ffd6a5", flash: "rgba(255,255,255,.18)", intensity: 0.6 },
  retro: { filter: "sepia(.45) saturate(1.2) contrast(1.05)", overlay: "linear-gradient(180deg, rgba(255,140,0,.18), rgba(120,0,60,.18))", text: "#fff3d6", accent: "#ff9f1c", flash: "rgba(255,159,28,.3)", intensity: 0.9 },
  noir_blanc: { filter: "grayscale(1) contrast(1.25)", overlay: "linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,.25))", text: "#ffffff", accent: "#ffffff", flash: "rgba(255,255,255,.3)", intensity: 0.8 },
  energique: { filter: "saturate(1.3) contrast(1.15)", overlay: "linear-gradient(135deg, rgba(255,60,0,.15), rgba(255,200,0,.12))", text: "#ffffff", accent: "#ffd000", flash: "rgba(255,255,255,.45)", intensity: 1.4 },
};

/** Effet calé sur la musique : petit « coup » de zoom et flash à chaque temps fort. */
function beatPulse(beats: number[], t: number) {
  let last = -1;
  for (const b of beats) { if (b <= t) last = b; else break; }
  if (last < 0) return 0;
  const d = t - last;
  return d < 0.18 ? 1 - d / 0.18 : 0;
}

const Cut: React.FC<{ cut: MusicClipPropsT["cuts"][number]; index: number; frames: number; look: Look; beats: number[]; offsetSec: number }> = ({ cut, index, frames, look, beats, offsetSec }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const pulse = beatPulse(beats, offsetSec + f / fps);
  const enter = interpolate(f, [0, 3], [1.08, 1], { extrapolateRight: "clamp" }); // coupe franche sur le temps
  return (
    <AbsoluteFill style={{ transform: `scale(${enter + 0.025 * look.intensity * pulse})` }}>
      <KenBurns media={cut.media} frames={frames} index={index} volume={cut.volume} intensity={look.intensity} filter={look.filter} />
      <AbsoluteFill style={{ background: look.overlay, mixBlendMode: "screen" }} />
      <AbsoluteFill style={{ background: look.flash, opacity: pulse * 0.8 }} />
    </AbsoluteFill>
  );
};

/** Clip musical : les coupes tombent exactement sur les temps forts mesurés ; la piste d'origine est conservée. */
export const MusicClip: React.FC<MusicClipPropsT> = (props) => {
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const look = LOOKS[props.ambiance];
  const u = Math.min(width, height) / 1080;
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Inter, sans-serif" }}>
      {props.cuts.map((c, i) => {
        const from = Math.round(c.startSec * fps);
        const next = i + 1 < props.cuts.length ? Math.round(props.cuts[i + 1].startSec * fps) : durationInFrames;
        const frames = Math.max(1, next - from);
        return (
          <Sequence key={i} from={from} durationInFrames={frames} layout="none">
            <Cut cut={c} index={i} frames={frames} look={look} beats={props.beats} offsetSec={c.startSec} />
            {c.caption && (
              <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: (height > width ? 260 : 110) * u }}>
                <AnimatedText text={c.caption} stagger={2} style={{ color: look.text, fontSize: 64 * u, fontWeight: 800, textAlign: "center", maxWidth: "86%",
                  textShadow: `0 0 24px ${look.accent}, 0 4px 18px rgba(0,0,0,.7)` }} />
              </AbsoluteFill>
            )}
          </Sequence>
        );
      })}
      {(props.title || props.artist) && (
        <Sequence from={0} durationInFrames={Math.min(durationInFrames, sec(3.5, fps))} layout="none">
          <TitleOverlay title={props.title} artist={props.artist} look={look} />
        </Sequence>
      )}
      {props.lyrics.length > 0 && (
        <Subtitles cues={props.lyrics} style={{ paddingBottom: (height > width ? 160 : 50) * u }}
          boxStyle={{ fontSize: 44 * u, background: "rgba(0,0,0,.45)", color: look.text, textShadow: `0 0 12px ${look.accent}` }} />
      )}
      <MusicBed music={{ ...props.music, loop: false }} totalFrames={durationInFrames} fadeOutFrames={20} />
    </AbsoluteFill>
  );
};

const TitleOverlay: React.FC<{ title?: string; artist?: string; look: Look }> = ({ title, artist, look }) => {
  const f = useCurrentFrame(); const { width, height } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  const o = interpolate(f, [0, 10, 85, 105], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", textAlign: "center", opacity: o, background: "rgba(0,0,0,.25)" }}>
      {title && <AnimatedText text={title} style={{ color: look.text, fontSize: 110 * u, fontWeight: 900, textShadow: `0 0 40px ${look.accent}` }} />}
      {artist && <div style={{ color: look.accent, fontSize: 48 * u, fontWeight: 700, marginTop: 16 * u }}>{artist}</div>}
    </AbsoluteFill>
  );
};
