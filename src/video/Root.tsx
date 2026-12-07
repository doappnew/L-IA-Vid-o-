import React from "react";
import { Composition } from "remotion";
import { Storyboard, StoryboardT, totalSeconds } from "../schemas/storyboard";
import { DemoVideo } from "./DemoVideo";
import sample from "./sample-storyboard.json";

export const Root: React.FC = () => (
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
);
