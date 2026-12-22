import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { supabaseServer } from "@/lib/supabase/server";
import { analyzeImage, geminiConfigured } from "@/lib/gemini";
import { sniffMime } from "@/lib/files";
import { extractPalette } from "@/lib/palette";

export const maxDuration = 300;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Non connecté." }, { status: 401 });

  if (!geminiConfigured())
    return NextResponse.json({ error: "Gemini n'est pas configuré : ajoutez GEMINI_API_KEY côté serveur." }, { status: 503 });

  // RLS : ne renvoie que les données de l'utilisateur connecté.
  const { data: project } = await sb.from("projects").select("id,name,description").eq("id", id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });

  const { data: assets } = await sb.from("assets").select("id,filename,storage_path").eq("project_id", id).eq("kind", "image").order("position");
  if (!assets?.length) return NextResponse.json({ error: "Aucune capture à analyser." }, { status: 400 });

  const limit = await takeQuota(sb, "ai", id);
  if (limit) return limit;
  await sb.from("projects").update({ status: "analyzing" }).eq("id", id);
  let analyzed = 0;
  const failures: string[] = [];
  for (const a of assets) {
    try {
      const dl = await sb.storage.from("media").download(a.storage_path);
      if (dl.error || !dl.data) throw new Error(dl.error?.message ?? "téléchargement impossible");
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      const mime = sniffMime(bytes);
      if (mime !== "image/png" && mime !== "image/jpeg") throw new Error("image invalide");
      const analysis = await analyzeImage(bytes, mime, { name: project.name, description: project.description });
      // Palette dominante calculée sur les pixels réels (sert au choix du fond de la vidéo).
      const palette = await extractPalette(bytes).catch(() => null);
      const { error } = await sb.from("assets").update(palette ? { analysis, palette } : { analysis }).eq("id", a.id);
      if (error) throw new Error(error.message);
      analyzed++;
    } catch (e) {
      failures.push(`${a.filename} : ${e instanceof Error ? e.message : "erreur"}`);
    }
  }
  await sb.from("projects").update({ status: "draft" }).eq("id", id);
  if (analyzed === 0) return NextResponse.json({ error: `Analyse échouée. ${failures.join(" | ")}` }, { status: 502 });
  return NextResponse.json({ analyzed, failures });
}
