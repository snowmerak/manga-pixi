import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export interface CharacterRow {
  id: string;
  project_id: string;
  name: string;
  role: string;
  brief: string;
  detailed_description: string;
  prompt_fragments: string;
  sheet_media_id: string | null;
  extra_media_ids_json: string;
  created_at: string;
  updated_at: string;
}

export interface CharacterRecord {
  id: string;
  projectId: string;
  name: string;
  role: string;
  brief: string;
  detailedDescription: string;
  promptFragments: string;
  sheetMediaId: string | null;
  extraMediaIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateCharacterInput {
  id?: string;
  projectId: string;
  name: string;
  role?: string;
  brief?: string;
  detailedDescription?: string;
  promptFragments?: string;
  sheetMediaId?: string | null;
  extraMediaIds?: string[];
}

export interface UpdateCharacterInput {
  name?: string;
  role?: string;
  brief?: string;
  detailedDescription?: string;
  promptFragments?: string;
  sheetMediaId?: string | null;
  extraMediaIds?: string[];
}

function parseMediaIdsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function mapCharacterRow(row: CharacterRow): CharacterRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    role: row.role,
    brief: row.brief,
    detailedDescription: row.detailed_description,
    promptFragments: row.prompt_fragments,
    sheetMediaId: row.sheet_media_id,
    extraMediaIds: parseMediaIdsJson(row.extra_media_ids_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listCharactersByProject(
  db: DatabaseSync,
  projectId: string,
): CharacterRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM characters WHERE project_id = ? ORDER BY created_at DESC",
    )
    .all(projectId) as unknown as CharacterRow[];
  return rows.map(mapCharacterRow);
}

export function getCharacterById(
  db: DatabaseSync,
  id: string,
): CharacterRecord | null {
  const row = db
    .prepare("SELECT * FROM characters WHERE id = ?")
    .get(id) as unknown as CharacterRow | undefined;
  return row ? mapCharacterRow(row) : null;
}

export function createCharacter(
  db: DatabaseSync,
  input: CreateCharacterInput,
): CharacterRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO characters (
      id, project_id, name, role, brief, detailed_description, prompt_fragments,
      sheet_media_id, extra_media_ids_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.name.trim(),
    input.role?.trim() ?? "",
    input.brief?.trim() ?? "",
    input.detailedDescription?.trim() ?? "",
    input.promptFragments?.trim() ?? "",
    input.sheetMediaId ?? null,
    JSON.stringify(input.extraMediaIds ?? []),
    now,
    now,
  );

  return getCharacterById(db, id)!;
}

export function updateCharacter(
  db: DatabaseSync,
  id: string,
  patch: UpdateCharacterInput,
): CharacterRecord | null {
  const existing = getCharacterById(db, id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters
     SET name = ?, role = ?, brief = ?, detailed_description = ?, prompt_fragments = ?,
         sheet_media_id = ?, extra_media_ids_json = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.name !== undefined ? patch.name.trim() : existing.name,
    patch.role !== undefined ? patch.role.trim() : existing.role,
    patch.brief !== undefined ? patch.brief.trim() : existing.brief,
    patch.detailedDescription !== undefined
      ? patch.detailedDescription.trim()
      : existing.detailedDescription,
    patch.promptFragments !== undefined
      ? patch.promptFragments.trim()
      : existing.promptFragments,
    patch.sheetMediaId !== undefined
      ? patch.sheetMediaId
      : existing.sheetMediaId,
    JSON.stringify(
      patch.extraMediaIds !== undefined
        ? patch.extraMediaIds
        : existing.extraMediaIds,
    ),
    now,
    id,
  );

  return getCharacterById(db, id);
}

export function addCharacterExtraMedia(
  db: DatabaseSync,
  id: string,
  mediaId: string,
): CharacterRecord | null {
  const existing = getCharacterById(db, id);
  if (!existing) {
    return null;
  }
  if (existing.extraMediaIds.includes(mediaId)) {
    return existing;
  }
  return updateCharacter(db, id, {
    extraMediaIds: [...existing.extraMediaIds, mediaId],
  });
}

export function removeCharacterExtraMedia(
  db: DatabaseSync,
  id: string,
  mediaId: string,
): CharacterRecord | null {
  const existing = getCharacterById(db, id);
  if (!existing) {
    return null;
  }
  return updateCharacter(db, id, {
    extraMediaIds: existing.extraMediaIds.filter((item) => item !== mediaId),
  });
}

export function deleteCharacter(db: DatabaseSync, id: string): boolean {
  const res = db.prepare("DELETE FROM characters WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
