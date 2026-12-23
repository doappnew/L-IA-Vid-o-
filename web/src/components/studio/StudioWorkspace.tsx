import Link from "next/link";
import { currentUser } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/admin";
import { openTo, studioOf } from "@/lib/studios";
import { getAccount } from "@/lib/account";
import { DOCS, emptyDoc, isStudioDoc } from "@/lib/studio-docs";
import { ScreenAnalysis } from "@/lib/analysis";
import { geminiConfigured } from "@/lib/gemini";
import { ttsConfigured } from "@/lib/tts";
import { githubConfigured } from "@/lib/github";
import { RenderPanel } from "@/components/RenderPanel";
import { DeleteProject } from "@/components/DeleteProject";
import { StudioMedia } from "./StudioMedia";
import { AppAdEditor } from "./AppAdEditor";
import { BirthdayEditor } from "./BirthdayEditor";
import { MusicClipEditor } from "./MusicClipEditor";
import { ProductAdEditor } from "./ProductAdEditor";
import { CreatorEditor } from "./CreatorEditor";
import type { StudioAsset } from "./kit";
import type { Kind } from "@/lib/files";

const MEDIA: Record<string, { accept: Kind[]; hint: string }> = {
  app_ad: { accept: ["image", "audio"], hint: "Captures d'écran de l'application (PNG ou JPG), puis « Analyser les captures ». Musique facultative (MP3, WAV)." },
  birthday: { accept: ["image", "video", "audio"], hint: "Photos (PNG, JPG), vidéos (MP4, 200 Mo et 3 min max.) et musique (MP3, WAV) si vous en avez les droits." },
  music_clip: { accept: ["image", "video", "audio"], hint: "Votre musique (MP3 ou WAV) et vos photos ou vidéos (MP4)." },
  product_ad: { accept: ["image", "video"], hint: "Photos (PNG, JPG) et vidéos (MP4) de votre produit." },
  creator: { accept: ["video", "image"], hint: "Votre vidéo face caméra (MP4, 60 s max., avec le son). Image de décor facultative (PNG, JPG)." },
};

/** Espace de travail d'un projet de studio : import, éditeur, aperçu, rendu, suivi, téléchargement. */
export async function StudioWorkspace({ project }: { project: { id: string; name: string; studio: string; format: string } }) {
  const sb = await supabaseServer();
  const studio = studioOf(project.studio);
  const [user, acc, { data: rows }, { data: row }] = await Promise.all([currentUser(), getAccount(),
    sb.from("assets").select("id,kind,filename,storage_path,meta,analysis,position").eq("project_id", project.id).order("position"),
    sb.from("storyboards").select("id,validated,content").eq("project_id", project.id).order("version", { ascending: false }).limit(1).maybeSingle()]);
  const opened = acc?.openStudios ?? [];
  if (!openTo(studio, isAdminUser(user), opened) || !isStudioDoc(project.studio)) {
    return (
      <main className="wrap">
        <Link className="mut" href="/dashboard">← Accueil</Link>
        <h1>{project.name}</h1>
        <div className="card notice"><p>Le studio « {studio.label} » n'est pas encore ouvert. Il sera bientôt disponible pour tous.</p></div>
      </main>
    );
  }
  const list = rows ?? [];
  const signed = list.length ? (await sb.storage.from("media").createSignedUrls(list.map((a) => a.storage_path), 3600)).data ?? [] : [];
  const assets: StudioAsset[] = list.map((a, i) => {
    const an = ScreenAnalysis.safeParse(a.analysis);
    return { id: a.id, kind: a.kind, filename: a.filename, url: signed[i]?.signedUrl ?? null, meta: a.meta ?? null,
      ...(an.success ? { features: an.data.features, elements: an.data.uiElements.map((e) => e.label) } : {}) };
  });
  const schema = DOCS[project.studio];
  const raw = row?.content && (row.content as { studio?: string }).studio === project.studio ? row.content : emptyDoc(project.studio, project.format, project.name);
  const parsed = schema.safeParse(raw);
  // Document incomplet (ex. musique pas encore choisie) : on garde les valeurs saisies, les manques seront signalés à l'enregistrement.
  const initial: any = parsed.success ? parsed.data : { ...(schema.safeParse(emptyDoc(project.studio, project.format, project.name)).data ?? {}), ...(raw as object) };
  const validated = Boolean(row?.validated && parsed.success);

  // Liens d'écoute des voix off déjà générées.
  const voiced: { id: string; path: string }[] = (initial.scenes ?? []).filter((s: any) => s.audio?.storagePath).map((s: any) => ({ id: s.id, path: s.audio.storagePath }));
  const vs = voiced.length ? (await sb.storage.from("media").createSignedUrls(voiced.map((v) => v.path), 3600)).data ?? [] : [];
  const audioUrls = Object.fromEntries(voiced.map((v, i) => [v.id, vs[i]?.signedUrl ?? null]));

  const common = { projectId: project.id, initial, validated, assets, formats: studio.formats };
  const pending = list.filter((a) => a.kind === "image" && !ScreenAnalysis.safeParse(a.analysis).success).length;
  return (
    <main className="wrap">
      <Link className="mut" href="/dashboard">← Accueil</Link>
      <div className="studio-head"><h1 style={{ margin: "6px 0" }}>{project.name}</h1><span className="badge">{studio.label}</span>{!opened.includes(studio.id) && <span className="badge">Administrateurs</span>}</div>
      <StudioMedia projectId={project.id} assets={assets} accept={MEDIA[project.studio].accept} hint={MEDIA[project.studio].hint}
        analyze={project.studio === "app_ad" ? { configured: geminiConfigured(), pending } : undefined} />
      {project.studio === "app_ad" && <AppAdEditor {...common} ai={geminiConfigured()} tts={ttsConfigured()} audioUrls={audioUrls} />}
      {project.studio === "birthday" && <BirthdayEditor {...common} />}
      {project.studio === "music_clip" && <MusicClipEditor {...common} />}
      {project.studio === "product_ad" && <ProductAdEditor {...common} ai={geminiConfigured()} tts={ttsConfigured()} audioUrls={audioUrls} />}
      {project.studio === "creator" && <CreatorEditor {...common} ai={geminiConfigured()} />}
      <RenderPanel projectId={project.id} configured={githubConfigured()} validated={validated} preview
        title="Aperçu et vidéo finale" notReady="Validez le montage (bouton « Valider ») avant l'aperçu ou la vidéo." />
      <DeleteProject projectId={project.id} name={project.name} />
    </main>
  );
}
