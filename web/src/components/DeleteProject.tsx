import { deleteProject } from "@/lib/delete-project";

/** Suppression en deux temps : ouvrir, puis confirmer. */
export function DeleteProject({ projectId, name }: { projectId: string; name: string }) {
  return (
    <details className="card">
      <summary><span className="mut">Supprimer ce projet</span></summary>
      <p>« {name} », ses fichiers et ses vidéos seront supprimés définitivement. Téléchargez d'abord les vidéos à garder.</p>
      <form action={deleteProject}><input type="hidden" name="project" value={projectId} /><button className="btn ghost danger wide">Supprimer définitivement</button></form>
    </details>
  );
}
