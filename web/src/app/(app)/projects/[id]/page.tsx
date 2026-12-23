import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { geminiConfigured } from "@/lib/gemini";
import { ScreenAnalysis } from "@/lib/analysis";
import { StoryboardDoc } from "@/lib/storyboard";
import { MediaManager, type AssetRow } from "@/components/MediaManager";
import { StoryboardEditor, type ScreenOption, type StoryboardRow } from "@/components/StoryboardEditor";
import { BrandColors } from "@/components/BrandColors";
import { ProjectDuration } from "@/components/ProjectDuration";
import { RenderPanel } from "@/components/RenderPanel";
import { githubConfigured } from "@/lib/github";
import { backgroundCandidates } from "@/lib/background";
import { Palette } from "@/lib/palette";
import { DEFAULT_BRAND } from "@/lib/color";
import { ttsConfigured, ttsModel } from "@/lib/tts";
import { DeleteProject } from "@/components/DeleteProject";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: p } = await sb.from("projects").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  // Projets des nouveaux studios : espace de travail propre au studio (le studio Démo ci-dessous est inchangé).
  if ((p.studio ?? "demo") !== "demo") return <StudioWorkspace project={{ id: p.id, name: p.name, studio: p.studio, format: p.format ?? "16:9" }} />;
  const [{ data: assets }, { data: sbRow }] = await Promise.all([
    sb.from("assets").select("id,kind,filename,storage_path,size_bytes,position,analysis,palette").eq("project_id", id).order("position"),
    sb.from("storyboards").select("id,version,validated,content").eq("project_id", id).order("version", { ascending: false }).limit(1).maybeSingle()]);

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

  // Fonds candidats calculés à partir des palettes déjà extraites (aucun téléchargement ici).
  const palettesOf = (kind: string) => (assets ?? []).filter((a) => a.kind === kind)
    .flatMap((a) => { const r = Palette.safeParse(a.palette); return r.success ? [r.data] : []; });
  const candidates = backgroundCandidates({
    screens: palettesOf("image"), logos: palettesOf("logo"),
    brand: { primary: p.brand_primary, secondary: p.brand_secondary },
  });

  const parsedSb = sbRow ? StoryboardDoc.safeParse(sbRow.content) : null;
  const storyboard: StoryboardRow | null = sbRow && parsedSb?.success
    ? { id: sbRow.id, version: sbRow.version, validated: sbRow.validated, content: parsedSb.data } : null;

  // Liens d'écoute signés (1 h) pour la voix off déjà générée.
  const voiced = storyboard?.content.scenes.filter((s) => s.audio) ?? [];
  const audioSigned = voiced.length
    ? (await sb.storage.from("media").createSignedUrls(voiced.map((s) => s.audio!.storagePath), 3600)).data ?? [] : [];
  const audioUrls = Object.fromEntries(voiced.map((s, i) => [s.id, audioSigned[i]?.signedUrl ?? null]));

  return (
    <main className="wrap">
      <Link className="mut" href="/dashboard">← Mes projets</Link>
      <h1>{p.name}</h1>
      <div className="card">
        <p className="mut">{p.duration_sec} s · {p.language.toUpperCase()} · {p.style}</p>
        {p.description && <p>{p.description}</p>}
        {p.objective && <p><strong>Objectif :</strong> {p.objective}</p>}
        {p.prompt && <p><strong>Demande :</strong> {p.prompt}</p>}
        <ProjectDuration projectId={id} value={p.duration_sec} />
      </div>
      <BrandColors projectId={id} primary={p.brand_primary} secondary={p.brand_secondary} />
      <MediaManager projectId={id} assets={(assets ?? []) as AssetRow[]} geminiConfigured={geminiConfigured()} />
      {sbRow && !storyboard && <p className="err">Le dernier storyboard enregistré est illisible : régénérez-le.</p>}
      <StoryboardEditor key={storyboard ? `${storyboard.id}-${storyboard.version}` : "none"}
        projectId={id} target={p.duration_sec} storyboard={storyboard} screens={screens}
        geminiConfigured={geminiConfigured()} imageCount={images.length}
        candidates={candidates} brandPrimary={p.brand_primary ?? DEFAULT_BRAND.primary}
        audioUrls={audioUrls} tts={{ configured: ttsConfigured(), model: ttsModel() }} />
      <RenderPanel projectId={id} configured={githubConfigured()} validated={Boolean(storyboard?.validated)} />
      <DeleteProject projectId={id} name={p.name} />
    </main>
  );
}
