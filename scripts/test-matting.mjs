// Vérifie que le détourage gratuit démarre sur le serveur de rendu : modèle téléchargé, moteur chargé.
// Une mire sans personne doit être refusée avec un message clair.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createMask } from "./matting.mjs";
const ffmpeg = createRequire(import.meta.url)("ffmpeg-static");
execFileSync(ffmpeg, ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=1", "-pix_fmt", "yuv420p", "/tmp/mire.mp4"]);
try {
  await createMask({ source: "/tmp/mire.mp4", out: "/tmp/masque.mp4", durationSec: 1, cacheDir: "/tmp/modeles" });
  console.error("ÉCHEC : une mire a été prise pour une personne."); process.exit(1);
} catch (e) {
  if (!/Aucune personne visible/.test(e.message)) { console.error("ÉCHEC :", e.message); process.exit(1); }
  console.log("OK : modèle chargé, vidéo sans personne refusée.");
}
