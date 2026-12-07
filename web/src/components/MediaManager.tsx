"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Kind } from "@/lib/files";
import { takeFiles, importFiles, importMessages } from "@/lib/upload";

export type AssetRow = {
  id: string; kind: Kind; filename: string; storage_path: string;
  size_bytes: number; position: number; analysis: { screenName?: string; summary?: string } | null;
};

export function MediaManager({ projectId, assets, geminiConfigured }: { projectId: string; assets: AssetRow[]; geminiConfigured: boolean }) {
  const router = useRouter();
  // Succès (vert) et erreurs (rouge) peuvent coexister : import partiel.
  const [msg, setMsg] = useState<{ ok?: string | null; err?: string | null } | null>(null);
  // Fichiers importés qui doivent apparaître dans la liste après rechargement.
  const [pending, setPending] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [asLogo, setAsLogo] = useState(false);
  const sb = supabaseBrowser();

  async function onFiles(files: File[]) {
    if (!files.length) { setMsg({ err: "Aucun fichier reçu. Sélectionnez à nouveau vos fichiers." }); return; }
    setBusy(true); setMsg(null);
    const { data: u } = await sb.auth.getUser();
    if (!u.user) { setMsg({ err: "Session expirée, reconnectez-vous." }); setBusy(false); return; }
    const result = await importFiles(files, {
      userId: u.user.id, projectId, asLogo,
      startPosition: assets.length ? Math.max(...assets.map((a) => a.position)) + 1 : 0,
    }, {
      upload: (path, file, contentType) => sb.storage.from("media").upload(path, file, { contentType, upsert: false }),
      insert: async (row) => {
        // .select() : on ne compte le fichier que si la ligne a réellement été créée.
        const { data, error } = await sb.from("assets").insert(row).select("id").single();
        return { id: data?.id ?? null, error };
      },
      remove: (path) => sb.storage.from("media").remove([path]),
    });
    setBusy(false);
    setMsg(importMessages(result));
    if (result.importedIds.length) { setPending(result.importedIds); router.refresh(); }
  }

  // Après rechargement, vérifie que les fichiers importés apparaissent bien dans la liste.
  useEffect(() => {
    if (!pending.length) return;
    if (pending.every((id) => assets.some((a) => a.id === id))) { setPending([]); return; }
    const t = setTimeout(() => {
      setMsg((m) => ({ ...m, err: "Fichiers enregistrés, mais la liste ne s'est pas mise à jour : rechargez la page." }));
      setPending([]);
    }, 8000);
    return () => clearTimeout(t);
  }, [assets, pending]);

  async function remove(a: AssetRow) {
    if (!confirm(`Supprimer « ${a.filename} » ?`)) return;
    await sb.storage.from("media").remove([a.storage_path]);
    const { error } = await sb.from("assets").delete().eq("id", a.id);
    if (error) setMsg({ err: error.message });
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
    setBusy(true); setMsg(null);
    const r = await fetch(`/api/projects/${projectId}/analyze`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? { ok: `Analyse terminée : ${j.analyzed} image(s).` } : { err: j.error ?? "Échec de l'analyse." });
    router.refresh();
  }

  const images = assets.filter((a) => a.kind === "image").length;
  return (
    <div className="card">
      <h2>Mes fichiers</h2>
      <label htmlFor="files">Ajouter des captures, vidéos, logo, audio ou PDF</label>
      <input id="files" type="file" multiple disabled={busy}
        accept="image/png,image/jpeg,video/mp4,audio/mpeg,audio/wav,application/pdf"
        onChange={(e) => { onFiles(takeFiles(e.target)); }} />
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 400 }}>
        <input type="checkbox" style={{ width: "auto" }} checked={asLogo} onChange={(e) => setAsLogo(e.target.checked)} />
        Les images ajoutées sont mon logo
      </label>
      {msg?.ok && <p className="okm" role="status">{msg.ok}</p>}
      {msg?.err && <p className="err" role="alert" style={{ whiteSpace: "pre-line" }}>{msg.err}</p>}
      {pending.length > 0 && <p className="mut">Mise à jour de la liste…</p>}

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
