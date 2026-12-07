import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { geminiConfigured } from "@/lib/gemini";
import { ScreenAnalysis } from "@/lib/analysis";
import { StoryboardDoc } from "@/lib/storyboard";
import { MediaManager, type AssetRow } from "@/components/MediaManager";
import { StoryboardEditor, type ScreenOption, type StoryboardRow } from "@/components/StoryboardEditor";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: p } = await sb.from("projects").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  const { data: assets } = await sb.from("assets")
    .select("id,kind,filename,storage_path,size_bytes,position,analysis").eq("project_id", id).order("position");
  const { data: sbRow } = await sb.from("storyboards").select("id,version,validated,content")
    .eq("project_id", id).order("version", { ascending: false }).limit(1).maybeSingle();

  // Captures analysées utilisables par le Scénariste, avec aperçu (lien signé valable 1 h).
  const images = (assets ?? []).filter((a) => a.kind === "image");
  const analyzed = images.flatMap((a) => {
    const r = ScreenAnalysis.safeParse(a.analysis);
    return r.success ? [{ a, analysis: r.data }] : [];
  });
  const signed = analyzed.length
    ? (await sb.storage.from("media").createSignedUrls(analyzed.map((x) => x.a.storage_path), 3600)).data ?? []
    : [];
  const screens: ScreenOption[] = analyzed.map(({ a, analysis }, i) => ({
    assetId: a.id, filename: a.filename, name: analysis.screenName || a.filename,
    thumbUrl: signed[i]?.signedUrl ?? null,
    elements: analysis.uiElements.map((e, index) => ({ index, ...e })),
    features: analysis.features,
  }));

  const parsedSb = sbRow ? StoryboardDoc.safeParse(sbRow.content) : null;
  const storyboard: StoryboardRow | null = sbRow && parsedSb?.success
    ? { id: sbRow.id, version: sbRow.version, validated: sbRow.validated, content: parsedSb.data } : null;

  return (
    <main className="wrap">
      <Link className="mut" href="/dashboard">← Mes projets</Link>
      <h1>{p.name}</h1>
      <div className="card">
        <p className="mut">{p.duration_sec} s · {p.language.toUpperCase()} · {p.style}</p>
        {p.description && <p>{p.description}</p>}
        {p.objective && <p><strong>Objectif :</strong> {p.objective}</p>}
        {p.prompt && <p><strong>Demande :</strong> {p.prompt}</p>}
      </div>
      <MediaManager projectId={id} assets={(assets ?? []) as AssetRow[]} geminiConfigured={geminiConfigured()} />
      {sbRow && !storyboard && <p className="err">Le dernier storyboard enregistré est illisible : régénérez-le.</p>}
      <StoryboardEditor key={storyboard ? `${storyboard.id}-${storyboard.version}` : "none"}
        projectId={id} target={p.duration_sec} storyboard={storyboard} screens={screens}
        geminiConfigured={geminiConfigured()} imageCount={images.length} />
    </main>
  );
}
