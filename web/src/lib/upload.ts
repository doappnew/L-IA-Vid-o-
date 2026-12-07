import { validateFile, safeName, type Kind } from "./files";

/**
 * Copie les fichiers choisis PUIS vide le champ.
 * input.files est une FileList « vivante » : vider input.value la vide aussi.
 * Il faut donc la copier avant, sinon un traitement asynchrone ne trouve plus rien.
 */
export function takeFiles(input: { files: ArrayLike<File> | null; value: string }): File[] {
  const list = Array.from(input.files ?? []);
  input.value = "";
  return list;
}

export type UploadApi = {
  /** Envoie le fichier dans le bucket privé « media ». */
  upload(path: string, file: File, contentType: string): Promise<{ error: { message: string } | null }>;
  /** Crée la ligne dans « assets » et renvoie son id (null si rien n'a été enregistré). */
  insert(row: AssetInsert): Promise<{ id: string | null; error: { message: string } | null }>;
  /** Supprime un fichier envoyé dont l'enregistrement a échoué. */
  remove(path: string): Promise<unknown>;
};
export type AssetInsert = {
  project_id: string; kind: Kind; storage_path: string; filename: string;
  mime_type: string; size_bytes: number; position: number;
};
export type ImportResult = { total: number; importedIds: string[]; errors: string[] };

/** Valide, envoie et enregistre chaque fichier. Un fichier ne compte que s'il est envoyé ET enregistré. */
export async function importFiles(
  files: File[],
  ctx: { userId: string; projectId: string; startPosition: number; asLogo: boolean; uuid?: () => string },
  api: UploadApi,
): Promise<ImportResult> {
  const uuid = ctx.uuid ?? (() => crypto.randomUUID());
  const errors: string[] = [], importedIds: string[] = [];
  let position = ctx.startPosition;
  for (const file of files) {
    const v = await validateFile(file);
    if (v.error || !v.mime || !v.kind) { errors.push(v.error ?? `« ${file.name} » : fichier invalide.`); continue; }
    const path = `${ctx.userId}/${ctx.projectId}/${uuid()}-${safeName(file.name)}`;
    const up = await api.upload(path, file, v.mime);
    if (up.error) { errors.push(`« ${file.name} » : envoi impossible (${up.error.message}).`); continue; }
    const kind: Kind = ctx.asLogo && v.kind === "image" ? "logo" : v.kind;
    const ins = await api.insert({
      project_id: ctx.projectId, kind, storage_path: path, filename: file.name,
      mime_type: v.mime, size_bytes: file.size, position,
    });
    if (ins.error || !ins.id) {
      await api.remove(path);
      errors.push(`« ${file.name} » : enregistrement impossible (${ins.error?.message ?? "aucune ligne créée"}).`);
      continue;
    }
    position++;
    importedIds.push(ins.id);
  }
  return { total: files.length, importedIds, errors };
}

/** Messages affichés : un succès (vert) seulement si au moins un fichier a vraiment été importé. */
export function importMessages(r: ImportResult): { ok: string | null; err: string | null } {
  if (r.total === 0) return { ok: null, err: "Aucun fichier reçu. Sélectionnez à nouveau vos fichiers." };
  const n = r.importedIds.length;
  return {
    ok: n > 0 ? `${n} fichier(s) importé(s).` : null,
    err: r.errors.length ? (n === 0 ? "Aucun fichier importé.\n" : "") + r.errors.join("\n") : null,
  };
}
