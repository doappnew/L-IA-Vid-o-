"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

/** « Continuer avec Google » : affiché seulement si Google est activé dans Supabase. */
export function GoogleButton({ onError }: { onError: (m: string) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("erreur") === "google") onError("La connexion avec Google n'a pas abouti. Réessayez.");
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } })
      .then((r) => (r.ok ? r.json() : null)).then((s) => setEnabled(s?.external?.google === true)).catch(() => { /* bouton caché */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!enabled) return null;

  async function start() {
    setBusy(true); onError("");
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: "google", options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (error) { onError("Google ne répond pas. Réessayez."); setBusy(false); }
  }
  return (
    <div className="google">
      <button type="button" className="btn ghost" disabled={busy} onClick={start}>{busy ? "Ouverture de Google…" : "Continuer avec Google"}</button>
      <p className="mut">En continuant, vous acceptez les <Link href="/conditions">conditions d'utilisation</Link> et la <Link href="/confidentialite">politique de confidentialité</Link>.</p>
      <p className="or"><span>ou avec votre e-mail</span></p>
    </div>
  );
}
