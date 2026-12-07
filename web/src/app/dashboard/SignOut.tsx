"use client";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

export function SignOut() {
  const router = useRouter();
  return (
    <button className="btn ghost" onClick={async () => {
      await supabaseBrowser().auth.signOut();
      router.push("/"); router.refresh();
    }}>Déconnexion</button>
  );
}
