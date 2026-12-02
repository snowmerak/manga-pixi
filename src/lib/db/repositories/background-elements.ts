import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const BACKGROUND_ELEMENT_CATEGORIES = [
  "wallpaper",
  "prop",
  "furniture",
  "texture",
  "architecture",
  "other",
] as const;

export type BackgroundElementCategory =
  (typeof BACKGROUND_ELEMENT_CATEGORIES)[number];

export interface BackgroundElementRow {
  id: string;
  project_id: string;
  background_id: string | null;
  category: BackgroundElementCategory;
  name: string;
  detailed_description: string;
  prompt_fragments: string;
  reference_media_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackgroundElementRecord {
  id: string;
  projectId: string;
  backgroundId: string | null;
  category: BackgroundElementCategory;
  name: string;
  detailedDescription: string;
  promptFragments: string;
  referenceMediaId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateElementInput {
  id?: string;
  projectId: string;
  backgroundId?: string | null;
  category: BackgroundElementCategory;
  name: string;
  detailedDescription?: string;
  promptFragments?: string;
  referenceMediaId?: string | null;
}

export interface UpdateElementInput {
  backgroundId?: string | null;
  category?: BackgroundElementCategory;
  name?: string;
  detailedDescription?: string;
  promptFragments?: string;
  referenceMediaId?: string | null;
}

function mapElementRow(row: BackgroundElementRow): BackgroundElementRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    backgroundId: row.background_id,
    category: row.category,
    name: row.name,
    detailedDescription: row.detailed_description,
    promptFragments: row.prompt_fragments,
    referenceMediaId: row.reference_media_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listElementsByProject(
  db: DatabaseSync,
  projectId: string,
  options?: { backgroundId?: string },
): BackgroundElementRecord[] {
  if (options?.backgroundId) {
    const rows = db
      .prepare(
        `SELECT * FROM background_elements
         WHERE project_id = ? AND background_id = ?
         ORDER BY created_at DESC`,
      )
      .all(projectId, options.backgroundId) as unknown as BackgroundElementRow[];
    return rows.map(mapElementRow);
  }

  const rows = db
    .prepare(
      `SELECT * FROM background_elements
       WHERE project_id = ?
       ORDER BY created_at DESC`,
    )
    .all(projectId) as unknown as BackgroundElementRow[];
  return rows.map(mapElementRow);
}

export function getElementById(
  db: DatabaseSync,
  id: string,
): BackgroundElementRecord | null {
  const row = db
    .prepare("SELECT * FROM background_elements WHERE id = ?")
    .get(id) as unknown as BackgroundElementRow | undefined;
  return row ? mapElementRow(row) : null;
}

export function createElement(
  db: DatabaseSync,
  input: CreateElementInput,
): BackgroundElementRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO background_elements (
      id, project_id, background_id, category, name,
      detailed_description, prompt_fragments, reference_media_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.backgroundId ?? null,
    input.category,
    input.name.trim(),
    input.detailedDescription?.trim() ?? "",
    input.promptFragments?.trim() ?? "",
    input.referenceMediaId ?? null,
    now,
    now,
  );

  return getElementById(db, id)!;
}

export function updateElement(
  db: DatabaseSync,
  id: string,
  patch: UpdateElementInput,
): BackgroundElementRecord | null {
  const existing = getElementById(db, id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE background_elements
     SET background_id = ?, category = ?, name = ?,
         detailed_description = ?, prompt_fragments = ?, reference_media_id = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.backgroundId !== undefined ? patch.backgroundId : existing.backgroundId,
    patch.category ?? existing.category,
    patch.name !== undefined ? patch.name.trim() : existing.name,
    patch.detailedDescription !== undefined
      ? patch.detailedDescription.trim()
      : existing.detailedDescription,
    patch.promptFragments !== undefined
      ? patch.promptFragments.trim()
      : existing.promptFragments,
    patch.referenceMediaId !== undefined
      ? patch.referenceMediaId
      : existing.referenceMediaId,
    now,
    id,
  );

  return getElementById(db, id);
}

export function deleteElement(db: DatabaseSync, id: string): boolean {
  const res = db.prepare("DELETE FROM background_elements WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
