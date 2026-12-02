import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { PIXAI_MODELS } from "@/lib/pixai/types";

export const PROJECT_MODES = ["illustration", "manga"] as const;
export type ProjectMode = (typeof PROJECT_MODES)[number];

export interface ProjectRow {
  id: string;
  title: string;
  mode: ProjectMode;
  synopsis: string;
  style_notes: string;
  pixai_model_version_id: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectCounts {
  backgrounds: number;
  backgroundElements: number;
  characters: number;
  illustrations: number;
  mangaPages: number;
}

export interface ProjectRecord {
  id: string;
  title: string;
  mode: ProjectMode;
  synopsis: string;
  styleNotes: string;
  pixaiModelVersionId: string;
  createdAt: string;
  updatedAt: string;
  counts?: ProjectCounts;
}

export interface CreateProjectInput {
  id?: string;
  title: string;
  mode: ProjectMode;
  synopsis?: string;
  styleNotes?: string;
  pixaiModelVersionId?: string;
}

export interface UpdateProjectInput {
  title?: string;
  mode?: ProjectMode;
  synopsis?: string;
  styleNotes?: string;
  pixaiModelVersionId?: string;
}

type ProjectRowWithCounts = ProjectRow & {
  backgrounds_count?: number;
  elements_count?: number;
  characters_count?: number;
  illustrations_count?: number;
  pages_count?: number;
};

function mapProjectRow(row: ProjectRowWithCounts): ProjectRecord {
  const hasCounts = typeof row.backgrounds_count === "number";
  return {
    id: row.id,
    title: row.title,
    mode: row.mode,
    synopsis: row.synopsis,
    styleNotes: row.style_notes,
    pixaiModelVersionId: row.pixai_model_version_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(hasCounts
      ? {
          counts: {
            backgrounds: row.backgrounds_count ?? 0,
            backgroundElements: row.elements_count ?? 0,
            characters: row.characters_count ?? 0,
            illustrations: row.illustrations_count ?? 0,
            mangaPages: row.pages_count ?? 0,
          },
        }
      : {}),
  };
}

const PROJECT_WITH_COUNTS_SELECT = `
  SELECT
    p.*,
    (SELECT COUNT(*) FROM backgrounds b WHERE b.project_id = p.id) AS backgrounds_count,
    (SELECT COUNT(*) FROM background_elements e WHERE e.project_id = p.id) AS elements_count,
    (SELECT COUNT(*) FROM characters c WHERE c.project_id = p.id) AS characters_count,
    (SELECT COUNT(*) FROM illustrations i WHERE i.project_id = p.id) AS illustrations_count,
    (SELECT COUNT(*) FROM manga_pages mp WHERE mp.project_id = p.id) AS pages_count
  FROM projects p
`;

export function listProjects(db: DatabaseSync): ProjectRecord[] {
  const rows = db
    .prepare(`${PROJECT_WITH_COUNTS_SELECT} ORDER BY p.updated_at DESC`)
    .all() as unknown as ProjectRowWithCounts[];
  return rows.map(mapProjectRow);
}

export function getProjectById(
  db: DatabaseSync,
  id: string,
): ProjectRecord | null {
  const row = db
    .prepare(`${PROJECT_WITH_COUNTS_SELECT} WHERE p.id = ?`)
    .get(id) as unknown as ProjectRowWithCounts | undefined;
  return row ? mapProjectRow(row) : null;
}

export function createProject(
  db: DatabaseSync,
  input: CreateProjectInput,
): ProjectRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO projects (
      id, title, mode, synopsis, style_notes, pixai_model_version_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.title.trim(),
    input.mode,
    input.synopsis?.trim() ?? "",
    input.styleNotes?.trim() ?? "",
    input.pixaiModelVersionId?.trim() || PIXAI_MODELS.TSUBAKI_3,
    now,
    now,
  );

  return getProjectById(db, id)!;
}

export function updateProject(
  db: DatabaseSync,
  id: string,
  patch: UpdateProjectInput,
): ProjectRecord | null {
  const existing = getProjectById(db, id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE projects
     SET title = ?, mode = ?, synopsis = ?, style_notes = ?, pixai_model_version_id = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.title !== undefined ? patch.title.trim() : existing.title,
    patch.mode ?? existing.mode,
    patch.synopsis !== undefined ? patch.synopsis.trim() : existing.synopsis,
    patch.styleNotes !== undefined ? patch.styleNotes.trim() : existing.styleNotes,
    patch.pixaiModelVersionId !== undefined
      ? patch.pixaiModelVersionId.trim()
      : existing.pixaiModelVersionId,
    now,
    id,
  );

  return getProjectById(db, id);
}

export function deleteProject(db: DatabaseSync, id: string): boolean {
  const res = db.prepare("DELETE FROM projects WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
