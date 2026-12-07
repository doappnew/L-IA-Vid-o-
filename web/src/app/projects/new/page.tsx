"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { supabaseBrowser } from "@/lib/supabase/client";
import { DURATIONS, durationLabel } from "@/lib/pace";

const Form = z.object({
  name: z.string().trim().min(1, "Donnez un nom au projet").max(120),
  description: z.string().trim().max(2000),
  objective: z.string().trim().max(500),
  prompt: z.string().trim().max(4000),
  duration_sec: z.number().refine((d) => (DURATIONS as readonly number[]).includes(d), "Durée invalide"),
  language: z.enum(["fr", "en", "es", "pt", "ar"]),
  style: z.enum(["corporate-premium", "tech-moderne", "minimaliste", "elegant-international", "publicite", "tutoriel"]),
  brand_primary: z.string().regex(/^#[0-9a-f]{6}$/i, "Couleur de marque invalide").nullable(),
  brand_secondary: z.string().regex(/^#[0-9a-f]{6}$/i, "Couleur de marque invalide").nullable(),
});

export default function NewProject() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [brand, setBrand] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const parsed = Form.safeParse({
      name: f.get("name"), description: f.get("description"), objective: f.get("objective"),
      prompt: f.get("prompt"), duration_sec: Number(f.get("duration_sec")),
      language: f.get("language"), style: f.get("style"),
      brand_primary: brand ? String(f.get("brand_primary")).toLowerCase() : null,
      brand_secondary: brand && f.get("use_secondary") ? String(f.get("brand_secondary")).toLowerCase() : null,
    });
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    setBusy(true);
    const { data, error } = await supabaseBrowser().from("projects").insert(parsed.data).select("id").single();
    if (error) { setError(error.message); setBusy(false); return; }
    router.push(`/projects/${data.id}`); router.refresh();
  }

  return (
    <main className="wrap">
      <h1>Nouveau projet</h1>
      <form onSubmit={submit} className="card">
        <label htmlFor="name">Nom du projet</label>
        <input id="name" name="name" required maxLength={120} placeholder="Mon application éducative" />
        <label htmlFor="description">Description de l'application</label>
        <textarea id="description" name="description" placeholder="À quoi sert-elle ? Pour qui ?" />
        <label htmlFor="objective">Objectif de la vidéo</label>
        <input id="objective" name="objective" placeholder="Présenter l'app pour un concours" />
        <label htmlFor="prompt">Votre demande (libre)</label>
        <textarea id="prompt" name="prompt" placeholder="Ex : présentation moderne, smartphone au centre, zooms sur les fonctionnalités, voix féminine française…" />
        <label htmlFor="duration_sec">Durée</label>
        <select id="duration_sec" name="duration_sec" defaultValue="60">
          {DURATIONS.map((d) => <option key={d} value={d}>{durationLabel(d)}</option>)}
        </select>
        <label htmlFor="language">Langue</label>
        <select id="language" name="language" defaultValue="fr">
          <option value="fr">Français</option><option value="en">English</option><option value="es">Español</option>
          <option value="pt">Português</option><option value="ar">العربية</option>
        </select>
        <label htmlFor="style">Style visuel</label>
        <select id="style" name="style" defaultValue="tech-moderne">
          <option value="corporate-premium">Corporate premium</option><option value="tech-moderne">Technologie moderne</option>
          <option value="minimaliste">Minimaliste</option><option value="elegant-international">Élégant et international</option>
          <option value="publicite">Publicité commerciale</option><option value="tutoriel">Tutoriel pédagogique</option>
        </select>
        <label className="check"><input type="checkbox" checked={brand} onChange={(e) => setBrand(e.target.checked)} />
          J'ai des couleurs de marque (prioritaires pour le fond de la vidéo)</label>
        {brand && (
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <span>Principale <input type="color" name="brand_primary" defaultValue="#6c5ce7" style={{ width: 52, height: 44, padding: 2, verticalAlign: "middle" }} /></span>
            <label className="check"><input type="checkbox" name="use_secondary" /> Secondaire</label>
            <input type="color" name="brand_secondary" defaultValue="#0b0f1a" aria-label="Couleur secondaire" style={{ width: 52, height: 44, padding: 2 }} />
          </div>
        )}
        <button className="btn" disabled={busy}>{busy ? "Création…" : "Créer le projet"}</button>
        {error && <p className="err">{error}</p>}
      </form>
    </main>
  );
}
