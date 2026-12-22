"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

// Identifiant public de l'application Google (le code secret, lui, reste dans Supabase).
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "647475252834-e50bdjpd71cd0n2ovkvkeikvqinol925.apps.googleusercontent.com";
const SCRIPT = "https://accounts.google.com/gsi/client?hl=fr";

type Gsi = { initialize(o: Record<string, unknown>): void; renderButton(el: HTMLElement, o: Record<string, unknown>): void };
const gsi = () => (window as unknown as { google?: { accounts?: { id?: Gsi } } }).google?.accounts?.id;

function loadScript(): Promise<Gsi> {
  return new Promise((resolve, reject) => {
    if (gsi()) return resolve(gsi()!);
    const s = document.createElement("script");
    s.src = SCRIPT; s.async = true;
    s.onload = () => (gsi() ? resolve(gsi()!) : reject(new Error("gsi")));
    s.onerror = () => reject(new Error("gsi"));
    document.head.appendChild(s);
  });
}
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, "0")).join("");

/** « Continuer avec Google » : bouton officiel dessiné par Google (avec son logo).
 *  Affiché seulement si Google est activé dans Supabase ; bouton simple en secours si le script de Google ne se charge pas. */
export function GoogleButton({ onError }: { onError: (m: string) => void }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [official, setOfficial] = useState<"loading" | "ready" | "failed">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("erreur") === "google") onError("La connexion avec Google n'a pas abouti. Réessayez.");
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } })
      .then((r) => (r.ok ? r.json() : null)).then((s) => setEnabled(s?.external?.google === true)).catch(() => { /* bouton caché */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const late = window.setTimeout(() => alive && setOfficial((o) => (o === "loading" ? "failed" : o)), 6000);
    (async () => {
      // Code à usage unique : Google reçoit son empreinte, Supabase vérifie l'original.
      const nonce = hex(crypto.getRandomValues(new Uint8Array(32)));
      const hashed = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce)));
      const g = await loadScript();
      if (!alive || !box.current) return;
      g.initialize({
        client_id: CLIENT_ID, nonce: hashed, use_fedcm_for_button: true,
        callback: async (r: { credential: string }) => {
          setBusy(true); onError("");
          const { error } = await supabaseBrowser().auth.signInWithIdToken({ provider: "google", token: r.credential, nonce });
          if (error) { onError("La connexion avec Google n'a pas abouti. Réessayez."); setBusy(false); return; }
          router.push("/dashboard"); router.refresh();
        },
      });
      box.current.replaceChildren();
      g.renderButton(box.current, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "rectangular", logo_alignment: "left", locale: "fr",
        width: Math.min(400, Math.floor(box.current.clientWidth)) });
      setOfficial("ready");
    })().catch(() => alive && setOfficial("failed"));
    return () => { alive = false; window.clearTimeout(late); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  if (!enabled) return null;

  /** Secours : passage par la page de connexion de Google. */
  async function redirectFlow() {
    setBusy(true); onError("");
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: "google", options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (error) { onError("Google ne répond pas. Réessayez."); setBusy(false); }
  }
  return (
    <div className="google">
      <div ref={box} className="google-box" hidden={official === "failed"} />
      {official === "failed" && <button type="button" className="btn ghost" disabled={busy} onClick={redirectFlow}>Continuer avec Google</button>}
      {busy && <p className="mut" role="status">Connexion en cours…</p>}
      <p className="mut">En continuant, vous acceptez les <Link href="/conditions">conditions d'utilisation</Link> et la <Link href="/confidentialite">politique de confidentialité</Link>.</p>
      {official === "ready" && !busy && <p className="mut"><button type="button" className="linkish" onClick={redirectFlow}>Le bouton Google ne s'ouvre pas ?</button></p>}
      <p className="or"><span>ou avec votre e-mail</span></p>
    </div>
  );
}
