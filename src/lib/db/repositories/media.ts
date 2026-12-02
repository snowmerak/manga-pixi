import type { DatabaseSync } from "node:sqlite";

export const MEDIA_SOURCES = ["pixai", "upload", "composite"] as const;
export type MediaSource = (typeof MEDIA_SOURCES)[number];

export interface MediaAssetRow {
  id: string;
  file_path: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  byte_size: number;
  source: MediaSource;
  pixai_media_id: string | null;
  pixai_task_id: string | null;
  pixai_uploaded_at: string | null;
  created_at: string;
}

export interface MediaAssetRecord {
  id: string;
  filePath: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  byteSize: number;
  source: MediaSource;
  pixaiMediaId: string | null;
  pixaiTaskId: string | null;
  pixaiUploadedAt: string | null;
  createdAt: string;
}

export interface InsertMediaAssetInput {
  id: string;
  filePath: string;
  mimeType: string;
  width?: number | null;
  height?: number | null;
  byteSize: number;
  source: MediaSource;
  pixaiMediaId?: string | null;
  pixaiTaskId?: string | null;
  pixaiUploadedAt?: string | null;
  createdAt?: string;
}

function mapMediaRow(row: MediaAssetRow): MediaAssetRecord {
  return {
    id: row.id,
    filePath: row.file_path,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
    byteSize: row.byte_size,
    source: row.source,
    pixaiMediaId: row.pixai_media_id,
    pixaiTaskId: row.pixai_task_id,
    pixaiUploadedAt: row.pixai_uploaded_at,
    createdAt: row.created_at,
  };
}

export function insertMediaAsset(
  db: DatabaseSync,
  input: InsertMediaAssetInput,
): MediaAssetRecord {
  const createdAt = input.createdAt ?? new Date().toISOString();
  db.prepare(
    `INSERT INTO media_assets (
      id, file_path, mime_type, width, height, byte_size, source, pixai_media_id, pixai_task_id, pixai_uploaded_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.filePath,
    input.mimeType,
    input.width ?? null,
    input.height ?? null,
    input.byteSize,
    input.source,
    input.pixaiMediaId ?? null,
    input.pixaiTaskId ?? null,
    input.pixaiUploadedAt ?? null,
    createdAt,
  );

  return getMediaAssetById(db, input.id)!;
}

export function getMediaAssetById(
  db: DatabaseSync,
  id: string,
): MediaAssetRecord | null {
  const row = db
    .prepare("SELECT * FROM media_assets WHERE id = ?")
    .get(id) as unknown as MediaAssetRow | undefined;
  return row ? mapMediaRow(row) : null;
}

export function getMediaAssetByPixaiTaskId(
  db: DatabaseSync,
  pixaiTaskId: string,
): MediaAssetRecord | null {
  const row = db
    .prepare("SELECT * FROM media_assets WHERE pixai_task_id = ? LIMIT 1")
    .get(pixaiTaskId) as unknown as MediaAssetRow | undefined;
  return row ? mapMediaRow(row) : null;
}

export function listMediaAssetsByIds(
  db: DatabaseSync,
  ids: string[],
): MediaAssetRecord[] {
  if (ids.length === 0) {
    return [];
  }
  const placeholders = ids.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT * FROM media_assets WHERE id IN (${placeholders})`)
    .all(...ids) as unknown as MediaAssetRow[];
  return rows.map(mapMediaRow);
}

export function updateMediaPixaiInfo(
  db: DatabaseSync,
  id: string,
  info: { pixaiMediaId: string; pixaiUploadedAt?: string },
): MediaAssetRecord | null {
  const uploadedAt = info.pixaiUploadedAt ?? new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE media_assets
       SET pixai_media_id = ?, pixai_uploaded_at = ?
       WHERE id = ?`,
    )
    .run(info.pixaiMediaId, uploadedAt, id);

  if (Number(res.changes) === 0) {
    return null;
  }
  return getMediaAssetById(db, id);
}

export function deleteMediaAssetRecord(db: DatabaseSync, id: string): boolean {
  const res = db.prepare("DELETE FROM media_assets WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
