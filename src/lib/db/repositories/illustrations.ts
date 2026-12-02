import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { normalizeStringRecord, parseStringRecord } from "../character-variations";

export const ILLUSTRATION_STATUSES = [
  "draft",
  "generating",
  "completed",
  "failed",
] as const;

export type IllustrationStatus = (typeof ILLUSTRATION_STATUSES)[number];

export interface IllustrationRow {
  id: string;
  project_id: string;
  title: string;
  background_id: string | null;
  character_ids_json: string;
  character_variations_json: string;
  element_ids_json: string;
  placement_notes: string;
  context_media_ids_json: string;
  compiled_prompt: string;
  negative_prompt: string;
  aspect_ratio: string;
  result_media_id: string | null;
  pixai_task_id: string | null;
  status: IllustrationStatus;
  created_at: string;
  updated_at: string;
}

export interface IllustrationRecord {
  id: string;
  projectId: string;
  title: string;
  backgroundId: string | null;
  characterIds: string[];
  characterVariations: Record<string, string>;
  elementIds: string[];
  placementNotes: string;
  contextMediaIds: string[];
  compiledPrompt: string;
  negativePrompt: string;
  aspectRatio: string;
  resultMediaId: string | null;
  pixaiTaskId: string | null;
  status: IllustrationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIllustrationInput {
  id?: string;
  projectId: string;
  title: string;
  backgroundId?: string | null;
  characterIds?: string[];
  characterVariations?: Record<string, string>;
  elementIds?: string[];
  placementNotes?: string;
  contextMediaIds?: string[];
  compiledPrompt?: string;
  negativePrompt?: string;
  aspectRatio?: string;
}

export interface UpdateIllustrationInput {
  title?: string;
  backgroundId?: string | null;
  characterIds?: string[];
  characterVariations?: Record<string, string>;
  elementIds?: string[];
  placementNotes?: string;
  contextMediaIds?: string[];
  compiledPrompt?: string;
  negativePrompt?: string;
  aspectRatio?: string;
  resultMediaId?: string | null;
  pixaiTaskId?: string | null;
  status?: IllustrationStatus;
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function mapIllustrationRow(row: IllustrationRow): IllustrationRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    backgroundId: row.background_id,
    characterIds: parseStringArray(row.character_ids_json),
    characterVariations: parseStringRecord(row.character_variations_json),
    elementIds: parseStringArray(row.element_ids_json),
    placementNotes: row.placement_notes,
    contextMediaIds: parseStringArray(row.context_media_ids_json),
    compiledPrompt: row.compiled_prompt,
    negativePrompt: row.negative_prompt,
    aspectRatio: row.aspect_ratio,
    resultMediaId: row.result_media_id,
    pixaiTaskId: row.pixai_task_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listIllustrationsByProject(
  db: DatabaseSync,
  projectId: string,
): IllustrationRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM illustrations WHERE project_id = ? ORDER BY created_at DESC",
    )
    .all(projectId) as unknown as IllustrationRow[];
  return rows.map(mapIllustrationRow);
}

export function getIllustrationById(
  db: DatabaseSync,
  id: string,
): IllustrationRecord | null {
  const row = db
    .prepare("SELECT * FROM illustrations WHERE id = ?")
    .get(id) as unknown as IllustrationRow | undefined;
  return row ? mapIllustrationRow(row) : null;
}

export function createIllustration(
  db: DatabaseSync,
  input: CreateIllustrationInput,
): IllustrationRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO illustrations (
      id, project_id, title, background_id, character_ids_json, character_variations_json,
      element_ids_json, placement_notes, context_media_ids_json, compiled_prompt,
      negative_prompt, aspect_ratio, result_media_id, pixai_task_id, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.title.trim(),
    input.backgroundId ?? null,
    JSON.stringify(input.characterIds ?? []),
    JSON.stringify(normalizeStringRecord(input.characterVariations)),
    JSON.stringify(input.elementIds ?? []),
    input.placementNotes?.trim() ?? "",
    JSON.stringify((input.contextMediaIds ?? []).slice(0, 3)),
    input.compiledPrompt?.trim() ?? "",
    input.negativePrompt?.trim() ??
      "lowres, worst quality, low quality, bad anatomy, watermark, signature",
    input.aspectRatio?.trim() || "3:4",
    null,
    null,
    "draft",
    now,
    now,
  );

  return getIllustrationById(db, id)!;
}

export function updateIllustration(
  db: DatabaseSync,
  id: string,
  patch: UpdateIllustrationInput,
): IllustrationRecord | null {
  const existing = getIllustrationById(db, id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE illustrations
     SET title = ?, background_id = ?, character_ids_json = ?, character_variations_json = ?,
         element_ids_json = ?, placement_notes = ?, context_media_ids_json = ?,
         compiled_prompt = ?, negative_prompt = ?, aspect_ratio = ?, result_media_id = ?,
         pixai_task_id = ?, status = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.title !== undefined ? patch.title.trim() : existing.title,
    patch.backgroundId !== undefined ? patch.backgroundId : existing.backgroundId,
    JSON.stringify(
      patch.characterIds !== undefined ? patch.characterIds : existing.characterIds,
    ),
    JSON.stringify(
      patch.characterVariations !== undefined
        ? normalizeStringRecord(patch.characterVariations)
        : existing.characterVariations,
    ),
    JSON.stringify(
      patch.elementIds !== undefined ? patch.elementIds : existing.elementIds,
    ),
    patch.placementNotes !== undefined
      ? patch.placementNotes.trim()
      : existing.placementNotes,
    JSON.stringify(
      (patch.contextMediaIds !== undefined
        ? patch.contextMediaIds
        : existing.contextMediaIds
      ).slice(0, 3),
    ),
    patch.compiledPrompt !== undefined
      ? patch.compiledPrompt.trim()
      : existing.compiledPrompt,
    patch.negativePrompt !== undefined
      ? patch.negativePrompt.trim()
      : existing.negativePrompt,
    patch.aspectRatio !== undefined ? patch.aspectRatio : existing.aspectRatio,
    patch.resultMediaId !== undefined ? patch.resultMediaId : existing.resultMediaId,
    patch.pixaiTaskId !== undefined ? patch.pixaiTaskId : existing.pixaiTaskId,
    patch.status ?? existing.status,
    now,
    id,
  );

  return getIllustrationById(db, id);
}

export function deleteIllustration(db: DatabaseSync, id: string): boolean {
  const res = db.prepare("DELETE FROM illustrations WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
