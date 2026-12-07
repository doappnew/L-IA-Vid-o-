import React from "react";
import {
  AbsoluteFill, Audio, Img, OffthreadVideo, Sequence as RSequence, interpolate,
  spring, staticFile, useCurrentFrame, useVideoConfig, Easing,
} from "remotion";
import { StoryboardT, SequenceT, backgroundOf } from "../schemas/storyboard";
import { accentColor, cssBackground, frameStyle, type BackgroundT } from "../schemas/color";
import { PhoneFrame } from "./PhoneFrame";
import { Markers, stepZoom } from "./Markers";

const resolve = (src: string) => (src.startsWith("http") ? src : staticFile(src));

const Scene: React.FC<{ seq: SequenceT; sb: StoryboardT; bg: BackgroundT; frames: number }> = ({ seq, sb, bg, frames }) => {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const p = frame / Math.max(1, frames - 1);

  const fadeIn = seq.transition === "none" ? 1 : interpolate(frame, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = seq.transition === "none" ? 1 : interpolate(frame, [frames - 10, frames], [1, 0], { extrapolateLeft: "clamp" });
  const slideX = seq.transition === "slide" ? interpolate(frame, [0, 14], [120, 0], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }) : 0;

  let scale = 1, ty = 0;
  if (seq.animation === "zoom-in") scale = 1 + 0.12 * p;
  if (seq.animation === "zoom-out") scale = 1.12 - 0.12 * p;
  if (seq.animation === "pan-up") { scale = 1.1; ty = -6 * p; }
  // Zoom ciblé sur la zone mise en évidence
  const hl = seq.highlight;
  const origin = hl ? `${(hl.x + hl.w / 2) * 100}% ${(hl.y + hl.h / 2) * 100}%` : "50% 50%";
  let origin2 = origin;
  if (hl) scale = 1 + 0.2 * Easing.inOut(Easing.cubic)(Math.min(1, p * 1.6));
  // Marqueurs : un seul zoom doux, sur le marqueur actif (remplace les autres zooms).
  const steps = seq.steps ?? [];
  if (steps.length) {
    const z = stepZoom(steps, frame, fps);
    scale = z.scale; ty = 0; origin2 = `${z.ox * 100}% ${z.oy * 100}%`;
  }

  // Sous-titre affiché selon le temps réel de la voix.
  const t = frame / fps;
  const cue = seq.subtitles?.find((c) => t >= c.start && t < c.end);

  const titleSpring = spring({ frame: frame - 6, fps, config: { damping: 18 } });
  const phoneH = height * 0.86;
  const screenH = phoneH * (1 - 2 * 0.012), screenW = phoneH * 0.49 - 2 * phoneH * 0.012; // zone d'affichage du cadre
  const accent = accentColor(sb.brand.primary, bg);
  const frameLook = frameStyle(bg.colors);

  const media = seq.media.type === "image"
    ? <Img src={resolve(seq.media.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    : <OffthreadVideo src={resolve(seq.media.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} muted />;

  return (
    <AbsoluteFill style={{ opacity: fadeIn * fadeOut, transform: `translateX(${slideX}px)` }}>
      <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 110, padding: "0 140px" }}>
        <div style={{ flex: 1, color: bg.textColor, fontFamily: "Inter, Helvetica, Arial, sans-serif",
          transform: `translateY(${(1 - titleSpring) * 40}px)`, opacity: titleSpring }}>
          <div style={{ width: 70, height: 8, borderRadius: 4, background: accent, marginBottom: 28 }} />
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.05 }}>{seq.title}</div>
          {seq.caption && <div style={{ fontSize: 38, marginTop: 28, fontWeight: 500, lineHeight: 1.3 }}>{seq.caption}</div>}
        </div>
        <PhoneFrame height={phoneH} shadow={frameLook.shadow}>
          <div style={{ width: "100%", height: "100%", transform: `scale(${scale}) translateY(${ty}%)`, transformOrigin: origin2, position: "relative" }}>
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
      </AbsoluteFill>
      {seq.audio && <Audio src={resolve(seq.audio.src)} />}
      {cue && (
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 48 }}>
          <div style={{ maxWidth: 1500, padding: "14px 28px", borderRadius: 14, background: "rgba(0,0,0,.72)", color: "#FFFFFF",
            fontFamily: "Inter, Helvetica, Arial, sans-serif", fontSize: 44, fontWeight: 600, lineHeight: 1.25, textAlign: "center" }}>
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
      {sb.sequences.map((seq) => {
        const frames = Math.round(seq.durationSec * sb.fps);
        const from = start;
        start += frames;
        return (
          <RSequence key={seq.id} from={from} durationInFrames={frames}>
            <Scene seq={seq} sb={sb} bg={bg} frames={frames} />
          </RSequence>
        );
      })}
    </AbsoluteFill>
  );
};
