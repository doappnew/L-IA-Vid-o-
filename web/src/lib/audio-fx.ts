import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { pcmToWav, wavInfo } from "./tts";
import { MAX_TEMPO, MIN_WPS, TARGET_WPS, countWords } from "./pace";

/** Lance ffmpeg (binaire ffmpeg-static) : WAV en entrée, PCM 16 bits mono en sortie. */
function ffmpeg(input: Uint8Array, filter: string, rate: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("ffmpeg indisponible"));
    const p = spawn(ffmpegPath, ["-v", "error", "-f", "wav", "-i", "pipe:0", "-af", filter, "-ac", "1", "-ar", String(rate), "-f", "s16le", "pipe:1"]);
    const out: Buffer[] = [], err: Buffer[] = [];
    p.stdout.on("data", (d) => out.push(d)); p.stderr.on("data", (d) => err.push(d));
    p.on("error", reject);
    p.on("close", (code) => code === 0 ? resolve(new Uint8Array(Buffer.concat(out))) : reject(new Error(`ffmpeg : ${Buffer.concat(err).toString().slice(0, 120)}`)));
    p.stdin.on("error", () => {});
    p.stdin.end(Buffer.from(input));
  });
}

const TRIM = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08";

/**
 * Supprime les silences de début et de fin, puis, si le débit mesuré reste sous 2,0 mots/s,
 * accélère (atempo, sans changer la hauteur de la voix) vers 2,3 mots/s, facteur 1,3 maximum.
 * Renvoie le WAV final et sa durée réelle mesurée.
 */
export async function tightenVoice(wav: Uint8Array, text: string) {
  const { sampleRate } = wavInfo(wav);
  const words = countWords(text);
  const trimmed = pcmToWav(await ffmpeg(wav, `${TRIM},areverse,${TRIM},areverse`, sampleRate), sampleRate);
  const d1 = wavInfo(trimmed).durationSec;
  const wps1 = words / d1;
  let final = trimmed, tempo = 1;
  if (wps1 < MIN_WPS) {
    tempo = Math.min(MAX_TEMPO, Math.round((TARGET_WPS / wps1) * 100) / 100);
    final = pcmToWav(await ffmpeg(trimmed, `atempo=${tempo}`, sampleRate), sampleRate);
  }
  const durationSec = wavInfo(final).durationSec;
  return { wav: final, durationSec, tempo, wordsPerSec: Math.round((words / durationSec) * 100) / 100 };
}
