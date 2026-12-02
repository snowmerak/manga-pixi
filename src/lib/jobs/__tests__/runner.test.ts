import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createBackground,
  createCharacter,
  createCharacterVariation,
  createIllustration,
  createJob,
  createMangaPage,
  createProject,
  getBackgroundById,
  getCharacterById,
  getCharacterVariationById,
  getIllustrationById,
  getJobById,
  getMangaPageById,
  getMangaPanelById,
  listElementsByProject,
  openDatabase,
  updateMangaPanel,
} from "@/lib/db";
import { GenerationJobRunner, JobValidationError } from "@/lib/jobs";
import { LlmService } from "@/lib/llm";
import { PixaiClient } from "@/lib/pixai";
import { LocalMediaStore } from "@/lib/storage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("GenerationJobRunner", () => {
  let tmpDir: string;
  let db: DatabaseSync;
  let mediaStore: LocalMediaStore;

  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "test-gem-key");
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "manga-pixi-jobs-"));
    db = openDatabase(path.join(tmpDir, "test.sqlite"));
    mediaStore = new LocalMediaStore(db, path.join(tmpDir, "media"));
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it("validates enqueue targets synchronously and executes LLM background/element/character jobs asynchronously", async () => {
    const project = createProject(db, { title: "비동기 테스트", mode: "manga" });
    const bg = createBackground(db, { projectId: project.id, name: "다락방" });
    const ch = createCharacter(db, { projectId: project.id, name: "하린" });

    const llmFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detailedDescription: "나무 천장과 둥근 창이 있는 다락방",
                      promptFragments: "wooden attic, round window",
                      lightingMood: "soft evening glow",
                      suggestedElements: [
                        {
                          category: "wallpaper",
                          name: "줄무늬 벽지",
                          detailedDescription: "빛바랜 줄무늬 벽지",
                          promptFragments: "faded striped wallpaper",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      elements: [
                        {
                          category: "prop",
                          name: "황동 램프",
                          detailedDescription: "책상 위 스탠드",
                          promptFragments: "brass desk lamp",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detailedDescription: "은발 단발의 소녀",
                      promptFragments: "1girl, silver bob hair",
                      sheetPrompt: "turnaround sheet, 1girl, silver bob hair",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );

    const runner = new GenerationJobRunner({
      db,
      mediaStore,
      llmService: new LlmService(db, llmFetch),
      pixaiClientFactory: () => new PixaiClient({ apiKey: "test-pixai" }),
      pollIntervalMs: 1500,
    });

    expect(() =>
      runner.enqueue({
        kind: "llm-expand-background",
        projectId: project.id,
        backgroundId: "missing-bg",
      }),
    ).toThrow(JobValidationError);

    const bgJob = runner.enqueue({
      kind: "llm-expand-background",
      projectId: project.id,
      backgroundId: bg.id,
    });
    expect(bgJob.status).toBe("queued");

    const elJob = runner.enqueue({
      kind: "llm-extract-elements",
      projectId: project.id,
      backgroundId: bg.id,
    });
    const chJob = runner.enqueue({
      kind: "llm-expand-character",
      projectId: project.id,
      characterId: ch.id,
    });

    await runner.waitForIdle();

    expect(getJobById(db, bgJob.id)?.status).toBe("completed");
    expect(getBackgroundById(db, bg.id)?.promptFragments).toBe(
      "wooden attic, round window",
    );

    expect(getJobById(db, elJob.id)?.status).toBe("completed");
    expect(listElementsByProject(db, project.id)).toHaveLength(1);
    expect(listElementsByProject(db, project.id)[0]?.name).toBe("황동 램프");

    const doneCharJob = getJobById(db, chJob.id);
    expect(doneCharJob?.status).toBe("completed");
    expect(doneCharJob?.result?.sheetPrompt).toBe(
      "turnaround sheet, 1girl, silver bob hair",
    );
    expect(getCharacterById(db, ch.id)?.promptFragments).toBe(
      "1girl, silver bob hair",
    );
  });

  it("runs PixAI asset and quick-image jobs asynchronously, persists local media, and handles failures", async () => {
    const project = createProject(db, { title: "PixAI 잡", mode: "illustration" });
    const bg = createBackground(db, {
      projectId: project.id,
      name: "옥상",
      promptFragments: "school rooftop, chain-link fence",
    });

    const pixaiFetch = vi
      .fn<typeof fetch>()
      // 1) createImage for bg
      .mockResolvedValueOnce(
        jsonResponse({
          id: "pix-task-1",
          status: "completed",
          paidQuota: 100,
          createdAt: "2026-12-02T00:00:00.000Z",
          updatedAt: "2026-12-02T00:00:01.000Z",
          outputs: {
            mediaIds: ["pix-media-1"],
            mediaUrls: ["https://images-ng.pixai.art/images/orig/bg.png"],
          },
        }),
      )
      // 2) createImage for quick test (fails)
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "INSUFFICIENT_BALANCE", status: 403, message: "Not enough credits" },
          403,
        ),
      );

    // Download mock via global fetch for LocalMediaStore
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );

    try {
      const runner = new GenerationJobRunner({
        db,
        mediaStore,
        llmService: new LlmService(db),
        pixaiClientFactory: () =>
          new PixaiClient({ apiKey: "test-pixai", fetch: pixaiFetch }),
      });

      const okJob = runner.enqueue({
        kind: "pixai-generate-asset",
        projectId: project.id,
        targetType: "background",
        targetId: bg.id,
      });

      const failJob = runner.enqueue({
        kind: "pixai-quick-image",
        prompt: "1girl, test",
      });

      await runner.waitForIdle();

      const completed = getJobById(db, okJob.id);
      expect(completed?.status).toBe("completed");
      expect(typeof completed?.result?.mediaUrl).toBe("string");
      expect(getBackgroundById(db, bg.id)?.referenceMediaId).toBe(
        completed?.result?.mediaId,
      );

      const failed = getJobById(db, failJob.id);
      expect(failed?.status).toBe("failed");
      expect(failed?.errorMessage).toContain("Not enough credits");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("reconciles orphaned jobs by resuming PixAI tasks and failing interrupted LLM jobs", async () => {
    const project = createProject(db, { title: "복구 테스트", mode: "manga" });
    const bg = createBackground(db, { projectId: project.id, name: "교실" });

    const orphanedLlm = createJob(db, {
      projectId: project.id,
      kind: "llm-expand-background",
      title: "중단된 LLM",
      targetType: "background",
      targetId: bg.id,
      status: "running",
    });

    const orphanedPixai = createJob(db, {
      projectId: project.id,
      kind: "pixai-generate-asset",
      title: "재연결 PixAI",
      targetType: "background",
      targetId: bg.id,
      status: "running",
      externalTaskId: "pix-resume-1",
    });

    const pixaiFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        id: "pix-resume-1",
        status: "completed",
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:01.000Z",
        outputs: {
          mediaIds: ["pix-media-resume"],
          mediaUrls: ["https://images-ng.pixai.art/images/orig/classroom.png"],
        },
      }),
    );

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );

    try {
      const runner = new GenerationJobRunner({
        db,
        mediaStore,
        llmService: new LlmService(db),
        pixaiClientFactory: () =>
          new PixaiClient({ apiKey: "test-pixai", fetch: pixaiFetch }),
      });

      runner.reconcileOrphanedJobs();
      await runner.waitForIdle();

      expect(getJobById(db, orphanedLlm.id)?.status).toBe("failed");
      expect(getJobById(db, orphanedPixai.id)?.status).toBe("completed");
      expect(getBackgroundById(db, bg.id)?.referenceMediaId).toBeTruthy();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("runs Phase 3 illustration compile + generate and Phase 4 manga page planning + panel generate + inpaint edit", async () => {
    const project = createProject(db, {
      title: "만화/삽화 잡 테스트",
      mode: "manga",
      styleNotes: "clean manga lineart",
    });
    const bg = createBackground(db, {
      projectId: project.id,
      name: "비 오는 골목",
      promptFragments: "rainy night alleyway",
    });
    const ch = createCharacter(db, {
      projectId: project.id,
      name: "소라",
      promptFragments: "1girl, yellow raincoat",
    });

    const bgAsset = mediaStore.saveBuffer({
      buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      mimeType: "image/png",
      source: "upload",
    });
    const chAsset = mediaStore.saveBuffer({
      buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      mimeType: "image/png",
      source: "upload",
    });
    // Pre-mark reference media with pixaiMediaId so context upload skips upload-url
    db.prepare("UPDATE backgrounds SET reference_media_id = ? WHERE id = ?").run(
      bgAsset.id,
      bg.id,
    );
    db.prepare("UPDATE characters SET sheet_media_id = ? WHERE id = ?").run(
      chAsset.id,
      ch.id,
    );
    db.prepare("UPDATE media_assets SET pixai_media_id = ? WHERE id = ?").run(
      "pix-ref-bg",
      bgAsset.id,
    );
    db.prepare("UPDATE media_assets SET pixai_media_id = ? WHERE id = ?").run(
      "pix-ref-ch",
      chAsset.id,
    );

    const illustration = createIllustration(db, {
      projectId: project.id,
      title: "우산 속 대화",
      backgroundId: bg.id,
      characterIds: [ch.id],
      placementNotes: "소라가 골목 가로등 아래 서 있음",
      aspectRatio: "16:9",
    });

    const page = createMangaPage(db, {
      projectId: project.id,
      title: "1페이지",
      layoutTemplate: "3-vertical-webtoon",
    });
    expect(page.panels).toHaveLength(3);

    const llmFetch = vi
      .fn<typeof fetch>()
      // 1) llm-compile-illustration
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      compiledPrompt: "Image 1 girl in yellow raincoat under streetlight in Image 2 rainy alley",
                      negativePrompt: "lowres, bad anatomy",
                      compositionSummary: "가로등 아래 전신 구도",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      )
      // 2) llm-plan-manga-page
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      panels: [
                        {
                          panelIndex: 0,
                          sceneDescription: "골목 입구 롱 샷",
                          cameraAngle: "wide shot",
                          characterIds: [ch.id],
                          elementIds: [],
                          dialogue: [{ speaker: "소라", text: "여기야!", style: "shout" }],
                          compiledPrompt: "wide shot rainy alley girl",
                          negativePrompt: "lowres",
                        },
                        {
                          panelIndex: 1,
                          sceneDescription: "소라 미디엄 샷",
                          cameraAngle: "medium shot",
                          characterIds: [ch.id],
                          elementIds: [],
                          dialogue: [],
                          compiledPrompt: "medium shot girl smiling",
                          negativePrompt: "lowres",
                        },
                        {
                          panelIndex: 2,
                          sceneDescription: "클로즈업",
                          cameraAngle: "close-up",
                          characterIds: [ch.id],
                          elementIds: [],
                          dialogue: [{ speaker: "나레이션", text: "비가 그쳤다.", style: "narration" }],
                          compiledPrompt: "close-up yellow raincoat",
                          negativePrompt: "lowres",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );

    let uploadCounter = 0;
    let inpaintRequestBody: Record<string, unknown> | null = null;
    const pixaiFetch = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/media/image/upload-url")) {
        uploadCounter += 1;
        return jsonResponse({
          uploadUrl: `https://upload.mock/slot-${uploadCounter}`,
          externalId: `ext-${uploadCounter}`,
        });
      }
      if (url.startsWith("https://upload.mock/")) {
        return new Response("", { status: 200 });
      }
      if (url.includes("/media/image/register")) {
        const parsed = init?.body ? JSON.parse(String(init.body)) : {};
        return jsonResponse({
          id: `pix-up-${parsed.externalId}`,
          urls: [{ variant: "PUBLIC", url: "https://images-ng.pixai.art/images/orig/up.png" }],
        });
      }
      if (url.includes("/media/batch")) {
        return jsonResponse([
          {
            id: "pix-inpaint-out-media",
            urls: [
              {
                variant: "PUBLIC",
                url: "https://images-ng.pixai.art/images/orig/inpainted.png",
              },
            ],
          },
        ]);
      }
      if (url.includes("/inpaint")) {
        inpaintRequestBody = init?.body
          ? (JSON.parse(String(init.body)) as Record<string, unknown>)
          : null;
        return jsonResponse({
          id: "pix-inpaint-task-1",
          status: "completed",
          createdAt: "2026-12-02T00:00:00.000Z",
          updatedAt: "2026-12-02T00:00:01.000Z",
          // Simulate PixAI inpaint returning mediaIds without mediaUrls so batchGetMedia fallback is exercised
          outputs: {
            mediaIds: ["pix-inpaint-out-media"],
          },
        });
      }
      // createImage for illustration or panel
      const parsed = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      const isIll = String(parsed.prompt ?? "").includes("Image 1 girl");
      return jsonResponse({
        id: isIll ? "pix-ill-task-1" : "pix-panel-task-1",
        status: "completed",
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:01.000Z",
        outputs: {
          mediaIds: [isIll ? "pix-ill-media-1" : "pix-panel-media-1"],
          mediaUrls: [
            isIll
              ? "https://images-ng.pixai.art/images/orig/ill.png"
              : "https://images-ng.pixai.art/images/orig/panel.png",
          ],
        },
      });
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
    );

    try {
      const runner = new GenerationJobRunner({
        db,
        mediaStore,
        llmService: new LlmService(db, llmFetch),
        pixaiClientFactory: () =>
          new PixaiClient({ apiKey: "test-pixai", fetch: pixaiFetch }),
      });

      // Step 1: Compile illustration + plan manga page
      const compileIllJob = runner.enqueue({
        kind: "llm-compile-illustration",
        projectId: project.id,
        illustrationId: illustration.id,
      });
      const planPageJob = runner.enqueue({
        kind: "llm-plan-manga-page",
        projectId: project.id,
        pageId: page.id,
        plotBrief: "비 오는 골목에서 소라를 만난다",
        backgroundId: bg.id,
        characterIds: [ch.id],
      });
      await runner.waitForIdle();

      expect(getJobById(db, compileIllJob.id)?.status).toBe("completed");
      const compiledIll = getIllustrationById(db, illustration.id);
      expect(compiledIll?.compiledPrompt).toContain("Image 1");
      expect(compiledIll?.contextMediaIds).toEqual([chAsset.id, bgAsset.id]);

      expect(getJobById(db, planPageJob.id)?.status).toBe("completed");
      const plannedPage = getMangaPageById(db, page.id);
      expect(plannedPage?.panels[0]?.sceneDescription).toBe("골목 입구 롱 샷");
      expect(plannedPage?.panels[0]?.dialogue[0]?.style).toBe("shout");
      expect(plannedPage?.panels[2]?.dialogue[0]?.style).toBe("narration");

      // Step 2: Generate illustration + first panel images
      const firstPanel = plannedPage!.panels[0]!;
      const genIllJob = runner.enqueue({
        kind: "pixai-generate-illustration",
        projectId: project.id,
        illustrationId: illustration.id,
      });
      const genPanelJob = runner.enqueue({
        kind: "pixai-generate-panel",
        projectId: project.id,
        pageId: page.id,
        panelId: firstPanel.id,
      });
      await runner.waitForIdle();

      expect(getJobById(db, genIllJob.id)?.status).toBe("completed");
      expect(getIllustrationById(db, illustration.id)?.status).toBe("completed");
      expect(getIllustrationById(db, illustration.id)?.resultMediaId).toBeTruthy();

      expect(getJobById(db, genPanelJob.id)?.status).toBe("completed");
      const generatedPanel = getMangaPanelById(db, firstPanel.id);
      expect(generatedPanel?.status).toBe("completed");
      expect(generatedPanel?.resultMediaId).toBeTruthy();
      const originalResultMediaId = generatedPanel!.resultMediaId!;

      // Step 3: Inpaint panel edit with mask + masked image + float strength rounding + batchGetMedia fallback
      const maskAsset = mediaStore.saveBuffer({
        buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        mimeType: "image/png",
        source: "upload",
      });
      const maskedImgAsset = mediaStore.saveBuffer({
        buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        mimeType: "image/png",
        source: "upload",
      });

      const inpaintJob = runner.enqueue({
        kind: "pixai-inpaint-panel",
        projectId: project.id,
        pageId: page.id,
        panelId: firstPanel.id,
        baseMediaId: originalResultMediaId,
        fillType: "inpaint",
        prompt: "smiling expression, blue eyes",
        strength: 0.726,
        maskMediaId: maskAsset.id,
        maskedImageMediaId: maskedImgAsset.id,
      });
      await runner.waitForIdle();

      const doneInpaint = getJobById(db, inpaintJob.id);
      expect(doneInpaint?.status).toBe("completed");
      expect(inpaintRequestBody).toMatchObject({
        modelPreset: "v1",
        fillType: "inpaint",
        prompt: "smiling expression, blue eyes",
        strength: 0.73,
        promptHelper: "disable",
      });
      expect(typeof (inpaintRequestBody as Record<string, unknown> | null)?.baseImageMediaId).toBe("string");
      expect(typeof (inpaintRequestBody as Record<string, unknown> | null)?.maskMediaId).toBe("string");
      expect(typeof (inpaintRequestBody as Record<string, unknown> | null)?.maskedImageMediaId).toBe("string");

      const editedPanel = getMangaPanelById(db, firstPanel.id);
      // Edited media is attached while original resultMediaId is preserved
      expect(editedPanel?.resultMediaId).toBe(originalResultMediaId);
      expect(editedPanel?.editedMediaId).toBeTruthy();
      expect(editedPanel?.editedMediaId).not.toBe(originalResultMediaId);

      // Keep updateMangaPanel import verified too
      updateMangaPanel(db, firstPanel.id, { editedMediaId: null });
      expect(getMangaPanelById(db, firstPanel.id)?.editedMediaId).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("applies project pixaiStyle, pixaiLoras, and styleReferenceMediaId across generation jobs", async () => {
    const anchorAsset = mediaStore.saveBuffer({
      buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      mimeType: "image/png",
      source: "pixai",
    });
    db.prepare("UPDATE media_assets SET pixai_media_id = ? WHERE id = ?").run(
      "pix-style-anchor",
      anchorAsset.id,
    );

    const project = createProject(db, {
      title: "화풍/LoRA 통일 테스트",
      mode: "manga",
      pixaiStyle: { type: "preset", key: "moe-pastel" },
      pixaiLoras: [
        {
          modelId: "2057654211920869638",
          title: "Cinematic Lighting",
          weight: 0.75,
          triggerWords: "cinematic lighting",
        },
      ],
      styleReferenceMediaId: anchorAsset.id,
    });

    const anchorChar = createCharacter(db, {
      projectId: project.id,
      name: "기존 앵커 캐릭터",
      promptFragments: "1girl, black bob hair",
      sheetMediaId: anchorAsset.id,
    });
    const newChar = createCharacter(db, {
      projectId: project.id,
      name: "신규 캐릭터",
      promptFragments: "1girl, long brown hair, gray hoodie",
    });
    const ill = createIllustration(db, {
      projectId: project.id,
      title: "삽화",
      compiledPrompt: "1girl smiling in cafe",
      negativePrompt: "lowres",
    });
    const page = createMangaPage(db, {
      projectId: project.id,
      title: "1p",
      layoutTemplate: "3-vertical-webtoon",
    });
    const panel = page.panels[0]!;
    updateMangaPanel(db, panel.id, {
      compiledPrompt: "close-up girl nodding",
      negativePrompt: "lowres",
    });

    const capturedPayloads: Array<Record<string, unknown>> = [];
    let taskCounter = 0;
    const pixaiFetch = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      taskCounter += 1;
      const parsed = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {};
      capturedPayloads.push(parsed);
      return jsonResponse({
        id: `pix-style-task-${taskCounter}`,
        status: "completed",
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:01.000Z",
        outputs: {
          mediaIds: [`pix-style-media-${taskCounter}`],
          mediaUrls: [`https://images-ng.pixai.art/images/orig/s-${taskCounter}.png`],
        },
      });
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
    );

    try {
      const runner = new GenerationJobRunner({
        db,
        mediaStore,
        llmService: new LlmService(db),
        pixaiClientFactory: () =>
          new PixaiClient({ apiKey: "test-pixai", fetch: pixaiFetch }),
      });

      // 1) New character inherits styleReferenceMediaId as Image 1 + style directive + style + loras
      runner.enqueue({
        kind: "pixai-generate-asset",
        projectId: project.id,
        targetType: "character-sheet",
        targetId: newChar.id,
      });
      await runner.waitForIdle();

      // 2) Same new character with useProjectStyleReference: false skips styleReferenceMediaId
      runner.enqueue({
        kind: "pixai-generate-asset",
        projectId: project.id,
        targetType: "character-sheet",
        targetId: newChar.id,
        useProjectStyleReference: false,
      });
      await runner.waitForIdle();

      // 3) Character whose own sheet IS styleReferenceMediaId skips self-referencing as anchor
      runner.enqueue({
        kind: "pixai-generate-asset",
        projectId: project.id,
        targetType: "character-sheet",
        targetId: anchorChar.id,
      });
      await runner.waitForIdle();

      // 4) Illustration & panel inherit style + loras without mangling contextImages
      runner.enqueue({
        kind: "pixai-generate-illustration",
        projectId: project.id,
        illustrationId: ill.id,
      });
      await runner.waitForIdle();

      runner.enqueue({
        kind: "pixai-generate-panel",
        projectId: project.id,
        pageId: page.id,
        panelId: panel.id,
      });
      await runner.waitForIdle();

      expect(capturedPayloads).toHaveLength(5);

      const expectedStyle = { type: "preset", key: "moe-pastel" };
      const expectedLoras = [
        {
          modelId: "2057654211920869638",
          weight: 0.75,
          triggerWords: "cinematic lighting",
        },
      ];

      // Payload 0: style anchor applied
      expect(capturedPayloads[0]?.style).toEqual(expectedStyle);
      expect(capturedPayloads[0]?.loras).toEqual(expectedLoras);
      expect(capturedPayloads[0]?.contextImages).toEqual(["pix-style-anchor"]);
      expect(String(capturedPayloads[0]?.prompt)).toContain(
        "Adopt ONLY the exact art style",
      );

      // Payload 1: opted out via useProjectStyleReference=false
      expect(capturedPayloads[1]?.style).toEqual(expectedStyle);
      expect(capturedPayloads[1]?.loras).toEqual(expectedLoras);
      expect(capturedPayloads[1]?.contextImages).toBeUndefined();
      expect(String(capturedPayloads[1]?.prompt)).not.toContain(
        "Adopt ONLY the exact art style",
      );

      // Payload 2: anchor character skips duplicating itself as style reference
      expect(capturedPayloads[2]?.contextImages).toBeUndefined();
      expect(String(capturedPayloads[2]?.prompt)).not.toContain(
        "Adopt ONLY the exact art style",
      );

      // Payload 3 & 4: illustration and manga panel inherit style + loras
      expect(capturedPayloads[3]?.style).toEqual(expectedStyle);
      expect(capturedPayloads[3]?.loras).toEqual(expectedLoras);
      expect(capturedPayloads[4]?.style).toEqual(expectedStyle);
      expect(capturedPayloads[4]?.loras).toEqual(expectedLoras);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("runs character variation LLM expansion, PixAI variation sheet generation, and resolves variations in scenes", async () => {
    const baseSheetAsset = mediaStore.saveBuffer({
      buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      mimeType: "image/png",
      source: "pixai",
    });
    db.prepare("UPDATE media_assets SET pixai_media_id = ? WHERE id = ?").run(
      "pix-base-sheet",
      baseSheetAsset.id,
    );

    const project = createProject(db, {
      title: "변주 잡 테스트",
      mode: "manga",
      styleNotes: "clean anime lineart",
    });
    const character = createCharacter(db, {
      projectId: project.id,
      name: "서연",
      promptFragments: "1girl, black bob hair, school uniform",
      sheetMediaId: baseSheetAsset.id,
    });
    const variation = createCharacterVariation(db, {
      projectId: project.id,
      characterId: character.id,
      name: "카페 사복",
      category: "outfit",
      brief: "베이지 니트와 청바지",
    });

    const llmFetch = vi
      .fn<typeof fetch>()
      // 1) llm-expand-character-variation
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detailedDescription: "베이지 니트를 입은 서연",
                      promptFragments: "1girl, black bob hair, beige knit sweater, jeans",
                      sheetPrompt: "Keep identity from Image 1, turnaround sheet, beige knit sweater",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      )
      // 2) llm-compile-illustration (using variation sheet)
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      compiledPrompt: "Image 1 character wearing beige knit sweater in sunlit street",
                      negativePrompt: "lowres",
                      compositionSummary: "사복 서연 구도",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      )
      // 3) llm-plan-manga-page (passing characterVariations)
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      panels: [
                        {
                          panelIndex: 0,
                          sceneDescription: "카페 문을 여는 서연",
                          cameraAngle: "medium shot",
                          characterIds: [character.id],
                          elementIds: [],
                          dialogue: [],
                          compiledPrompt: "Image 1 girl in beige knit sweater opening cafe door",
                          negativePrompt: "lowres",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );

    let variationPixaiPayload: Record<string, unknown> | null = null;
    const pixaiFetch = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      variationPixaiPayload = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : null;
      return jsonResponse({
        id: "pix-var-sheet-task",
        status: "completed",
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:01.000Z",
        outputs: {
          mediaIds: ["pix-var-sheet-media"],
          mediaUrls: ["https://images-ng.pixai.art/images/orig/var-sheet.png"],
        },
      });
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
    );

    try {
      const runner = new GenerationJobRunner({
        db,
        mediaStore,
        llmService: new LlmService(db, llmFetch),
        pixaiClientFactory: () =>
          new PixaiClient({ apiKey: "test-pixai", fetch: pixaiFetch }),
      });

      const expandVarJob = runner.enqueue({
        kind: "llm-expand-character-variation",
        projectId: project.id,
        characterId: character.id,
        variationId: variation.id,
      });
      await runner.waitForIdle();
      expect(getJobById(db, expandVarJob.id)?.status).toBe("completed");
      expect(getCharacterVariationById(db, variation.id)?.promptFragments).toContain(
        "beige knit sweater",
      );

      const genVarJob = runner.enqueue({
        kind: "pixai-generate-character-variation",
        projectId: project.id,
        characterId: character.id,
        variationId: variation.id,
      });
      await runner.waitForIdle();
      expect(getJobById(db, genVarJob.id)?.status).toBe("completed");
      expect((variationPixaiPayload as Record<string, unknown> | null)?.contextImages).toEqual([
        "pix-base-sheet",
      ]);
      expect(String((variationPixaiPayload as Record<string, unknown> | null)?.prompt)).toContain(
        "Image 1",
      );

      const savedVarSheetId = getCharacterVariationById(db, variation.id)?.sheetMediaId;
      expect(savedVarSheetId).toBeTruthy();

      const ill = createIllustration(db, {
        projectId: project.id,
        title: "카페 가는 길",
        characterIds: [character.id],
        characterVariations: { [character.id]: variation.id },
      });
      const compileIllJob = runner.enqueue({
        kind: "llm-compile-illustration",
        projectId: project.id,
        illustrationId: ill.id,
      });
      await runner.waitForIdle();
      expect(getJobById(db, compileIllJob.id)?.status).toBe("completed");
      expect(getIllustrationById(db, ill.id)?.contextMediaIds).toEqual([savedVarSheetId]);

      const page = createMangaPage(db, {
        projectId: project.id,
        title: "1p",
        layoutTemplate: "3-vertical-webtoon",
      });
      const planPageJob = runner.enqueue({
        kind: "llm-plan-manga-page",
        projectId: project.id,
        pageId: page.id,
        plotBrief: "서연이 카페에 도착한다",
        characterIds: [character.id],
        characterVariations: { [character.id]: variation.id },
      });
      await runner.waitForIdle();
      expect(getJobById(db, planPageJob.id)?.status).toBe("completed");
      const plannedPanel = getMangaPageById(db, page.id)?.panels[0];
      expect(plannedPanel?.characterVariations).toEqual({
        [character.id]: variation.id,
      });
      expect(plannedPanel?.contextMediaIds).toEqual([savedVarSheetId]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
