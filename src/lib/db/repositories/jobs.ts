import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const GENERATION_JOB_KINDS = [
  "llm-expand-background",
  "llm-extract-elements",
  "llm-expand-character",
  "llm-expand-character-variation",
  "pixai-generate-asset",
  "pixai-generate-character-variation",
  "pixai-quick-image",
  "llm-compile-illustration",
  "pixai-generate-illustration",
  "llm-plan-manga-page",
  "llm-compile-panel",
  "pixai-generate-panel",
  "pixai-inpaint-panel",
] as const;

export type GenerationJobKind = (typeof GENERATION_JOB_KINDS)[number];

export const GENERATION_JOB_STATUSES = [
  "queued",
  "running",
  "completed",
  "failed",
] as const;

export type GenerationJobStatus = (typeof GENERATION_JOB_STATUSES)[number];

export interface GenerationJobRow {
  id: string;
  project_id: string | null;
  kind: GenerationJobKind;
  title: string;
  target_type: string | null;
  target_id: string | null;
  status: GenerationJobStatus;
  stage: string;
  external_task_id: string | null;
  result_json: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface GenerationJobRecord {
  id: string;
  projectId: string | null;
  kind: GenerationJobKind;
  title: string;
  targetType: string | null;
  targetId: string | null;
  status: GenerationJobStatus;
  stage: string;
  externalTaskId: string | null;
  result: Record<string, unknown> | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface CreateJobInput {
  id?: string;
  projectId?: string | null;
  kind: GenerationJobKind;
  title: string;
  targetType?: string | null;
  targetId?: string | null;
  status?: GenerationJobStatus;
  stage?: string;
  externalTaskId?: string | null;
}

export interface UpdateJobInput {
  status?: GenerationJobStatus;
  stage?: string;
  externalTaskId?: string | null;
  result?: Record<string, unknown> | null;
  errorMessage?: string | null;
  completedAt?: string | null;
}

function parseResultJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function mapJobRow(row: GenerationJobRow): GenerationJobRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    kind: row.kind,
    title: row.title,
    targetType: row.target_type,
    targetId: row.target_id,
    status: row.status,
    stage: row.stage,
    externalTaskId: row.external_task_id,
    result: parseResultJson(row.result_json),
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

export function createJob(
  db: DatabaseSync,
  input: CreateJobInput,
): GenerationJobRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO generation_jobs (
      id, project_id, kind, title, target_type, target_id, status, stage,
      external_task_id, result_json, error_message, created_at, updated_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId ?? null,
    input.kind,
    input.title.trim(),
    input.targetType ?? null,
    input.targetId ?? null,
    input.status ?? "queued",
    input.stage ?? "대기열 등록됨",
    input.externalTaskId ?? null,
    null,
    null,
    now,
    now,
    null,
  );

  return getJobById(db, id)!;
}

export function getJobById(
  db: DatabaseSync,
  id: string,
): GenerationJobRecord | null {
  const row = db
    .prepare("SELECT * FROM generation_jobs WHERE id = ?")
    .get(id) as unknown as GenerationJobRow | undefined;
  return row ? mapJobRow(row) : null;
}

export function listJobs(
  db: DatabaseSync,
  options?: { projectId?: string; limit?: number },
): GenerationJobRecord[] {
  const limit = Math.max(1, Math.min(options?.limit ?? 50, 200));

  if (options?.projectId) {
    const rows = db
      .prepare(
        `SELECT * FROM generation_jobs
         WHERE project_id = ?
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(options.projectId, limit) as unknown as GenerationJobRow[];
    return rows.map(mapJobRow);
  }

  const rows = db
    .prepare(
      `SELECT * FROM generation_jobs
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .all(limit) as unknown as GenerationJobRow[];
  return rows.map(mapJobRow);
}

export function listActiveJobs(db: DatabaseSync): GenerationJobRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM generation_jobs
       WHERE status IN ('queued', 'running')
       ORDER BY created_at ASC`,
    )
    .all() as unknown as GenerationJobRow[];
  return rows.map(mapJobRow);
}

export function updateJob(
  db: DatabaseSync,
  id: string,
  patch: UpdateJobInput,
): GenerationJobRecord | null {
  const existing = getJobById(db, id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  const nextStatus = patch.status ?? existing.status;
  const nextCompletedAt =
    patch.completedAt !== undefined
      ? patch.completedAt
      : nextStatus === "completed" || nextStatus === "failed"
        ? existing.completedAt ?? now
        : existing.completedAt;

  db.prepare(
    `UPDATE generation_jobs
     SET status = ?, stage = ?, external_task_id = ?, result_json = ?,
         error_message = ?, updated_at = ?, completed_at = ?
     WHERE id = ?`,
  ).run(
    nextStatus,
    patch.stage !== undefined ? patch.stage : existing.stage,
    patch.externalTaskId !== undefined
      ? patch.externalTaskId
      : existing.externalTaskId,
    patch.result !== undefined
      ? patch.result
        ? JSON.stringify(patch.result)
        : null
      : existing.result
        ? JSON.stringify(existing.result)
        : null,
    patch.errorMessage !== undefined ? patch.errorMessage : existing.errorMessage,
    now,
    nextCompletedAt,
    id,
  );

  return getJobById(db, id);
}

export function deleteJob(db: DatabaseSync, id: string): boolean {
  const res = db.prepare("DELETE FROM generation_jobs WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function clearFinishedJobs(
  db: DatabaseSync,
  projectId?: string,
): number {
  if (projectId) {
    const res = db
      .prepare(
        `DELETE FROM generation_jobs
         WHERE project_id = ? AND status IN ('completed', 'failed')`,
      )
      .run(projectId);
    return Number(res.changes);
  }

  const res = db
    .prepare(
      `DELETE FROM generation_jobs
       WHERE status IN ('completed', 'failed')`,
    )
    .run();
  return Number(res.changes);
}
