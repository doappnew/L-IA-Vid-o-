"use client";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Icon } from "./Icon";

export function SignOut() {
  const router = useRouter();
  return (
    <button className="btn ghost wide" onClick={async () => {
      await supabaseBrowser().auth.signOut();
      router.push("/login"); router.refresh();
    }}><Icon name="logout" size={20} /> Déconnexion</button>
  );
}
