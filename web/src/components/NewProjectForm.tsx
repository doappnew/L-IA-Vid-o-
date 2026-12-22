"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { DURATIONS, durationLabel } from "@/lib/pace";
import { DEFAULT_STUDIO, STUDIOS, openTo, studioOf, type StudioId } from "@/lib/studios";
import { Form, StudioForm } from "@/lib/new-project";
import { StudioPicker } from "@/components/StudioPicker";

const FORMAT_LABEL: Record<string, string> = { "9:16": "Vertical 9:16 (téléphone, réseaux sociaux)", "16:9": "Horizontal 16:9 (ordinateur, YouTube)", "1:1": "Carré 1:1" };

export function NewProjectForm({ isAdmin, open = [], initialStudio }: { isAdmin: boolean; open?: readonly string[]; initialStudio?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [brand, setBrand] = useState(false);
  const first = STUDIOS.find((s) => s.id === initialStudio && openTo(s, isAdmin, open))?.id ?? DEFAULT_STUDIO;
  const [studio, setStudio] = useState<StudioId>(first);
  const st = studioOf(studio);

  async function submitStudio(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const parsed = StudioForm.safeParse({ studio, name: f.get("name"), format: f.get("format"), description: f.get("description") ?? "", language: f.get("language") ?? "fr" });
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    setBusy(true);
    const { data, error } = await supabaseBrowser().from("projects").insert(parsed.data).select("id").single();
    if (error) { setError(error.message); setBusy(false); return; }
    router.push(`/projects/${data.id}`); router.refresh();
  }

  if (studio !== "demo") {
    const withText = studio === "app_ad" || studio === "product_ad";
    return (
      <main className="wrap">
        <h1>Nouveau projet</h1>
        <form onSubmit={submitStudio} className="card">
          <StudioPicker isAdmin={isAdmin} open={open} value={studio} onChange={setStudio} />
          <label htmlFor="name">Nom du projet</label>
          <input id="name" name="name" required maxLength={120} placeholder={studio === "birthday" ? "Les 30 ans de Camille" : "Mon projet"} />
          <fieldset style={{ border: 0, padding: 0, margin: "12px 0 0" }}>
            <legend style={{ fontWeight: 600 }}>Format</legend>
            {st.formats.map((f) => (
              <label key={f} className="check"><input type="radio" name="format" value={f} defaultChecked={f === st.format} /> {FORMAT_LABEL[f]}</label>
            ))}
          </fieldset>
          {withText && (
            <>
              <label htmlFor="description">{studio === "app_ad" ? "Description de l'application (problème résolu, public)" : "Description du produit"}</label>
              <textarea id="description" name="description" maxLength={2000} placeholder="Seules les informations écrites ici ou visibles dans vos fichiers seront utilisées." />
            </>
          )}
          {studio !== "birthday" && studio !== "music_clip" && (
            <>
              <label htmlFor="language">Langue</label>
              <select id="language" name="language" defaultValue="fr">
                <option value="fr">Français</option><option value="en">English</option><option value="es">Español</option>
                <option value="pt">Português</option><option value="ar">العربية</option>
              </select>
            </>
          )}
          <button className="btn" disabled={busy}>{busy ? "Création…" : "Créer le projet"}</button>
          {error && <p className="err">{error}</p>}
        </form>
      </main>
    );
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const parsed = Form.safeParse({
      studio: DEFAULT_STUDIO,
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
        <StudioPicker isAdmin={isAdmin} open={open} value={studio} onChange={setStudio} />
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
