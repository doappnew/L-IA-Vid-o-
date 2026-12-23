"use client";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Icon } from "./Icon";

export function SignOut() {
  return (
    <button className="btn ghost wide" onClick={async () => {
      await supabaseBrowser().auth.signOut();
      window.location.replace("/login"); // rechargement complet : aucune page privée ne reste en mémoire
    }}><Icon name="logout" size={20} /> Déconnexion</button>
  );
}
