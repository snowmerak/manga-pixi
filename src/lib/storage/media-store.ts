import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

import {
  deleteMediaAssetRecord,
  getMediaAssetById,
  insertMediaAsset,
  updateMediaPixaiInfo,
  type MediaAssetRecord,
  type MediaSource,
} from "@/lib/db";
import type { PixaiClient } from "@/lib/pixai";

const MIME_TO_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const EXT_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export const SUPPORTED_IMAGE_MIME_TYPES = Object.keys(MIME_TO_EXT);

export class MediaStorageError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "MediaStorageError";
    this.code = code;
    this.status = status;
  }
}

export function normalizeImageMimeType(rawMimeType: string | null | undefined): string {
  return (rawMimeType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

function extensionForMime(mimeType: string): string {
  const normalized = normalizeImageMimeType(mimeType);
  const ext = MIME_TO_EXT[normalized];
  if (!ext) {
    throw new MediaStorageError(
      "UNSUPPORTED_MEDIA_TYPE",
      `Unsupported image MIME type "${mimeType}". Supported types: ${SUPPORTED_IMAGE_MIME_TYPES.join(", ")}.`,
      415,
    );
  }
  return ext;
}

function inferMimeFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const ext = path.extname(pathname);
    return EXT_TO_MIME[ext] ?? "";
  } catch {
    return "";
  }
}

export interface SaveMediaBufferInput {
  buffer: Buffer | Uint8Array;
  mimeType: string;
  source: MediaSource;
  width?: number | null;
  height?: number | null;
  pixaiMediaId?: string | null;
  pixaiTaskId?: string | null;
}

export interface DownloadMediaInput {
  source: MediaSource;
  pixaiMediaId?: string | null;
  pixaiTaskId?: string | null;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export class LocalMediaStore {
  private readonly db: DatabaseSync;
  private readonly mediaDir: string;

  constructor(db: DatabaseSync, mediaDir: string) {
    this.db = db;
    this.mediaDir = path.resolve(mediaDir);
    fs.mkdirSync(this.mediaDir, { recursive: true });
  }

  private resolveSafePath(relativeFilePath: string): string {
    const resolved = path.resolve(this.mediaDir, relativeFilePath);
    const rel = path.relative(this.mediaDir, resolved);
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new MediaStorageError(
        "INVALID_MEDIA_PATH",
        "Resolved media path escapes media directory.",
        400,
      );
    }
    return resolved;
  }

  saveBuffer(input: SaveMediaBufferInput): MediaAssetRecord {
    const normalizedMime = normalizeImageMimeType(input.mimeType);
    const ext = extensionForMime(normalizedMime);
    const buf = Buffer.isBuffer(input.buffer)
      ? input.buffer
      : Buffer.from(input.buffer);

    if (buf.byteLength === 0) {
      throw new MediaStorageError("EMPTY_MEDIA", "Image file cannot be empty.", 400);
    }

    const id = crypto.randomUUID();
    const relativeFilePath = `${id}${ext}`;
    const absPath = this.resolveSafePath(relativeFilePath);

    fs.writeFileSync(absPath, buf);

    try {
      return insertMediaAsset(this.db, {
        id,
        filePath: relativeFilePath,
        mimeType: normalizedMime,
        width: input.width ?? null,
        height: input.height ?? null,
        byteSize: buf.byteLength,
        source: input.source,
        pixaiMediaId: input.pixaiMediaId ?? null,
        pixaiTaskId: input.pixaiTaskId ?? null,
        pixaiUploadedAt: input.pixaiMediaId ? new Date().toISOString() : null,
      });
    } catch (error) {
      fs.rmSync(absPath, { force: true });
      throw error;
    }
  }

  async downloadAndSaveFromUrl(
    url: string,
    options: DownloadMediaInput,
  ): Promise<MediaAssetRecord> {
    const fetchFn = options.fetchImpl ?? globalThis.fetch;
    const response = await fetchFn(url, { signal: options.signal });
    if (!response.ok) {
      throw new MediaStorageError(
        "MEDIA_DOWNLOAD_FAILED",
        `Failed to download image from URL (HTTP ${response.status}).`,
        502,
      );
    }

    const headerMime = normalizeImageMimeType(response.headers.get("content-type"));
    const resolvedMime =
      MIME_TO_EXT[headerMime] !== undefined
        ? headerMime
        : inferMimeFromUrl(url) || headerMime;

    const arrayBuffer = await response.arrayBuffer();
    return this.saveBuffer({
      buffer: Buffer.from(arrayBuffer),
      mimeType: resolvedMime,
      source: options.source,
      pixaiMediaId: options.pixaiMediaId,
      pixaiTaskId: options.pixaiTaskId,
    });
  }

  getAsset(id: string): MediaAssetRecord | null {
    return getMediaAssetById(this.db, id);
  }

  readFile(id: string): { asset: MediaAssetRecord; buffer: Buffer } | null {
    const asset = getMediaAssetById(this.db, id);
    if (!asset) {
      return null;
    }
    const absPath = this.resolveSafePath(asset.filePath);
    if (!fs.existsSync(absPath)) {
      return null;
    }
    const buffer = fs.readFileSync(absPath);
    return { asset, buffer };
  }

  /**
   * Ensures a local media asset has a valid PixAI media ID for `contextImages` or inpaint calls.
   * Uploads the local file to PixAI when no `pixaiMediaId` is stored or when `forceReupload` is set.
   */
  async ensurePixaiMediaId(
    id: string,
    pixaiClient: Pick<PixaiClient, "uploadImage">,
    options?: {
      forceReupload?: boolean;
      isEphemeral?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<string> {
    const found = this.readFile(id);
    if (!found) {
      throw new MediaStorageError(
        "MEDIA_NOT_FOUND",
        `Local media asset "${id}" was not found.`,
        404,
      );
    }

    if (found.asset.pixaiMediaId && !options?.forceReupload) {
      return found.asset.pixaiMediaId;
    }

    const uploaded = await pixaiClient.uploadImage(found.buffer, found.asset.mimeType, {
      isEphemeral: options?.isEphemeral ?? true,
      signal: options?.signal,
    });

    updateMediaPixaiInfo(this.db, id, { pixaiMediaId: uploaded.id });
    return uploaded.id;
  }

  deleteMedia(id: string): boolean {
    const asset = getMediaAssetById(this.db, id);
    if (!asset) {
      return false;
    }

    const absPath = this.resolveSafePath(asset.filePath);
    const deleted = deleteMediaAssetRecord(this.db, id);
    fs.rmSync(absPath, { force: true });
    return deleted;
  }
}
