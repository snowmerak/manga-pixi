import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearFinishedJobs,
  createJob,
  createProject,
  createProvider,
  deleteJob,
  deleteProject,
  deleteProvider,
  getDefaultProvider,
  getJobById,
  getMediaAssetById,
  getProjectById,
  getProviderById,
  insertMediaAsset,
  listActiveJobs,
  listJobs,
  listProjects,
  listProviders,
  openDatabase,
  SCHEMA_VERSION,
  toPublicProvider,
  updateJob,
  updateProject,
  updateProvider,
} from "@/lib/db";

describe("SQLite database & repositories", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("initializes schema v2, enables foreign keys, and seeds default Gemini provider with gemini-4-hydrogen", () => {
    const db = openDatabase(":memory:");
    try {
      const fk = db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number };
      expect(fk.foreign_keys).toBe(1);

      const ver = db.prepare("PRAGMA user_version").get() as { user_version: number };
      expect(ver.user_version).toBe(SCHEMA_VERSION);

      const providers = listProviders(db);
      expect(providers).toHaveLength(1);
      expect(providers[0]).toMatchObject({
        id: "default-gemini",
        name: "Google Gemini",
        kind: "gemini",
        apiKeyEnv: "GEMINI_API_KEY",
        defaultModel: "gemini-3.8-flash",
        isDefault: true,
      });
      expect(providers[0].models.some((m) => m.id === "gemini-4-hydrogen")).toBe(
        true,
      );
    } finally {
      db.close();
    }
  });

  it("supports generation_jobs repository CRUD and clearFinishedJobs", () => {
    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, { title: "잡 테스트", mode: "manga" });
      const j1 = createJob(db, {
        projectId: project.id,
        kind: "llm-expand-background",
        title: "배경 서술",
        targetType: "background",
        targetId: "bg-1",
      });
      const j2 = createJob(db, {
        projectId: project.id,
        kind: "pixai-generate-asset",
        title: "PixAI 생성",
        targetType: "background",
        targetId: "bg-1",
      });

      expect(listActiveJobs(db)).toHaveLength(2);
      updateJob(db, j1.id, {
        status: "completed",
        stage: "완료",
        result: { summary: "done" },
      });
      expect(getJobById(db, j1.id)?.result).toEqual({ summary: "done" });
      expect(listActiveJobs(db)).toHaveLength(1);

      expect(clearFinishedJobs(db, project.id)).toBe(1);
      expect(listJobs(db, { projectId: project.id })).toHaveLength(1);
      expect(deleteJob(db, j2.id)).toBe(true);
    } finally {
      db.close();
    }
  });

  it("manages provider CRUD, single-default invariant, and masks stored secrets", () => {
    vi.stubEnv("GEMINI_API_KEY", "secret-gemini-env-value");
    const db = openDatabase(":memory:");
    try {
      const defaultPub = toPublicProvider(getDefaultProvider(db)!);
      expect(defaultPub.hasApiKey).toBe(true);
      expect(defaultPub.apiKeySource).toBe("env");
      expect(defaultPub.apiKeyHint).toBe("GEMINI_API_KEY (env)");
      expect(JSON.stringify(defaultPub)).not.toContain("secret-gemini-env-value");

      const created = createProvider(db, {
        name: "OpenAI Custom",
        kind: "openai-compatible",
        baseUrl: "https://api.openai.com/v1///",
        apiKey: "sk-test-secret-9876",
        defaultModel: "gpt-4.1",
        isDefault: true,
      });

      expect(created.baseUrl).toBe("https://api.openai.com/v1");
      expect(created.isDefault).toBe(true);
      expect(getProviderById(db, "default-gemini")?.isDefault).toBe(false);

      const createdPub = toPublicProvider(created);
      expect(createdPub.hasApiKey).toBe(true);
      expect(createdPub.apiKeySource).toBe("stored");
      expect(createdPub.apiKeyHint).toBe("...9876");
      expect(JSON.stringify(createdPub)).not.toContain("sk-test-secret-9876");

      const updated = updateProvider(db, created.id, { defaultModel: "gpt-4.1-mini" });
      expect(updated?.defaultModel).toBe("gpt-4.1-mini");

      expect(deleteProvider(db, created.id)).toBe(true);
      expect(getDefaultProvider(db)?.id).toBe("default-gemini");
    } finally {
      db.close();
    }
  });

  it("manages project CRUD with counts and cascade deletes child assets", () => {
    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, {
        title: "테스트 만화",
        mode: "manga",
        synopsis: "옥상 대화 씬",
        styleNotes: "흑백 톤",
      });

      expect(project.mode).toBe("manga");
      expect(project.counts).toEqual({
        backgrounds: 0,
        backgroundElements: 0,
        characters: 0,
        illustrations: 0,
        mangaPages: 0,
      });

      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO backgrounds (id, project_id, name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run("bg-1", project.id, "학교 옥상", now, now);

      const fetched = getProjectById(db, project.id);
      expect(fetched?.counts?.backgrounds).toBe(1);

      const updated = updateProject(db, project.id, { title: "수정된 만화" });
      expect(updated?.title).toBe("수정된 만화");
      expect(listProjects(db)).toHaveLength(1);

      expect(deleteProject(db, project.id)).toBe(true);
      const bgRow = db.prepare("SELECT * FROM backgrounds WHERE id = ?").get("bg-1");
      expect(bgRow).toBeUndefined();

      insertMediaAsset(db, {
        id: "m-1",
        filePath: "m-1.png",
        mimeType: "image/png",
        byteSize: 128,
        source: "upload",
      });
      expect(getMediaAssetById(db, "m-1")?.mimeType).toBe("image/png");
    } finally {
      db.close();
    }
  });

  it("persists pixaiStyle, pixaiLoras, and styleReferenceMediaId on schema v4", () => {
    const db = openDatabase(":memory:");
    try {
      const ver = db.prepare("PRAGMA user_version").get() as { user_version: number };
      expect(ver.user_version).toBe(4);
      expect(SCHEMA_VERSION).toBe(4);

      const anchor = insertMediaAsset(db, {
        id: "anchor-1",
        filePath: "anchor-1.png",
        mimeType: "image/png",
        byteSize: 256,
        source: "pixai",
      });

      const created = createProject(db, {
        title: "화풍 고정 프로젝트",
        mode: "manga",
        pixaiStyle: { type: "preset", key: "moe-pastel" },
        pixaiLoras: [
          {
            modelId: "2057654211920869638",
            parentModelId: "1783172360606625033",
            title: "Cinematic Lighting",
            weight: 0.75,
            triggerWords: "cinematic lighting",
          },
        ],
        styleReferenceMediaId: anchor.id,
      });

      expect(created.pixaiStyle).toEqual({ type: "preset", key: "moe-pastel" });
      expect(created.pixaiLoras).toHaveLength(1);
      expect(created.pixaiLoras[0]?.modelId).toBe("2057654211920869638");
      expect(created.styleReferenceMediaId).toBe("anchor-1");

      const updated = updateProject(db, created.id, {
        pixaiStyle: { type: "custom", custom: "soft cel anime style" },
        pixaiLoras: [],
        styleReferenceMediaId: null,
      });
      expect(updated?.pixaiStyle).toEqual({
        type: "custom",
        custom: "soft cel anime style",
      });
      expect(updated?.pixaiLoras).toEqual([]);
      expect(updated?.styleReferenceMediaId).toBeNull();
    } finally {
      db.close();
    }
  });
});
