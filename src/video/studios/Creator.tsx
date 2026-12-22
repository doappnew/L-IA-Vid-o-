import React from "react";
import { AbsoluteFill, OffthreadVideo, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { CreatorPropsT } from "../../schemas/studios";
import { AnimatedText, Subtitles, src } from "./common";

/**
 * Vidéo créateur : la vidéo arrive déjà incrustée sur le nouveau décor (ffmpeg, dans le workflow),
 * avec sa piste son d'origine. Ici on ajoute seulement le titre et les sous-titres.
 * Le son vient de la même vidéo que l'image : aucune désynchronisation possible.
 */
export const Creator: React.FC<CreatorPropsT> = (props) => {
  const f = useCurrentFrame(); const { width, height, fps } = useVideoConfig();
  const vertical = height > width;
  const u = Math.min(width, height) / 1080;
  const p = props.palette;
  const titleOpacity = interpolate(f, [0, 8, 3.2 * fps, 3.8 * fps], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Inter, sans-serif" }}>
      <OffthreadVideo src={src(props.video.src)} volume={1} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      {props.title && (
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: (vertical ? 540 : 300) * u, opacity: titleOpacity }}>
          <div style={{ background: p.bg1 + "dd", borderRadius: 22 * u, padding: `${16 * u}px ${34 * u}px`, maxWidth: "86%", textAlign: "center", borderBottom: `${6 * u}px solid ${p.accent}` }}>
            <AnimatedText text={props.title} style={{ color: p.text, fontSize: (vertical ? 64 : 60) * u, fontWeight: 900, lineHeight: 1.12 }} />
          </div>
        </AbsoluteFill>
      )}
      <Subtitles cues={props.subtitles} style={{ paddingBottom: (vertical ? 260 : 70) * u }}
        boxStyle={{ fontSize: (vertical ? 50 : 40) * u, background: "rgba(0,0,0,.7)", borderBottom: `${4 * u}px solid ${p.accent}` }} />
    </AbsoluteFill>
  );
};
