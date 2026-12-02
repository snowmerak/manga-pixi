import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openDatabase } from "@/lib/db";
import { LocalMediaStore, MediaStorageError } from "@/lib/storage";

describe("LocalMediaStore", () => {
  let tmpDir: string;
  let db: DatabaseSync;
  let store: LocalMediaStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "manga-pixi-media-"));
    db = openDatabase(path.join(tmpDir, "test.sqlite"));
    store = new LocalMediaStore(db, path.join(tmpDir, "media"));
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("saves, reads, and deletes image buffers with MIME validation", () => {
    const saved = store.saveBuffer({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      mimeType: "image/png; charset=binary",
      source: "upload",
    });

    expect(saved.mimeType).toBe("image/png");
    expect(saved.filePath.endsWith(".png")).toBe(true);

    const read = store.readFile(saved.id);
    expect(read?.buffer).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    expect(() =>
      store.saveBuffer({
        buffer: Buffer.from("hello"),
        mimeType: "text/plain",
        source: "upload",
      }),
    ).toThrow(MediaStorageError);

    expect(store.deleteMedia(saved.id)).toBe(true);
    expect(store.readFile(saved.id)).toBeNull();
  });

  it("downloads and persists remote images from URL", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
        status: 200,
        headers: { "Content-Type": "image/jpeg" },
      }),
    );

    const asset = await store.downloadAndSaveFromUrl(
      "https://images-ng.pixai.art/images/orig/sample.jpg",
      {
        source: "pixai",
        pixaiMediaId: "pix-123",
        pixaiTaskId: "task-456",
        fetchImpl: fetchMock,
      },
    );

    expect(asset.mimeType).toBe("image/jpeg");
    expect(asset.pixaiMediaId).toBe("pix-123");
    expect(asset.pixaiTaskId).toBe("task-456");
    expect(store.readFile(asset.id)?.buffer).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  });

  it("reuses existing pixaiMediaId and uploads to PixAI when missing or forceReupload=true", async () => {
    const existing = store.saveBuffer({
      buffer: Buffer.from([1, 2, 3]),
      mimeType: "image/png",
      source: "pixai",
      pixaiMediaId: "cached-pix-id",
    });

    const uploadImage = vi
      .fn()
      .mockResolvedValueOnce({ id: "reuploaded-pix-id", type: "IMAGE" })
      .mockResolvedValueOnce({ id: "fresh-upload-id", type: "IMAGE" });

    const fakePixai = { uploadImage };

    await expect(store.ensurePixaiMediaId(existing.id, fakePixai)).resolves.toBe(
      "cached-pix-id",
    );
    expect(uploadImage).not.toHaveBeenCalled();

    await expect(
      store.ensurePixaiMediaId(existing.id, fakePixai, { forceReupload: true }),
    ).resolves.toBe("reuploaded-pix-id");
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(store.getAsset(existing.id)?.pixaiMediaId).toBe("reuploaded-pix-id");

    const localOnly = store.saveBuffer({
      buffer: Buffer.from([4, 5, 6]),
      mimeType: "image/webp",
      source: "upload",
    });

    await expect(store.ensurePixaiMediaId(localOnly.id, fakePixai)).resolves.toBe(
      "fresh-upload-id",
    );
    expect(uploadImage).toHaveBeenCalledTimes(2);
    expect(store.getAsset(localOnly.id)?.pixaiMediaId).toBe("fresh-upload-id");
  });
});
