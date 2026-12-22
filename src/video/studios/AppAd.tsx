import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { AppAdPropsT } from "../../schemas/studios";
import { PhoneFrame } from "../PhoneFrame";
import { AnimatedText, Gradient, MusicBed, Scenes, Subtitles, sec, src, timeline } from "./common";

type Scene = AppAdPropsT["scenes"][number];

/** Taille du téléphone selon le format et les proportions réelles de la capture (jamais rognée). */
function phoneSize(width: number, height: number, aspect: number, vertical: boolean, big: boolean) {
  const k = Math.min(width, height) / 1080;
  const border = 22 * k;
  let screenH = vertical ? height * (big ? 0.5 : 0.62) : height * 0.84;
  let screenW = screenH * aspect;
  const maxW = vertical ? width * 0.72 : width * 0.34;
  if (screenW > maxW) { screenW = maxW; screenH = screenW / aspect; }
  return { screenW, screenH, border, rim: 5 * k, bezel: 17 * k, button: 4 * k, radius: 44 * k };
}

const Phone: React.FC<{ scene: Scene; media: NonNullable<Scene["media"]>; vertical: boolean; big: boolean; frames: number }> = ({ scene, media: m, vertical, big, frames }) => {
  const f = useCurrentFrame(); const { fps, width, height } = useVideoConfig();
  const aspect = m.width && m.height ? m.width / m.height : 9 / 19.5;
  const s = phoneSize(width, height, aspect, vertical, big);
  const enter = spring({ frame: f, fps, config: { damping: 12, stiffness: 110, mass: 0.7 } });
  const zoom = scene.highlight ? 1 + 0.05 * Math.min(1, f / frames) : 1; // sans élément à montrer, la capture reste entière
  const hl = scene.highlight;
  const pulse = 0.5 + 0.5 * Math.sin((f / fps) * Math.PI * 2);
  const cx = vertical ? width / 2 : width * 0.72;
  const cy = vertical ? height * (big ? 0.72 : 0.62) : height / 2;
  const w = s.screenW + 2 * s.border, h = s.screenH + 2 * s.border;
  return (
    <div style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, transform: `translateY(${(1 - enter) * (vertical ? 300 : 0)}px) translateX(${(1 - enter) * (vertical ? 0 : 260)}px) rotate(${(1 - enter) * 4}deg)`, opacity: Math.min(1, enter * 1.4) }}>
      <PhoneFrame screenW={s.screenW} screenH={s.screenH} rim={s.rim} bezel={s.bezel} button={s.button} screenRadius={s.radius} shadow="0 40px 110px rgba(0,0,0,.55)">
        <div style={{ width: "100%", height: "100%", transform: `scale(${zoom})`, transformOrigin: hl ? `${(hl.x + hl.w / 2) * 100}% ${(hl.y + hl.h / 2) * 100}%` : "50% 50%" }}>
          <Img src={src(m.src)} style={{ width: "100%", height: "100%", objectFit: "contain", background: "#000" }} />
          {hl && f > 10 && (
            <div style={{ position: "absolute", left: `${hl.x * 100}%`, top: `${hl.y * 100}%`, width: `${hl.w * 100}%`, height: `${hl.h * 100}%`,
              border: `${4 + 2 * pulse}px solid #ffb01f`, borderRadius: 14, boxShadow: `0 0 ${20 + 20 * pulse}px rgba(255,176,31,.7)` }} />
          )}
        </div>
      </PhoneFrame>
    </div>
  );
};

const SceneView: React.FC<{ scene: Scene; props: AppAdPropsT; frames: number; lead: number }> = ({ scene, props, frames, lead }) => {
  const f = useCurrentFrame(); const { width, height } = useVideoConfig();
  const vertical = height > width;
  const u = Math.min(width, height) / 1080;
  const p = props.palette;
  const big = scene.kind === "hook" || scene.kind === "cta";
  // Accroche et fin sans capture choisie : on montre la première (accroche) ou la dernière (fin) capture de la publicité.
  const shots = props.scenes.flatMap((s) => (s.media ? [s.media] : []));
  const media = scene.media ?? (big ? shots[scene.kind === "hook" ? 0 : shots.length - 1] : undefined);
  const withPhone = Boolean(media) && scene.kind !== "problem";
  const textBox: React.CSSProperties = vertical
    ? { position: "absolute", left: 70 * u, right: 70 * u, top: withPhone ? 150 * u : height * 0.32, textAlign: "center" }
    : { position: "absolute", left: 120 * u, width: withPhone ? width * 0.44 : width - 240 * u, top: "50%", transform: "translateY(-50%)", textAlign: withPhone ? "left" : "center" };
  const ctaPulse = 1 + 0.04 * Math.sin((f / 30) * Math.PI * 1.6);
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, sans-serif", color: p.text }}>
      <Gradient a={p.bg1} b={p.bg2} angle={scene.kind === "problem" ? 200 : 135} />
      <AbsoluteFill style={{ background: `radial-gradient(60% 50% at ${vertical ? "50% 70%" : "72% 50%"}, ${p.accent}55, transparent 70%)` }} />
      {withPhone && <Phone scene={scene} media={media!} vertical={vertical} big={big} frames={frames} />}
      <div style={textBox}>
        <AnimatedText text={scene.title} delay={4} style={{ fontSize: (big ? (vertical ? 92 : 96) : vertical ? 72 : 76) * u, fontWeight: 900, lineHeight: 1.05, letterSpacing: "-0.02em" }} />
        {scene.text && (
          <div style={{ fontSize: (vertical ? 40 : 38) * u, marginTop: 24 * u, lineHeight: 1.3, opacity: interpolate(f, [14, 26], [0, 0.92], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>{scene.text}</div>
        )}
        {scene.kind === "cta" && (
          <div style={{ display: "inline-block", marginTop: 40 * u, padding: `${22 * u}px ${48 * u}px`, borderRadius: 999, background: p.accent, color: "#111",
            fontSize: 42 * u, fontWeight: 800, transform: `scale(${ctaPulse})`, boxShadow: `0 16px 40px ${p.accent}88` }}>{props.appName}</div>
        )}
      </div>
      {/* La voix commence avec la scène (après la transition d'entrée), comme prévu dans le plan de montage. */}
      {scene.voice && (
        <Sequence from={lead} layout="none">
          <Audio src={src(scene.voice.src)} />
          <Subtitles cues={scene.voice.subtitles} style={{ paddingBottom: (vertical ? 120 : 60) * u }} boxStyle={{ fontSize: (vertical ? 40 : 34) * u }} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

/** Publicité d'application (15 à 30 s) : accroche, problème, fonctionnalités réelles, appel à l'action. */
export const AppAd: React.FC<AppAdPropsT> = (props) => {
  const { fps, durationInFrames } = useVideoConfig();
  const tl = timeline(props.scenes.map((s) => s.durationSec), fps);
  const duck = props.scenes.flatMap((s, i) => (s.voice ? [[tl[i].from, tl[i].from + sec(s.voice.durationSec, fps)] as [number, number]] : []));
  return (
    <AbsoluteFill style={{ background: props.palette.bg1 }}>
      <Scenes items={props.scenes.map((s, i) => ({ key: s.id, frames: tl[i].frames, transition: s.transition, render: (fr, lead) => <SceneView scene={s} props={props} frames={fr} lead={lead} /> }))} />
      {props.music && <Sequence from={0} durationInFrames={durationInFrames}><MusicBed music={props.music} totalFrames={durationInFrames} duck={duck} /></Sequence>}
    </AbsoluteFill>
  );
};
