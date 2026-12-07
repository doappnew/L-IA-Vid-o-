// Règles d'import : formats, tailles, signature réelle du fichier.
export type Kind = "image" | "video" | "logo" | "audio" | "pdf";

const MB = 1024 * 1024;
export const LIMITS: Record<string, { kind: "image" | "video" | "audio" | "pdf"; max: number }> = {
  "image/png": { kind: "image", max: 15 * MB },
  "image/jpeg": { kind: "image", max: 15 * MB },
  "video/mp4": { kind: "video", max: 200 * MB },
  "audio/mpeg": { kind: "audio", max: 50 * MB },
  "audio/wav": { kind: "audio", max: 50 * MB },
  "application/pdf": { kind: "pdf", max: 20 * MB },
};

export function sniffMime(b: Uint8Array): string | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && String.fromCharCode(...b.slice(4, 8)) === "ftyp") return "video/mp4";
  if (b.length >= 4 && String.fromCharCode(...b.slice(0, 4)) === "%PDF") return "application/pdf";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WAVE") return "audio/wav";
  if (b.length >= 3 && String.fromCharCode(...b.slice(0, 3)) === "ID3") return "audio/mpeg";
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return "audio/mpeg";
  return null;
}

export function safeName(name: string): string {
  const cleaned = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_");
  return cleaned.slice(-80) || "fichier";
}

/** Renvoie un message d'erreur en français, ou null si le fichier est accepté. */
export async function validateFile(file: File): Promise<{ error: string | null; mime?: string; kind?: "image" | "video" | "audio" | "pdf" }> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const real = sniffMime(head);
  if (!real || !LIMITS[real]) return { error: `« ${file.name} » : format non pris en charge (PNG, JPG, MP4, MP3, WAV, PDF).` };
  const lim = LIMITS[real];
  if (file.size === 0) return { error: `« ${file.name} » est vide.` };
  if (file.size > lim.max) return { error: `« ${file.name} » est trop lourd (maximum ${Math.round(lim.max / MB)} Mo).` };
  return { error: null, mime: real, kind: lim.kind };
}
