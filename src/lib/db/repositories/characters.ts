import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import {
  type CharacterVariationCategory,
  type CharacterVariationRecord,
} from "../character-variations";

export interface CharacterVariationRow {
  id: string;
  project_id: string;
  character_id: string;
  name: string;
  category: CharacterVariationCategory;
  brief: string;
  detailed_description: string;
  prompt_fragments: string;
  sheet_media_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateCharacterVariationInput {
  id?: string;
  projectId: string;
  characterId: string;
  name: string;
  category?: CharacterVariationCategory;
  brief?: string;
  detailedDescription?: string;
  promptFragments?: string;
  sheetMediaId?: string | null;
}

export interface UpdateCharacterVariationInput {
  name?: string;
  category?: CharacterVariationCategory;
  brief?: string;
  detailedDescription?: string;
  promptFragments?: string;
  sheetMediaId?: string | null;
}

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
  variations: CharacterVariationRecord[];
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

function mapVariationRow(
  row: CharacterVariationRow,
): CharacterVariationRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    characterId: row.character_id,
    name: row.name,
    category: row.category,
    brief: row.brief,
    detailedDescription: row.detailed_description,
    promptFragments: row.prompt_fragments,
    sheetMediaId: row.sheet_media_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCharacterRow(
  row: CharacterRow,
  variations: CharacterVariationRecord[] = [],
): CharacterRecord {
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
    variations,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listVariationsByCharacter(
  db: DatabaseSync,
  characterId: string,
): CharacterVariationRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM character_variations WHERE character_id = ? ORDER BY created_at ASC",
    )
    .all(characterId) as unknown as CharacterVariationRow[];
  return rows.map(mapVariationRow);
}

export function getCharacterVariationById(
  db: DatabaseSync,
  id: string,
): CharacterVariationRecord | null {
  const row = db
    .prepare("SELECT * FROM character_variations WHERE id = ?")
    .get(id) as unknown as CharacterVariationRow | undefined;
  return row ? mapVariationRow(row) : null;
}

export function createCharacterVariation(
  db: DatabaseSync,
  input: CreateCharacterVariationInput,
): CharacterVariationRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO character_variations (
      id, project_id, character_id, name, category, brief,
      detailed_description, prompt_fragments, sheet_media_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.characterId,
    input.name.trim(),
    input.category ?? "outfit",
    input.brief?.trim() ?? "",
    input.detailedDescription?.trim() ?? "",
    input.promptFragments?.trim() ?? "",
    input.sheetMediaId ?? null,
    now,
    now,
  );
  return getCharacterVariationById(db, id)!;
}

export function updateCharacterVariation(
  db: DatabaseSync,
  id: string,
  patch: UpdateCharacterVariationInput,
): CharacterVariationRecord | null {
  const existing = getCharacterVariationById(db, id);
  if (!existing) {
    return null;
  }
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE character_variations
     SET name = ?, category = ?, brief = ?, detailed_description = ?,
         prompt_fragments = ?, sheet_media_id = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.name !== undefined ? patch.name.trim() : existing.name,
    patch.category ?? existing.category,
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
    now,
    id,
  );
  return getCharacterVariationById(db, id);
}

export function deleteCharacterVariation(db: DatabaseSync, id: string): boolean {
  const res = db
    .prepare("DELETE FROM character_variations WHERE id = ?")
    .run(id);
  return Number(res.changes) > 0;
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
  const variationRows = db
    .prepare(
      "SELECT * FROM character_variations WHERE project_id = ? ORDER BY created_at ASC",
    )
    .all(projectId) as unknown as CharacterVariationRow[];

  const byChar = new Map<string, CharacterVariationRecord[]>();
  for (const vRow of variationRows) {
    const list = byChar.get(vRow.character_id) ?? [];
    list.push(mapVariationRow(vRow));
    byChar.set(vRow.character_id, list);
  }

  return rows.map((row) => mapCharacterRow(row, byChar.get(row.id) ?? []));
}

export function getCharacterById(
  db: DatabaseSync,
  id: string,
): CharacterRecord | null {
  const row = db
    .prepare("SELECT * FROM characters WHERE id = ?")
    .get(id) as unknown as CharacterRow | undefined;
  if (!row) return null;
  return mapCharacterRow(row, listVariationsByCharacter(db, row.id));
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
