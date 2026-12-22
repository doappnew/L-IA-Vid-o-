"use client";
// Import des médias d'un projet de studio : envoi dans le stockage privé, puis mesure côté serveur
// (durée, taille, son) avec application des limites. Un fichier refusé est supprimé.
import { uploadError } from "@/lib/upload-error";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { validateFile, safeName, type Kind } from "@/lib/files";
import { takeFiles } from "@/lib/upload";
import { uploadWithProgress } from "@/lib/upload-progress";
import { TaskProgress, type Task } from "@/components/TaskProgress";
import { Thumb, fmtSec, type StudioAsset } from "./kit";

export function StudioMedia({ projectId, assets, accept, hint, title = "Médias", analyze }: {
  projectId: string; assets: StudioAsset[]; accept: Kind[]; hint: string; title?: string;
  /** Publicité application : analyse des captures (Gemini) pour repérer les fonctionnalités réelles. */
  analyze?: { configured: boolean; pending: number };
}) {
  const router = useRouter();
  const sb = supabaseBrowser();
  const [busy, setBusy] = useState<Task | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const shown = assets.filter((a) => accept.includes(a.kind) && !a.meta?.voice);
  const acceptAttr = [accept.includes("image") && "image/png,image/jpeg", accept.includes("video") && "video/mp4", accept.includes("audio") && "audio/mpeg,audio/wav"].filter(Boolean).join(",");

  async function onFiles(files: File[]) {
    if (!files.length) return;
    setMsg(null);
    const { data: u } = await sb.auth.getUser();
    if (!u.user) { setMsg({ type: "err", text: "Session expirée, reconnectez-vous." }); return; }
    const errors: string[] = []; let n = 0;
    let pos = assets.length;
    for (const [i, file] of files.entries()) {
      const step = files.length > 1 ? ` (${i + 1} sur ${files.length})` : "";
      setBusy({ title: `Envoi en cours${step}`, name: file.name, sent: 0, total: file.size });
      const v = await validateFile(file);
      if (v.error || !v.mime || !v.kind) { errors.push(v.error ?? `« ${file.name} » : fichier invalide.`); continue; }
      if (!accept.includes(v.kind)) { errors.push(`« ${file.name} » : type de fichier non utilisé par ce studio.`); continue; }
      const path = `${u.user.id}/${projectId}/${crypto.randomUUID()}-${safeName(file.name)}`;
      const failed = await uploadWithProgress(sb, path, file, v.mime, (sent, total) => setBusy({ title: `Envoi en cours${step}`, name: file.name, sent, total }));
      if (failed) { errors.push(`« ${file.name} » : ${uploadError(failed)}`); continue; }
      const ins = await sb.from("assets").insert({ project_id: projectId, kind: v.kind, storage_path: path, filename: file.name, mime_type: v.mime, size_bytes: file.size, position: pos++ }).select("id").single();
      if (ins.error || !ins.data) { await sb.storage.from("media").remove([path]); errors.push(`« ${file.name} » : ${ins.error?.message ?? "enregistrement impossible"}`); continue; }
      setBusy({ title: v.kind === "video" ? `Vérification de la vidéo${step}…` : `Vérification${step}…`, name: file.name, note: "Fichier reçu. Encore quelques secondes." });
      const r = await fetch(`/api/projects/${projectId}/studio/media`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId: ins.data.id }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); errors.push(j.error ?? `« ${file.name} » : vérification impossible.`); continue; }
      n++;
    }
    setBusy(null);
    setMsg(errors.length ? { type: "err", text: (n ? `${n} fichier(s) importé(s).\n` : "") + errors.join("\n") } : { type: "ok", text: `${n} fichier(s) importé(s).` });
    router.refresh();
  }

  async function remove(a: StudioAsset) {
    if (!confirm(`Supprimer « ${a.filename} » ?`)) return;
    const { data } = await sb.from("assets").select("storage_path").eq("id", a.id).maybeSingle();
    if (data?.storage_path) await sb.storage.from("media").remove([data.storage_path]);
    const { error } = await sb.from("assets").delete().eq("id", a.id);
    if (error) setMsg({ type: "err", text: error.message });
    router.refresh();
  }

  async function runAnalyze() {
    setBusy({ title: "Analyse des captures…", note: "Cela peut prendre une minute. Gardez cette page ouverte." }); setMsg(null);
    const r = await fetch(`/api/projects/${projectId}/analyze`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    setMsg(r.ok ? { type: "ok", text: `${j.analyzed ?? 0} capture(s) analysée(s).${j.failures?.length ? "\n" + j.failures.join("\n") : ""}` } : { type: "err", text: j.error ?? "Analyse impossible." });
    router.refresh();
  }

  return (
    <div className="card">
      <h2>{title}</h2>
      <p className="mut">{hint}</p>
      <label className="btn" aria-disabled={!!busy || undefined} style={{ display: "inline-flex", width: "auto" }}>
        {busy ? "Patientez…" : "＋ Importer"}
        <input type="file" multiple accept={acceptAttr} hidden disabled={!!busy} onChange={(e) => onFiles(takeFiles(e.currentTarget))} />
      </label>
      {analyze && (
        <button type="button" className="btn ghost" style={{ marginLeft: 8 }} disabled={!!busy || !analyze.configured} onClick={runAnalyze}>
          🔎 Analyser les captures{analyze.pending ? ` (${analyze.pending} à analyser)` : ""}
        </button>
      )}
      {analyze && !analyze.configured && <p className="err">IA non configurée : GEMINI_API_KEY absente côté serveur.</p>}
      {busy && <TaskProgress task={busy} />}
      {msg && <p className={msg.type} style={{ whiteSpace: "pre-line" }} role={msg.type === "err" ? "alert" : "status"}>{msg.text}</p>}
      {shown.length > 0 && (
        <ul className="media-list">
          {shown.map((a) => (
            <li key={a.id}>
              {a.kind === "audio" ? <div className="sthumb audio">♪</div> : <Thumb a={a} size={64} />}
              <span className="name">{a.filename}<br /><span className="mut">
                {a.kind === "image" ? (a.meta?.width ? `${a.meta.width}×${a.meta.height}` : "photo") : fmtSec(a.meta?.durationSec)}
                {a.kind === "video" && a.meta && !a.meta.hasAudio ? " · sans son" : ""}{!a.meta && a.kind !== "image" ? " · non mesuré" : ""}
              </span></span>
              <button type="button" className="icon-btn danger" onClick={() => remove(a)} aria-label={`Supprimer ${a.filename}`}>✕</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
