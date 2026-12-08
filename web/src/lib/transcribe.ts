import { geminiPost, geminiModel } from "./gemini";

/** Mots normalisés (minuscules, sans accents ni ponctuation). */
export function words(t: string): string[] {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(Boolean);
}

/** Mots entendus qui ne sont pas dans le texte de la scène (consigne lue, ajouts). Tolérance pour les petites erreurs de transcription. */
export function compareTranscript(expected: string, heard: string) {
  const left = new Map<string, number>();
  for (const w of words(expected)) left.set(w, (left.get(w) ?? 0) + 1);
  const extra: string[] = [];
  for (const w of words(heard)) { const n = left.get(w) ?? 0; if (n > 0) left.set(w, n - 1); else extra.push(w); }
  const tolerance = Math.max(2, Math.ceil(words(expected).length * 0.15));
  return { extra, heardWords: words(heard).length, ok: extra.length <= tolerance };
}

/** Transcription de l'audio par Gemini (deux clés et pauses de quota gérées par geminiPost). */
export async function transcribe(wav: Uint8Array): Promise<string> {
  const json = await geminiPost(`models/${geminiModel()}:generateContent`, {
    contents: [{ role: "user", parts: [
      { inline_data: { mime_type: "audio/wav", data: Buffer.from(wav).toString("base64") } },
      { text: "Transcribe this speech verbatim. Output only the spoken words, nothing else." },
    ] }],
    generationConfig: { temperature: 0 },
  });
  const t = (json?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? "").join(" ").trim();
  if (!t) throw new Error("transcription vide");
  return t;
}

export async function verifyVoice(wav: Uint8Array, text: string) {
  const heard = await transcribe(wav);
  return { heard, ...compareTranscript(text, heard) };
}

/* ---------- Sous-titres automatiques horodatés (studio « Vidéo créateur ») ---------- */
import { z } from "zod";
import { geminiJSON } from "./gemini";
import { buildCues, splitText } from "./subtitles";

const Segments = z.object({ segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })).max(600) });
export type TimedCue = { start: number; end: number; text: string };

/** Nettoie les segments : ordre, bornes dans la durée réelle, textes coupés en lignes courtes. */
export function cleanSegments(raw: unknown, durationSec: number): TimedCue[] {
  const p = Segments.safeParse(raw);
  if (!p.success) return [];
  const out: TimedCue[] = [];
  let last = 0;
  for (const s of [...p.data.segments].sort((a, b) => a.start - b.start)) {
    const text = s.text.replace(/\s+/g, " ").trim();
    const start = Math.max(last, Math.min(durationSec, s.start)), end = Math.min(durationSec, Math.max(s.end, start + 0.3));
    if (!text || end <= start) continue;
    const parts = splitText(text);
    const per = (end - start) / parts.length;
    parts.forEach((t, i) => out.push({ start: Math.round((start + i * per) * 100) / 100, end: Math.round((start + (i + 1) * per) * 100) / 100, text: t }));
    last = end;
  }
  return out;
}

/** Transcription horodatée de la voix (uniquement les mots prononcés). Repli : texte réparti sur la durée. */
export async function transcribeTimed(wav: Uint8Array, durationSec: number): Promise<TimedCue[]> {
  const out = await geminiJSON({
    system: "Tu transcris mot pour mot la parole d'un enregistrement. N'ajoute, ne corrige et ne résume rien. Horodatages en secondes depuis le début.",
    schema: { type: "object", properties: { segments: { type: "array", items: { type: "object",
      properties: { start: { type: "number" }, end: { type: "number" }, text: { type: "string" } }, required: ["start", "end", "text"] } } }, required: ["segments"] },
    parts: [{ inline_data: { mime_type: "audio/wav", data: Buffer.from(wav).toString("base64") } },
      { text: `Durée de l'audio : ${durationSec.toFixed(2)} s. Donne des segments courts (une phrase ou moins).` }],
    temperature: 0,
  });
  const cues = cleanSegments(out, durationSec);
  if (cues.length) return cues;
  const plain = await transcribe(wav);
  return buildCues(plain, durationSec);
}
