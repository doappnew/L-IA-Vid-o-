"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseBrowser } from "@/lib/supabase/client";
import { GoogleButton } from "@/components/GoogleButton";
import { loginError } from "@/lib/auth-messages";

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setInfo("");
    const sb = supabaseBrowser();
    if (mode === "up") {
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) setError(error.message);
      else if (!data.session) setInfo("Compte créé. Vérifiez votre boîte mail pour confirmer votre adresse, puis connectez-vous.");
      else { router.push("/dashboard"); router.refresh(); }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setError(loginError(error));
      else { router.push("/dashboard"); router.refresh(); }
    }
    setBusy(false);
  }

  return (
    <>
    <main className="wrap auth">
      <Image src="/logo-complet.png" alt="DoneStudio" width={140} height={140} className="auth-logo" priority />
      <h1>{mode === "in" ? "Connexion" : "Créer un compte"}</h1>
      <GoogleButton onError={setError} />
      <form onSubmit={submit} className="card">
        <label htmlFor="email">Email</label>
        <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="pw">Mot de passe (8 caractères minimum)</label>
        <input id="pw" type="password" required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
        {mode === "up" && (
          <label className="check"><input type="checkbox" required />
            <span>J'accepte les <Link href="/conditions" target="_blank">conditions d'utilisation</Link> et la <Link href="/confidentialite" target="_blank">politique de confidentialité</Link>.</span></label>
        )}
        <button className="btn" disabled={busy}>{busy ? "Patientez…" : mode === "in" ? "Se connecter" : "Créer mon compte"}</button>
        {error && <p className="err">{error}</p>}
        {info && <p className="okm">{info}</p>}
      </form>
      {mode === "in" && <p className="mut"><Link href="/mot-de-passe-oublie">Mot de passe oublié ?</Link></p>}
      <p className="mut" style={{ textAlign: "center" }}>
        <a href="#" onClick={(e) => { e.preventDefault(); setMode(mode === "in" ? "up" : "in"); setError(""); setInfo(""); }}>
          {mode === "in" ? "Pas de compte ? Inscrivez-vous" : "Déjà un compte ? Connectez-vous"}
        </a>
      </p>
    </main>
    </>
  );
}
