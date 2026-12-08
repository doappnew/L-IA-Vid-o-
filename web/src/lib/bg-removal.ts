// Suppression de l'arrière-plan d'une vidéo (studio « Vidéo créateur »), côté serveur uniquement.
// Fournisseurs interchangeables : Replicate (Robust Video Matting) d'abord, Bria préparé en secours.
// Les clés sont lues dans les variables d'environnement du serveur, jamais envoyées au navigateur ni journalisées.

export type JobState = "queued" | "running" | "done" | "failed";
export type ProviderId = "replicate" | "bria";
export type ProviderStatus = { state: JobState; outputUrl?: string; error?: string };

export interface BgProvider {
  id: ProviderId;
  label: string;
  envVar: string;
  configured(): boolean;
  /** Coût estimé en dollars US pour une vidéo de `sec` secondes (estimation, pas une facture). */
  estimateUsd(sec: number): number;
  /** Extension du fichier résultat : masque noir et blanc (mp4) ou vidéo transparente (webm). */
  resultExt: "mp4" | "webm";
  start(videoUrl: string, fetcher?: typeof fetch): Promise<{ externalId: string }>;
  status(externalId: string, fetcher?: typeof fetch): Promise<ProviderStatus>;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const errText = async (r: Response) => { const t = await r.text().catch(() => ""); try { return JSON.parse(t)?.detail ?? JSON.parse(t)?.error ?? t.slice(0, 120); } catch { return t.slice(0, 120); } };

/* ---------- Replicate : Robust Video Matting, sortie « alpha-mask » ---------- */
const RVM_MODEL = "arielreplicate/robust_video_matting";
export const REPLICATE_PRICE_PER_SEC = 0.000975; // GPU facturé à la seconde (tarif public, estimation)
export const replicate: BgProvider = {
  id: "replicate", label: "Replicate (Robust Video Matting)", envVar: "REPLICATE_API_TOKEN", resultExt: "mp4",
  configured: () => Boolean(process.env.REPLICATE_API_TOKEN),
  // Démarrage (~20 s) + environ 2,5 s de calcul par seconde de vidéo.
  estimateUsd: (sec) => round((20 + 2.5 * sec) * REPLICATE_PRICE_PER_SEC),
  async start(videoUrl, f = fetch) {
    const H = { Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}`, "Content-Type": "application/json" };
    const m = await f(`https://api.replicate.com/v1/models/${RVM_MODEL}`, { headers: H, signal: AbortSignal.timeout(20_000) });
    if (!m.ok) throw new Error(`Replicate : modèle inaccessible (${m.status}${m.status === 401 ? ", clé invalide" : ""}).`);
    const version = (await m.json())?.latest_version?.id;
    if (!version) throw new Error("Replicate : version du modèle introuvable.");
    const r = await f("https://api.replicate.com/v1/predictions", {
      method: "POST", headers: H, signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({ version, input: { input_video: videoUrl, output_type: "alpha-mask" } }),
    });
    if (!r.ok) throw new Error(`Replicate a refusé la demande (${r.status}) : ${await errText(r)}`);
    const j = await r.json();
    if (!j?.id) throw new Error("Replicate : identifiant de tâche absent.");
    return { externalId: String(j.id) };
  },
  async status(id, f = fetch) {
    const r = await f(`https://api.replicate.com/v1/predictions/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}` }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Replicate : état indisponible (${r.status}).`);
    const j = await r.json();
    const out = Array.isArray(j.output) ? j.output[j.output.length - 1] : j.output;
    if (j.status === "succeeded") return out ? { state: "done", outputUrl: String(out) } : { state: "failed", error: "aucun fichier produit" };
    if (j.status === "failed" || j.status === "canceled") return { state: "failed", error: String(j.error ?? j.status).slice(0, 200) };
    return { state: j.status === "starting" ? "queued" : "running" };
  },
};

/* ---------- Bria : préparé en secours (vidéo transparente) ---------- */
export const BRIA_PRICE_PER_SEC = 0.04; // estimation
export const bria: BgProvider = {
  id: "bria", label: "Bria (secours)", envVar: "BRIA_API_KEY", resultExt: "webm",
  configured: () => Boolean(process.env.BRIA_API_KEY),
  estimateUsd: (sec) => round(sec * BRIA_PRICE_PER_SEC),
  async start(videoUrl, f = fetch) {
    const r = await f("https://engine.prod.bria-api.com/v2/video/edit/remove_background", {
      method: "POST", signal: AbortSignal.timeout(30_000),
      headers: { api_token: process.env.BRIA_API_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify({ video: videoUrl, background_color: "Transparent", output_container_and_codec: "webm_vp9" }),
    });
    if (!r.ok) throw new Error(`Bria a refusé la demande (${r.status}) : ${await errText(r)}`);
    const j = await r.json();
    const id = j?.status_url ?? j?.request_id;
    if (!id) throw new Error("Bria : identifiant de tâche absent.");
    return { externalId: String(id) };
  },
  async status(id, f = fetch) {
    const url = id.startsWith("https://") ? id : `https://engine.prod.bria-api.com/v2/status/${encodeURIComponent(id)}`;
    if (!/^https:\/\/[a-z0-9.-]*bria-api\.com\//.test(url)) throw new Error("Bria : adresse d'état invalide.");
    const r = await f(url, { headers: { api_token: process.env.BRIA_API_KEY! }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Bria : état indisponible (${r.status}).`);
    const j = await r.json();
    const s = String(j?.status ?? "").toUpperCase();
    if (s === "COMPLETED") return j?.result?.video_url ? { state: "done", outputUrl: j.result.video_url } : { state: "failed", error: "aucun fichier produit" };
    if (s === "ERROR" || s === "FAILED") return { state: "failed", error: String(j?.error?.message ?? "échec").slice(0, 200) };
    return { state: "running" };
  },
};

export const PROVIDERS: Record<ProviderId, BgProvider> = { replicate, bria };

/** Fournisseur à utiliser : celui demandé s'il est configuré, sinon le premier configuré (Replicate d'abord). */
export function pickProvider(wanted?: ProviderId | null): BgProvider | null {
  if (wanted && PROVIDERS[wanted]?.configured()) return PROVIDERS[wanted];
  return [replicate, bria].find((p) => p.configured()) ?? null;
}

/** État de configuration affiché à l'écran (présence des clés seulement, jamais leur valeur). */
export function bgConfig() {
  return [replicate, bria].map((p) => ({ id: p.id, label: p.label, envVar: p.envVar, configured: p.configured() }));
}

/** Adresse de résultat acceptée (uniquement les domaines de livraison des fournisseurs). */
export function trustedOutput(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (/(^|\.)replicate\.(delivery|com)$/.test(u.hostname) || /(^|\.)bria-api\.com$/.test(u.hostname) || /(^|\.)bria\.ai$/.test(u.hostname) || u.hostname.endsWith(".amazonaws.com"));
  } catch { return false; }
}
