"use client";
import { uploadError } from "@/lib/upload-error";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { uploadWithProgress } from "@/lib/upload-progress";
import { TaskProgress, type Task } from "@/components/TaskProgress";
import { validateFile, safeName, type Kind } from "@/lib/files";

export type AssetRow = {
  id: string; kind: Kind; filename: string; storage_path: string;
  size_bytes: number; position: number; analysis: { screenName?: string; summary?: string } | null;
};

export function MediaManager({ projectId, assets, geminiConfigured }: { projectId: string; assets: AssetRow[]; geminiConfigured: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ type: "err" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState<Task | null>(null);
  const [asLogo, setAsLogo] = useState(false);
  const sb = supabaseBrowser();

  async function onFiles(files: File[]) {
    if (!files.length) {
      setMsg({ type: "err", text: "Aucun fichier reçu. Réessayez la sélection." });
      return;
    }
    setBusy(true); setMsg(null);
    const { data: u } = await sb.auth.getUser();
    if (!u.user) { setMsg({ type: "err", text: "Session expirée, reconnectez-vous." }); setBusy(false); return; }
    const errors: string[] = [];
    let imported = 0;
    let next = assets.length ? Math.max(...assets.map((a) => a.position)) + 1 : 0;
    for (const [n, file] of files.entries()) {
      const title = `Envoi en cours${files.length > 1 ? ` (${n + 1} sur ${files.length})` : ""}`;
      const v = await validateFile(file);
      if (v.error || !v.mime || !v.kind) { errors.push(v.error ?? "Fichier invalide"); continue; }
      const path = `${u.user.id}/${projectId}/${crypto.randomUUID()}-${safeName(file.name)}`;
      const failed = await uploadWithProgress(sb, path, file, v.mime, (sent, total) => setTask({ title, name: file.name, sent, total }));
      if (failed) { errors.push(`« ${file.name} » : ${uploadError(failed)}`); continue; }
      const kind: Kind = asLogo && v.kind === "image" ? "logo" : v.kind;
      const ins = await sb.from("assets").insert({
        project_id: projectId, kind, storage_path: path, filename: file.name,
        mime_type: v.mime, size_bytes: file.size, position: next++,
      });
      if (ins.error) { await sb.storage.from("media").remove([path]); errors.push(`« ${file.name} » : ${ins.error.message}`); continue; }
      imported++;
    }
    setBusy(false); setTask(null);
    if (errors.length) setMsg({ type: "err", text: (imported ? `${imported} fichier(s) importé(s).\n` : "") + errors.join("\n") });
    else setMsg({ type: "ok", text: `${imported} fichier(s) importé(s).` });
    router.refresh();
  }

  async function remove(a: AssetRow) {
    if (!confirm(`Supprimer « ${a.filename} » ?`)) return;
    await sb.storage.from("media").remove([a.storage_path]);
    const { error } = await sb.from("assets").delete().eq("id", a.id);
    if (error) setMsg({ type: "err", text: error.message });
    router.refresh();
  }

  async function move(i: number, dir: -1 | 1) {
    const a = assets[i], b = assets[i + dir];
    if (!a || !b) return;
    await sb.from("assets").update({ position: b.position }).eq("id", a.id);
    await sb.from("assets").update({ position: a.position }).eq("id", b.id);
    router.refresh();
  }

  async function analyze() {
    setBusy(true); setMsg(null); setTask({ title: "Analyse des captures…", note: "Cela peut prendre une minute. Gardez cette page ouverte." });
    const r = await fetch(`/api/projects/${projectId}/analyze`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false); setTask(null);
    setMsg(r.ok ? { type: "ok", text: `Analyse terminée : ${j.analyzed} image(s).` } : { type: "err", text: j.error ?? "Échec de l'analyse." });
    router.refresh();
  }

  const images = assets.filter((a) => a.kind === "image").length;
  return (
    <div className="card">
      <h2>Mes fichiers</h2>
      <label htmlFor="files">Ajouter des captures, vidéos, logo, audio ou PDF</label>
      <input id="files" type="file" multiple disabled={busy}
        accept="image/png,image/jpeg,video/mp4,audio/mpeg,audio/wav,application/pdf"
        onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ""; onFiles(list); }} />
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 400 }}>
        <input type="checkbox" style={{ width: "auto" }} checked={asLogo} onChange={(e) => setAsLogo(e.target.checked)} />
        Les images ajoutées sont mon logo
      </label>
      {task && <TaskProgress task={task} />}
      {msg && <p className={msg.type === "err" ? "err" : "okm"} style={{ whiteSpace: "pre-line" }}>{msg.text}</p>}

      {assets.length === 0 && <p className="mut">Aucun fichier pour le moment.</p>}
      {assets.map((a, i) => (
        <div key={a.id} className="card" style={{ margin: "10px 0" }}>
          <div className="row">
            <div style={{ minWidth: 0 }}>
              <strong style={{ wordBreak: "break-all" }}>{a.filename}</strong>
              <div className="mut">{a.kind} · {(a.size_bytes / 1048576).toFixed(1)} Mo</div>
              {a.analysis?.screenName && <div className="okm" style={{ marginTop: 4 }}>✓ {a.analysis.screenName}</div>}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn ghost" aria-label="Monter" disabled={i === 0 || busy} onClick={() => move(i, -1)}>↑</button>
              <button className="btn ghost" aria-label="Descendre" disabled={i === assets.length - 1 || busy} onClick={() => move(i, 1)}>↓</button>
              <button className="btn ghost" aria-label="Supprimer" disabled={busy} onClick={() => remove(a)}>✕</button>
            </div>
          </div>
        </div>
      ))}

      <h2 style={{ marginTop: 24 }}>Analyse IA</h2>
      {!geminiConfigured && <p className="err">Gemini n'est pas configuré (clé GEMINI_API_KEY absente côté serveur). L'analyse est désactivée.</p>}
      <button className="btn" disabled={busy || !geminiConfigured || images === 0} onClick={analyze}>
        {busy ? "Patientez…" : `Analyser ${images} capture(s) avec Gemini`}
      </button>
    </div>
  );
}
