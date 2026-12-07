import { NotConfiguredError } from "./gemini";

// Synthèse vocale derrière une interface : pour changer de fournisseur,
// il suffit d'écrire une autre fonction `synthesize` du même type.
export type SynthOptions = { tone?: string; language?: string };
export type SynthResult = { wav: Uint8Array; durationSec: number; sampleRate: number };
export type Synthesize = (text: string, voice: string, speed: number, opts?: SynthOptions) => Promise<SynthResult>;

export const DEFAULT_TTS_MODEL = "gemini-3.8-flash-tts";
export const ttsModel = () => process.env.GEMINI_TTS_MODEL || DEFAULT_TTS_MODEL;
export const ttsConfigured = () => Boolean(process.env.GEMINI_API_KEY && ttsModel());

/** Entête WAV autour de PCM 16 bits. */
export function pcmToWav(pcm: Uint8Array, sampleRate: number, channels = 1, bits = 16): Uint8Array {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * channels * bits / 8, 28);
  h.writeUInt16LE(channels * bits / 8, 32); h.writeUInt16LE(bits, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return new Uint8Array(Buffer.concat([h, Buffer.from(pcm)]));
}

/** Lit l'entête d'un WAV et mesure sa durée réelle (octets de données / débit). */
export function wavInfo(wav: Uint8Array): { sampleRate: number; channels: number; bits: number; durationSec: number } {
  const b = Buffer.from(wav);
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") throw new Error("Audio WAV invalide.");
  let off = 12, sampleRate = 0, channels = 0, bits = 0;
  while (off + 8 <= b.length) {
    const id = b.toString("ascii", off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === "fmt ") { channels = b.readUInt16LE(off + 10); sampleRate = b.readUInt32LE(off + 12); bits = b.readUInt16LE(off + 22); }
    if (id === "data") {
      if (!sampleRate) break;
      const bytes = Math.min(size, b.length - off - 8);
      return { sampleRate, channels, bits, durationSec: bytes / (sampleRate * channels * (bits / 8)) };
    }
    off += 8 + size + (size % 2);
  }
  throw new Error("Audio WAV sans données.");
}

const PACE: Record<string, string> = { "0.85": "at a slightly slow, unhurried pace", "1": "at a natural pace", "1.15": "at a slightly brisk pace" };

/** Fournisseur Gemini (API generateContent, sortie audio). */
export const synthesize: Synthesize = async (text, voice, speed, opts = {}) => {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new NotConfiguredError();
  const base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
  const pace = PACE[String(speed)] ?? PACE["1"];
  // Consigne de style + texte exact à lire : le modèle ne doit rien ajouter.
  const prompt = `Read the following text aloud exactly as written, word for word, in a ${opts.tone || "warm"} tone, ${pace}. Do not add anything.\n\n${text}`;
  const res = await fetch(`${base}/v1beta/models/${ttsModel()}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Gemini TTS a répondu ${res.status}. ${t.slice(0, 200)}`);
  }
  const json = await res.json();
  const part = json?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data || p?.inline_data?.data);
  const inline = part?.inlineData ?? part?.inline_data;
  if (!inline?.data) throw new Error("Gemini TTS n'a renvoyé aucun audio.");
  const bytes = new Uint8Array(Buffer.from(inline.data, "base64"));
  const mime: string = inline.mimeType ?? inline.mime_type ?? "";
  // PCM brut (ex. « audio/L16;codec=pcm;rate=24000 ») ou WAV déjà encapsulé.
  const wav = mime.includes("wav") || Buffer.from(bytes.slice(0, 4)).toString("ascii") === "RIFF"
    ? bytes : pcmToWav(bytes, Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000));
  const info = wavInfo(wav);
  if (info.durationSec <= 0) throw new Error("Audio vide.");
  return { wav, durationSec: info.durationSec, sampleRate: info.sampleRate };
};
