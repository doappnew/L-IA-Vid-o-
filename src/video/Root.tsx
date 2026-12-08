import React from "react";
import { Composition } from "remotion";
import { Storyboard, StoryboardT, totalSeconds } from "../schemas/storyboard";
import {
  AppAdProps, BirthdayProps, CreatorProps, FORMAT_SIZE, MusicClipProps, ProductAdProps, studioSeconds,
  type AppAdPropsT, type BirthdayPropsT, type CreatorPropsT, type MusicClipPropsT, type ProductAdPropsT,
} from "../schemas/studios";
import { DemoVideo } from "./DemoVideo";
import { AppAd } from "./studios/AppAd";
import { Birthday } from "./studios/Birthday";
import { MusicClip } from "./studios/MusicClip";
import { ProductAd } from "./studios/ProductAd";
import { Creator } from "./studios/Creator";
import sample from "./sample-storyboard.json";

const palette = { bg1: "#0b1a4a", bg2: "#2938e3", text: "#ffffff", accent: "#ffb01f" };
const img = (n: number) => ({ type: "image" as const, src: `samples/ecran${n}.png`, width: 1080, height: 2340 });

/** Taille et durée calculées à partir du format (9:16, 16:9, 1:1) et des durées réelles des scènes. */
const meta = (studio: Parameters<typeof studioSeconds>[0]) => ({ props }: { props: Record<string, unknown> }) => {
  const p = props as { format: keyof typeof FORMAT_SIZE; fps: number };
  const [width, height] = FORMAT_SIZE[p.format];
  return { width, height, fps: p.fps, durationInFrames: Math.max(1, Math.round(studioSeconds(studio, p) * p.fps)) };
};

export const Root: React.FC = () => (
  <>
    <Composition
      id="DemoVideo"
      component={DemoVideo}
      schema={Storyboard}
      defaultProps={Storyboard.parse(sample)}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={30}
      calculateMetadata={({ props }) => {
        const sb = props as StoryboardT;
        return {
          durationInFrames: Math.round(totalSeconds(sb) * sb.fps),
          fps: sb.fps,
          width: sb.width,
          height: sb.height,
        };
      }}
    />
    <Composition id="AppAd" component={AppAd as React.FC<any>} schema={AppAdProps} width={1080} height={1920} fps={30} durationInFrames={30}
      calculateMetadata={meta("app_ad")}
      defaultProps={AppAdProps.parse({
        format: "9:16", appName: "Mon app", palette,
        scenes: [
          { id: "a", kind: "hook", durationSec: 3, title: "Votre accroche ici" },
          { id: "b", kind: "feature", durationSec: 4, title: "Fonctionnalité visible", media: img(1), highlight: { x: 0.1, y: 0.3, w: 0.8, h: 0.15 } },
          { id: "c", kind: "cta", durationSec: 3, title: "Essayez-la" },
        ],
      }) as AppAdPropsT} />
    <Composition id="Birthday" component={Birthday as React.FC<any>} schema={BirthdayProps} width={1920} height={1080} fps={30} durationInFrames={30}
      calculateMetadata={meta("birthday")}
      defaultProps={BirthdayProps.parse({
        format: "16:9", theme: "festive", name: "Camille", message: "Plein de bonheur !", titleSec: 3, endSec: 4,
        items: [{ media: img(1), durationSec: 3 }, { media: img(2), durationSec: 3 }],
      }) as BirthdayPropsT} />
    <Composition id="MusicClip" component={MusicClip as React.FC<any>} schema={MusicClipProps} width={1080} height={1080} fps={30} durationInFrames={30}
      calculateMetadata={meta("music_clip")}
      defaultProps={MusicClipProps.parse({
        format: "1:1", ambiance: "neon", title: "Titre", music: { src: "samples/elan.mp3" }, durationSec: 8,
        beats: [0, 2, 4, 6], cuts: [{ media: img(1), startSec: 0, durationSec: 4 }, { media: img(2), startSec: 4, durationSec: 4 }],
      }) as MusicClipPropsT} />
    <Composition id="ProductAd" component={ProductAd as React.FC<any>} schema={ProductAdProps} width={1920} height={1080} fps={30} durationInFrames={30}
      calculateMetadata={meta("product_ad")}
      defaultProps={ProductAdProps.parse({
        format: "16:9", productName: "Produit", cta: "Commander", palette,
        scenes: [{ id: "a", media: img(1), durationSec: 4, title: "Votre produit" }, { id: "b", media: img(2), durationSec: 4, title: "Ses atouts" }],
      }) as ProductAdPropsT} />
    <Composition id="Creator" component={Creator as React.FC<any>} schema={CreatorProps} width={1080} height={1920} fps={30} durationInFrames={30}
      calculateMetadata={meta("creator")}
      defaultProps={CreatorProps.parse({
        format: "9:16", durationSec: 4, video: { src: "samples/createur.mp4" }, title: "Titre", palette,
        subtitles: [{ start: 0, end: 2, text: "Sous-titres automatiques" }],
      }) as CreatorPropsT} />
  </>
);
