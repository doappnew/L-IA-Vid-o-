import type { SupabaseClient } from "@supabase/supabase-js";
import { ScreenAnalysis } from "./analysis";
import { Palette, extractPalette, type PaletteT } from "./palette";
import { backgroundCandidates, type Candidate } from "./background";
import { sniffMime } from "./files";
import type { Screen } from "./storyboard";

type AssetRow = { id: string; kind: string; filename: string; storage_path: string; analysis: unknown; palette: unknown };

/**
 * Charge les captures et logos d'un projet. Avec `extractMissing`, télécharge les images
 * sans palette et l'extrait de leurs pixels (puis l'enregistre). Ensuite, calcule les fonds candidats.
 * La sécurité par ligne (RLS) limite tout aux données de l'utilisateur connecté.
 */
export async function loadVisuals(
  sb: SupabaseClient, projectId: string,
  brand: { primary?: string | null; secondary?: string | null }, extractMissing: boolean,
) {
  const { data } = await sb.from("assets").select("id,kind,filename,storage_path,analysis,palette")
    .eq("project_id", projectId).in("kind", ["image", "logo"]).order("position");
  const rows = (data ?? []) as AssetRow[];
  const failures: string[] = [];

  const palettes = new Map<string, PaletteT>();
  for (const a of rows) {
    const p = Palette.safeParse(a.palette);
    if (p.success) { palettes.set(a.id, p.data); continue; }
    if (!extractMissing) continue;
    try {
      const dl = await sb.storage.from("media").download(a.storage_path);
      if (dl.error || !dl.data) throw new Error(dl.error?.message ?? "téléchargement impossible");
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      const mime = sniffMime(bytes);
      if (mime !== "image/png" && mime !== "image/jpeg") throw new Error("image invalide");
      const pal = await extractPalette(bytes);
      palettes.set(a.id, pal);
      await sb.from("assets").update({ palette: pal }).eq("id", a.id);
    } catch (e) {
      failures.push(`${a.filename} : ${e instanceof Error ? e.message : "palette impossible"}`);
    }
  }

  const screens: Screen[] = [];
  for (const a of rows) {
    if (a.kind !== "image") continue;
    const an = ScreenAnalysis.safeParse(a.analysis);
    if (an.success) screens.push({ assetId: a.id, storagePath: a.storage_path, filename: a.filename, analysis: an.data, palette: palettes.get(a.id) ?? null });
  }
  const screenPalettes = rows.filter((a) => a.kind === "image").flatMap((a) => palettes.get(a.id) ?? []);
  const logoPalettes = rows.filter((a) => a.kind === "logo").flatMap((a) => palettes.get(a.id) ?? []);
  const candidates: Candidate[] = backgroundCandidates({ screens: screenPalettes, logos: logoPalettes, brand });
  return { screens, candidates, screenPalettes, failures, imagesWithoutPalette: rows.filter((a) => a.kind === "image" && !palettes.has(a.id)).length };
}
