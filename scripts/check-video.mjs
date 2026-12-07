// Contrôle qualité minimal avec ffprobe
import { execFileSync } from "node:child_process";
const file = process.argv[2] || "out/test.mp4";
const expected = Number(process.argv[3] || 12);
const j = JSON.parse(execFileSync("ffprobe", ["-v","error","-show_streams","-show_format","-of","json", file]).toString());
const v = j.streams.find(s => s.codec_type === "video");
const dur = Number(j.format.duration);
const checks = [
  ["Codec H.264", v.codec_name === "h264"],
  ["Résolution 1920x1080", v.width === 1920 && v.height === 1080],
  ["30 FPS", v.r_frame_rate === "30/1"],
  [`Durée ~${expected}s (obtenu ${dur.toFixed(2)}s)`, Math.abs(dur - expected) < 0.2],
];
for (const [n, ok] of checks) console.log(ok ? "OK  " : "ÉCHEC", n);
process.exit(checks.every(c => c[1]) ? 0 : 1);
