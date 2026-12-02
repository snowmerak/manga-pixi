import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export interface BackgroundRow {
  id: string;
  project_id: string;
  name: string;
  brief: string;
  detailed_description: string;
  prompt_fragments: string;
  lighting_mood: string;
  color_palette_json: string | null;
  reference_media_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackgroundRecord {
  id: string;
  projectId: string;
  name: string;
  brief: string;
  detailedDescription: string;
  promptFragments: string;
  lightingMood: string;
  colorPaletteJson: string | null;
  referenceMediaId: string | null;
  elementsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBackgroundInput {
  id?: string;
  projectId: string;
  name: string;
  brief?: string;
  detailedDescription?: string;
  promptFragments?: string;
  lightingMood?: string;
  colorPaletteJson?: string | null;
  referenceMediaId?: string | null;
}

export interface UpdateBackgroundInput {
  name?: string;
  brief?: string;
  detailedDescription?: string;
  promptFragments?: string;
  lightingMood?: string;
  colorPaletteJson?: string | null;
  referenceMediaId?: string | null;
}

type BackgroundRowWithCount = BackgroundRow & {
  elements_count?: number;
};

function mapBackgroundRow(row: BackgroundRowWithCount): BackgroundRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    brief: row.brief,
    detailedDescription: row.detailed_description,
    promptFragments: row.prompt_fragments,
    lightingMood: row.lighting_mood,
    colorPaletteJson: row.color_palette_json,
    referenceMediaId: row.reference_media_id,
    elementsCount: row.elements_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const BACKGROUND_SELECT = `
  SELECT
    b.*,
    (SELECT COUNT(*) FROM background_elements e WHERE e.background_id = b.id) AS elements_count
  FROM backgrounds b
`;

export function listBackgroundsByProject(
  db: DatabaseSync,
  projectId: string,
): BackgroundRecord[] {
  const rows = db
    .prepare(`${BACKGROUND_SELECT} WHERE b.project_id = ? ORDER BY b.created_at DESC`)
    .all(projectId) as unknown as BackgroundRowWithCount[];
  return rows.map(mapBackgroundRow);
}

export function getBackgroundById(
  db: DatabaseSync,
  id: string,
): BackgroundRecord | null {
  const row = db
    .prepare(`${BACKGROUND_SELECT} WHERE b.id = ?`)
    .get(id) as unknown as BackgroundRowWithCount | undefined;
  return row ? mapBackgroundRow(row) : null;
}

export function createBackground(
  db: DatabaseSync,
  input: CreateBackgroundInput,
): BackgroundRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO backgrounds (
      id, project_id, name, brief, detailed_description, prompt_fragments,
      lighting_mood, color_palette_json, reference_media_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.name.trim(),
    input.brief?.trim() ?? "",
    input.detailedDescription?.trim() ?? "",
    input.promptFragments?.trim() ?? "",
    input.lightingMood?.trim() ?? "",
    input.colorPaletteJson ?? null,
    input.referenceMediaId ?? null,
    now,
    now,
  );

  return getBackgroundById(db, id)!;
}

export function updateBackground(
  db: DatabaseSync,
  id: string,
  patch: UpdateBackgroundInput,
): BackgroundRecord | null {
  const existing = getBackgroundById(db, id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE backgrounds
     SET name = ?, brief = ?, detailed_description = ?, prompt_fragments = ?,
         lighting_mood = ?, color_palette_json = ?, reference_media_id = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.name !== undefined ? patch.name.trim() : existing.name,
    patch.brief !== undefined ? patch.brief.trim() : existing.brief,
    patch.detailedDescription !== undefined
      ? patch.detailedDescription.trim()
      : existing.detailedDescription,
    patch.promptFragments !== undefined
      ? patch.promptFragments.trim()
      : existing.promptFragments,
    patch.lightingMood !== undefined
      ? patch.lightingMood.trim()
      : existing.lightingMood,
    patch.colorPaletteJson !== undefined
      ? patch.colorPaletteJson
      : existing.colorPaletteJson,
    patch.referenceMediaId !== undefined
      ? patch.referenceMediaId
      : existing.referenceMediaId,
    now,
    id,
  );

  return getBackgroundById(db, id);
}

export function deleteBackground(db: DatabaseSync, id: string): boolean {
  const res = db.prepare("DELETE FROM backgrounds WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
