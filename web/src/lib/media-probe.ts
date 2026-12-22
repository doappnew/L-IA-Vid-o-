// Mesure côté serveur de la durée et de la taille réelles d'un média (ffmpeg-static, lien signé).
// Rien n'est jamais pris sur parole depuis le navigateur.
import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { withLocalUrl } from "./local-relay";

export type MediaMeta = { durationSec?: number; width?: number; height?: number; hasAudio?: boolean; rotation?: number };

/** Analyse la sortie de « ffmpeg -i » (exportée pour les tests). */
export function parseProbe(text: string): MediaMeta {
  const meta: MediaMeta = {};
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  if (d) meta.durationSec = Math.round((Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3])) * 1000) / 1000;
  const v = /Stream #[^\n]*Video:[^\n]*?, (\d{2,5})x(\d{2,5})/.exec(text);
  if (v) { meta.width = Number(v[1]); meta.height = Number(v[2]); }
  const rot = /rotation of (-?\d+(?:\.\d+)?) degrees|rotate\s*:\s*(-?\d+)/.exec(text);
  if (rot) meta.rotation = Math.round(Number(rot[1] ?? rot[2]));
  if (meta.rotation && Math.abs(meta.rotation) % 180 === 90 && meta.width && meta.height) [meta.width, meta.height] = [meta.height, meta.width];
  meta.hasAudio = /Stream #[^\n]*Audio:/.test(text);
  return meta;
}

export const probeUrl = (url: string, timeoutMs = 45_000): Promise<MediaMeta> => withLocalUrl(url, (local) => probeLocal(local, timeoutMs));
function probeLocal(url: string, timeoutMs: number): Promise<MediaMeta> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("ffmpeg indisponible sur le serveur"));
    const p = spawn(ffmpegPath, ["-hide_banner", "-i", url]);
    let err = "";
    const t = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stderr.on("data", (c) => { if (err.length < 200_000) err += c; });
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    // Arrêt brutal ou délai dépassé : c'est notre outil qui a échoué, pas le fichier de l'utilisateur.
    p.on("close", (_code, signal) => { clearTimeout(t); signal ? reject(new Error("l'outil de mesure s'est arrêté")) : resolve(parseProbe(err)); });
  });
}

/** Extrait la piste son d'une vidéo en WAV mono 16 kHz (pour la transcription). */
export const extractWav = (url: string, maxSec = 65, timeoutMs = 90_000): Promise<Uint8Array> => withLocalUrl(url, (local) => wavFrom(local, maxSec, timeoutMs));
function wavFrom(url: string, maxSec: number, timeoutMs: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("ffmpeg indisponible sur le serveur"));
    const p = spawn(ffmpegPath, ["-v", "error", "-i", url, "-t", String(maxSec), "-vn", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"]);
    const out: Buffer[] = []; let err = "";
    const t = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", (c) => out.push(c)); p.stderr.on("data", (c) => (err += c));
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (code) => { clearTimeout(t); code === 0 ? resolve(new Uint8Array(Buffer.concat(out))) : reject(new Error(`extraction du son impossible : ${err.slice(0, 120)}`)); });
  });
}

/** Limites vérifiées côté serveur, par studio. */
export const MEDIA_LIMITS = { videoMaxSec: 180, creatorVideoMaxSec: 60, audioMaxSec: 600 } as const;
export function limitError(kind: string, meta: MediaMeta, studio: string): string | null {
  if (kind === "video" || kind === "audio") {
    if (!meta.durationSec) return "durée illisible : fichier abîmé ou format non pris en charge.";
    if (kind === "video" && studio === "creator" && meta.durationSec > MEDIA_LIMITS.creatorVideoMaxSec + 0.5)
      return `vidéo de ${Math.round(meta.durationSec)} s : ${MEDIA_LIMITS.creatorVideoMaxSec} s au maximum pour la vidéo créateur.`;
    if (kind === "video" && meta.durationSec > MEDIA_LIMITS.videoMaxSec + 0.5) return `vidéo de ${Math.round(meta.durationSec)} s : ${MEDIA_LIMITS.videoMaxSec} s au maximum.`;
    if (kind === "audio" && meta.durationSec > MEDIA_LIMITS.audioMaxSec) return `musique de ${Math.round(meta.durationSec)} s : ${MEDIA_LIMITS.audioMaxSec / 60} min au maximum.`;
  }
  if (kind === "video" && studio === "creator" && !meta.hasAudio) return "cette vidéo n'a pas de son : la voix d'origine est nécessaire.";
  return null;
}
