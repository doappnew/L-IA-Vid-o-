import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");
fs.mkdirSync(out, { recursive: true });

const sb = JSON.parse(fs.readFileSync(path.join(root, "src/video/sample-storyboard.json"), "utf8"));
const bundled = await bundle({ entryPoint: path.join(root, "src/video/index.ts") });
const comp = await selectComposition({
  serveUrl: bundled, id: "DemoVideo", inputProps: sb,
  browserExecutable: process.env.CHROME_PATH || "/usr/bin/google-chrome",
});
console.log(`Composition: ${comp.width}x${comp.height} @${comp.fps}fps, ${comp.durationInFrames} images`);
await renderMedia({
  composition: comp, serveUrl: bundled, codec: "h264", audioCodec: "aac",
  outputLocation: path.join(out, "test.mp4"), inputProps: sb,
  browserExecutable: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  chromiumOptions: { args: ["--no-sandbox"] },
  onProgress: ({ progress }) => process.stdout.write(`\rRendu ${(progress * 100).toFixed(0)}%`),
});
console.log("\nOK -> out/test.mp4");
