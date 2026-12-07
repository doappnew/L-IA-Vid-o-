"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { DURATIONS, durationLabel } from "@/lib/pace";

/** Modifier la durée demandée d'un projet existant. */
export function ProjectDuration({ projectId, value }: { projectId: string; value: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; err?: string } | null>(null);
  async function change(d: number) {
    const { error } = await supabaseBrowser().from("projects").update({ duration_sec: d, updated_at: new Date().toISOString() }).eq("id", projectId);
    setMsg(error ? { err: error.message } : { ok: `Durée demandée : ${durationLabel(d)}.` });
    router.refresh();
  }
  return (
    <div>
      <label htmlFor="duree">Durée de la vidéo</label>
      <select id="duree" value={value} onChange={(e) => change(Number(e.target.value))}>
        {DURATIONS.map((d) => <option key={d} value={d}>{durationLabel(d)}</option>)}
      </select>
      {msg?.ok && <p className="okm">{msg.ok}</p>}
      {msg?.err && <p className="err">{msg.err}</p>}
    </div>
  );
}
