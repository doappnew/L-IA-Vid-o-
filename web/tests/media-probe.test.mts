// Mesure d'une vraie vidéo à travers une adresse avec nom de domaine (le ffmpeg embarqué plante sur les noms).
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ffmpegPath from "ffmpeg-static";
import { extractWav, probeUrl } from "../src/lib/media-probe";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };
const f = "/tmp/mesure.mp4"; // informations placées à la fin du fichier, comme sur un téléphone
execFileSync(ffmpegPath!, ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=3", "-f", "lavfi", "-i", "sine=duration=3", "-pix_fmt", "yuv420p", "-c:a", "aac", f]);
const buf = readFileSync(f);
const srv = createServer((q, r) => {
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ""); const a = m ? Number(m[1]) : 0, b = m?.[2] ? Number(m[2]) : buf.length - 1;
  r.writeHead(m ? 206 : 200, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": b - a + 1, ...(m ? { "content-range": `bytes ${a}-${b}/${buf.length}` } : {}) });
  r.end(buf.subarray(a, b + 1));
});
await new Promise<void>((s) => srv.listen(0, s));
const url = `http://localhost:${(srv.address() as { port: number }).port}/v.mp4?jeton=1`;
const meta = await probeUrl(url);
ok("durée, taille et son mesurés à travers un nom de domaine", Math.abs((meta.durationSec ?? 0) - 3) < 0.1 && meta.width === 360 && meta.height === 640 && meta.hasAudio === true);
const wav = await extractWav(url); ok("son extrait pour les sous-titres", wav.length > 80_000 && Buffer.from(wav.slice(0, 4)).toString() === "RIFF");
srv.closeAllConnections(); srv.close();
