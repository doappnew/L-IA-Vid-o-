import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { ProductAdPropsT } from "../../schemas/studios";
import { AnimatedText, Gradient, KenBurns, MusicBed, Scenes, Subtitles, sec, src, timeline } from "./common";

type Scene = ProductAdPropsT["scenes"][number];

const SceneView: React.FC<{ scene: Scene; index: number; last: boolean; props: ProductAdPropsT; frames: number; lead: number }> = ({ scene, index, last, props, frames, lead }) => {
  const f = useCurrentFrame(); const { fps, width, height } = useVideoConfig();
  const vertical = height > width;
  const u = Math.min(width, height) / 1080;
  const p = props.palette;
  const m = scene.media;
  const portrait = m.width && m.height ? m.height > m.width : false;
  const fit = (vertical && !portrait) || (!vertical && portrait) ? "contain" : "cover";
  const tag = spring({ frame: f - 10, fps, config: { damping: 11, stiffness: 160 } });
  const ctaPulse = 1 + 0.04 * Math.sin((f / fps) * Math.PI * 1.6);
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, sans-serif", color: p.text, background: p.bg1 }}>
      <KenBurns media={m} frames={frames} index={index} volume={scene.volume} fit={fit} intensity={0.8} />
      <AbsoluteFill style={{ background: vertical
        ? `linear-gradient(180deg, ${p.bg1}00 40%, ${p.bg1}e6 82%)`
        : `linear-gradient(90deg, ${p.bg1}ee 0%, ${p.bg1}99 38%, ${p.bg1}00 62%)` }} />
      <div style={vertical
        ? { position: "absolute", left: 70 * u, right: 70 * u, bottom: 300 * u, textAlign: "center" }
        : { position: "absolute", left: 110 * u, width: width * 0.42, top: "50%", transform: "translateY(-50%)" }}>
        {index === 0 && <div style={{ fontSize: 34 * u, fontWeight: 700, color: p.accent, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 14 * u }}>{props.productName}</div>}
        <AnimatedText text={scene.title} delay={4} style={{ fontSize: (vertical ? 80 : 84) * u, fontWeight: 900, lineHeight: 1.05, letterSpacing: "-0.02em", textShadow: "0 4px 24px rgba(0,0,0,.45)" }} />
        {scene.text && <div style={{ fontSize: 38 * u, marginTop: 20 * u, lineHeight: 1.3, opacity: interpolate(f, [14, 26], [0, 0.94], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>{scene.text}</div>}
        {scene.showPrice && props.price && (
          <div style={{ display: "inline-block", marginTop: 28 * u, padding: `${14 * u}px ${30 * u}px`, borderRadius: 18 * u, background: p.accent, color: "#111",
            fontSize: 56 * u, fontWeight: 900, transform: `scale(${tag}) rotate(${(1 - tag) * -8}deg)` }}>{props.price}</div>
        )}
        {last && (
          <div style={{ marginTop: 30 * u }}>
            <div style={{ display: "inline-block", padding: `${20 * u}px ${46 * u}px`, borderRadius: 999, background: p.text, color: p.bg1, fontSize: 42 * u, fontWeight: 800,
              transform: `scale(${ctaPulse})`, boxShadow: "0 16px 40px rgba(0,0,0,.35)" }}>{props.cta}</div>
          </div>
        )}
      </div>
      {scene.voice && (
        <Sequence from={lead} layout="none">
          <Audio src={src(scene.voice.src)} />
          <Subtitles cues={scene.voice.subtitles} style={{ paddingBottom: (vertical ? 120 : 60) * u }} boxStyle={{ fontSize: (vertical ? 40 : 34) * u }} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

/** Publicité produit : photos/vidéos du produit, textes animés, prix seulement s'il a été saisi, voix off et musique libre de droits. */
export const ProductAd: React.FC<ProductAdPropsT> = (props) => {
  const { fps, durationInFrames } = useVideoConfig();
  const tl = timeline(props.scenes.map((s) => s.durationSec), fps);
  const duck = props.scenes.flatMap((s, i) => (s.voice ? [[tl[i].from, tl[i].from + sec(s.voice.durationSec, fps)] as [number, number]] : []));
  return (
    <AbsoluteFill style={{ background: props.palette.bg1 }}>
      <Gradient a={props.palette.bg1} b={props.palette.bg2} />
      <Scenes items={props.scenes.map((s, i) => ({ key: s.id, frames: tl[i].frames, transition: s.transition,
        render: (fr, lead) => <SceneView scene={s} index={i} last={i === props.scenes.length - 1} props={props} frames={fr} lead={lead} /> }))} />
      {props.music && <MusicBed music={props.music} totalFrames={durationInFrames} duck={duck} />}
    </AbsoluteFill>
  );
};
