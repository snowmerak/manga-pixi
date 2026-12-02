import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import {
  addCharacterExtraMedia,
  createElement,
  createJob,
  getBackgroundById,
  getCharacterById,
  getCharacterVariationById,
  getElementById,
  getIllustrationById,
  getMangaPageById,
  getMangaPanelById,
  getMediaAssetByPixaiTaskId,
  getProjectById,
  listActiveJobs,
  updateBackground,
  updateCharacter,
  updateCharacterVariation,
  updateElement,
  updateIllustration,
  updateJob,
  updateMangaPanel,
  type BackgroundElementRecord,
  type BackgroundRecord,
  type CharacterRecord,
  type CharacterVariationRecord,
  type GenerationJobRecord,
  type IllustrationRecord,
  type MangaPageRecord,
  type MangaPanelRecord,
  type MediaAssetRecord,
  type ProjectRecord,
  type SpeechBubble,
} from "@/lib/db";
import type { LlmImagePart, LlmService } from "@/lib/llm";
import {
  MAX_PROJECT_LORAS,
  PIXAI_ASPECT_RATIOS,
  PIXAI_MODELS,
  type CreateImageRequest,
  type PixaiAspectRatio,
  type PixaiClient,
  type PixaiInferenceMode,
  type PixaiStyle,
  type PixaiTask,
  type ProjectPixaiLora,
} from "@/lib/pixai";
import type { LocalMediaStore } from "@/lib/storage";
import {
  applyCharacterVariations,
  buildBackgroundReferencePrompt,
  buildCharacterSheetPrompt,
  buildCharacterVariationSheetPrompt,
  buildElementReferencePrompt,
  compileIllustrationPrompt,
  compileMangaPanelPrompt,
  expandBackgroundDescription,
  expandCharacterDescription,
  expandCharacterVariation,
  extractBackgroundElements,
  planMangaPage,
  selectDefaultContextMediaIds,
} from "@/lib/studio";
import type { AssetJobTargetType, EnqueueJobInput } from "./types";

export class JobValidationError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "BAD_REQUEST", status = 400) {
    super(message);
    this.name = "JobValidationError";
    this.code = code;
    this.status = status;
  }
}

const DEFAULT_ASPECT_BY_TARGET: Record<AssetJobTargetType, PixaiAspectRatio> = {
  background: "16:9",
  element: "1:1",
  "character-sheet": "16:9",
  "character-extra": "3:4",
};

const PIXAI_STATUS_LABEL: Record<string, string> = {
  waiting: "PixAI 대기열에서 처리 대기 중",
  running: "PixAI 이미지 생성 중",
  completed: "이미지 생성 완료",
  failed: "PixAI 생성 실패",
  cancelled: "PixAI 생성 취소됨",
};

function asAspectRatio(value: string): PixaiAspectRatio {
  return (PIXAI_ASPECT_RATIOS as readonly string[]).includes(value)
    ? (value as PixaiAspectRatio)
    : "3:4";
}

export interface GenerationJobRunnerDeps {
  db: DatabaseSync;
  mediaStore: LocalMediaStore;
  llmService: LlmService;
  pixaiClientFactory: () => PixaiClient;
  pollIntervalMs?: number;
}

export class GenerationJobRunner {
  private readonly db: DatabaseSync;
  private readonly mediaStore: LocalMediaStore;
  private readonly llmService: LlmService;
  private readonly pixaiClientFactory: () => PixaiClient;
  private readonly pollIntervalMs: number;
  private readonly activeWorkers = new Map<string, Promise<void>>();

  constructor(deps: GenerationJobRunnerDeps) {
    this.db = deps.db;
    this.mediaStore = deps.mediaStore;
    this.llmService = deps.llmService;
    this.pixaiClientFactory = deps.pixaiClientFactory;
    this.pollIntervalMs = deps.pollIntervalMs ?? 2000;
  }

  private requireProject(projectId: string): ProjectRecord {
    const project = getProjectById(this.db, projectId);
    if (!project) {
      throw new JobValidationError(
        `Project "${projectId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return project;
  }

  private requireBackground(projectId: string, bgId: string): BackgroundRecord {
    const bg = getBackgroundById(this.db, bgId);
    if (!bg || bg.projectId !== projectId) {
      throw new JobValidationError(
        `Background "${bgId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return bg;
  }

  private requireElement(
    projectId: string,
    elementId: string,
  ): BackgroundElementRecord {
    const el = getElementById(this.db, elementId);
    if (!el || el.projectId !== projectId) {
      throw new JobValidationError(
        `Background element "${elementId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return el;
  }

  private requireCharacter(projectId: string, charId: string): CharacterRecord {
    const ch = getCharacterById(this.db, charId);
    if (!ch || ch.projectId !== projectId) {
      throw new JobValidationError(
        `Character "${charId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return ch;
  }

  private requireCharacterVariation(
    projectId: string,
    charId: string,
    variationId: string,
  ): { character: CharacterRecord; variation: CharacterVariationRecord } {
    const character = this.requireCharacter(projectId, charId);
    const variation = getCharacterVariationById(this.db, variationId);
    if (
      !variation ||
      variation.projectId !== projectId ||
      variation.characterId !== charId
    ) {
      throw new JobValidationError(
        `Character variation "${variationId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return { character, variation };
  }

  private requireIllustration(
    projectId: string,
    illustrationId: string,
  ): IllustrationRecord {
    const ill = getIllustrationById(this.db, illustrationId);
    if (!ill || ill.projectId !== projectId) {
      throw new JobValidationError(
        `Illustration "${illustrationId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return ill;
  }

  private requireMangaPage(projectId: string, pageId: string): MangaPageRecord {
    const page = getMangaPageById(this.db, pageId);
    if (!page || page.projectId !== projectId) {
      throw new JobValidationError(
        `Manga page "${pageId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return page;
  }

  private requireMangaPanel(
    projectId: string,
    pageId: string,
    panelId: string,
  ): MangaPanelRecord {
    this.requireMangaPage(projectId, pageId);
    const panel = getMangaPanelById(this.db, panelId);
    if (!panel || panel.pageId !== pageId) {
      throw new JobValidationError(
        `Manga panel "${panelId}" not found.`,
        "NOT_FOUND",
        404,
      );
    }
    return panel;
  }

  private readLocalImagePart(mediaId: string | null): LlmImagePart | undefined {
    if (!mediaId) {
      return undefined;
    }
    const found = this.mediaStore.readFile(mediaId);
    if (!found) {
      return undefined;
    }
    return {
      mimeType: found.asset.mimeType,
      base64Data: found.buffer.toString("base64"),
    };
  }

  private resolveAssetsByIds(
    projectId: string,
    backgroundId: string | null,
    characterIds: string[],
    elementIds: string[],
  ): {
    background: BackgroundRecord | null;
    characters: CharacterRecord[];
    elements: BackgroundElementRecord[];
  } {
    const background = backgroundId
      ? getBackgroundById(this.db, backgroundId)
      : null;
    const validBg =
      background && background.projectId === projectId ? background : null;

    const characters = characterIds
      .map((cid) => getCharacterById(this.db, cid))
      .filter((ch): ch is CharacterRecord => Boolean(ch && ch.projectId === projectId));

    const elements = elementIds
      .map((eid) => getElementById(this.db, eid))
      .filter(
        (el): el is BackgroundElementRecord =>
          Boolean(el && el.projectId === projectId),
      );

    return { background: validBg, characters, elements };
  }

  private describeContextMediaIds(
    mediaIds: string[],
    assets: {
      background: BackgroundRecord | null;
      characters: CharacterRecord[];
      elements: BackgroundElementRecord[];
    },
  ): string[] {
    return mediaIds.map((mediaId, idx) => {
      const ch = assets.characters.find(
        (c) =>
          c.sheetMediaId === mediaId ||
          c.extraMediaIds.includes(mediaId) ||
          c.variations.some((v) => v.sheetMediaId === mediaId),
      );
      if (ch) {
        const matchedVar = ch.variations.find((v) => v.sheetMediaId === mediaId);
        return matchedVar
          ? `Image ${idx + 1}: Character sheet of ${ch.name} (${matchedVar.name})`
          : `Image ${idx + 1}: Character reference of ${ch.name}`;
      }
      if (assets.background?.referenceMediaId === mediaId) {
        return `Image ${idx + 1}: Background environment reference of ${assets.background.name}`;
      }
      const el = assets.elements.find((e) => e.referenceMediaId === mediaId);
      if (el) {
        return `Image ${idx + 1}: ${el.category} reference of ${el.name}`;
      }
      return `Image ${idx + 1}: Reference visual`;
    });
  }

  private validateAndDescribeEnqueue(input: EnqueueJobInput): {
    projectId: string | null;
    title: string;
    targetType: string | null;
    targetId: string | null;
  } {
    switch (input.kind) {
      case "llm-expand-background": {
        this.requireProject(input.projectId);
        const bg = this.requireBackground(input.projectId, input.backgroundId);
        return {
          projectId: input.projectId,
          title: `배경 상세 서술 · ${bg.name}`,
          targetType: "background",
          targetId: bg.id,
        };
      }
      case "llm-extract-elements": {
        this.requireProject(input.projectId);
        const bg = this.requireBackground(input.projectId, input.backgroundId);
        return {
          projectId: input.projectId,
          title: `벽지·소품 추출 · ${bg.name}`,
          targetType: "background",
          targetId: bg.id,
        };
      }
      case "llm-expand-character": {
        this.requireProject(input.projectId);
        const ch = this.requireCharacter(input.projectId, input.characterId);
        return {
          projectId: input.projectId,
          title: `인물 상세 서술 · ${ch.name}`,
          targetType: "character",
          targetId: ch.id,
        };
      }
      case "llm-expand-character-variation": {
        this.requireProject(input.projectId);
        const { character, variation } = this.requireCharacterVariation(
          input.projectId,
          input.characterId,
          input.variationId,
        );
        return {
          projectId: input.projectId,
          title: `인물 변주 서술 · ${character.name} (${variation.name})`,
          targetType: "character-variation",
          targetId: variation.id,
        };
      }
      case "pixai-generate-character-variation": {
        this.requireProject(input.projectId);
        const { character, variation } = this.requireCharacterVariation(
          input.projectId,
          input.characterId,
          input.variationId,
        );
        return {
          projectId: input.projectId,
          title: `PixAI 변주 시트 · ${character.name} (${variation.name})`,
          targetType: "character-variation",
          targetId: variation.id,
        };
      }
      case "pixai-generate-asset": {
        this.requireProject(input.projectId);
        if (input.targetType === "background") {
          const bg = this.requireBackground(input.projectId, input.targetId);
          return {
            projectId: input.projectId,
            title: `PixAI 배경 생성 · ${bg.name}`,
            targetType: "background",
            targetId: bg.id,
          };
        }
        if (input.targetType === "element") {
          const el = this.requireElement(input.projectId, input.targetId);
          return {
            projectId: input.projectId,
            title: `PixAI 소품 레퍼런스 · ${el.name}`,
            targetType: "element",
            targetId: el.id,
          };
        }
        const ch = this.requireCharacter(input.projectId, input.targetId);
        return {
          projectId: input.projectId,
          title:
            input.targetType === "character-sheet"
              ? `PixAI 캐릭터시트 · ${ch.name}`
              : `PixAI 인물 레퍼런스 · ${ch.name}`,
          targetType: input.targetType,
          targetId: ch.id,
        };
      }
      case "pixai-quick-image": {
        const prompt = input.prompt.trim();
        if (!prompt) {
          throw new JobValidationError("`prompt` must be a non-empty string.");
        }
        const shortPrompt = prompt.length > 36 ? `${prompt.slice(0, 36)}…` : prompt;
        return {
          projectId: null,
          title: `PixAI 빠른 테스트 · ${shortPrompt}`,
          targetType: "quick-image",
          targetId: null,
        };
      }
      case "llm-compile-illustration": {
        this.requireProject(input.projectId);
        const ill = this.requireIllustration(input.projectId, input.illustrationId);
        return {
          projectId: input.projectId,
          title: `삽화 프롬프트 생성 · ${ill.title}`,
          targetType: "illustration",
          targetId: ill.id,
        };
      }
      case "pixai-generate-illustration": {
        this.requireProject(input.projectId);
        const ill = this.requireIllustration(input.projectId, input.illustrationId);
        if (!ill.compiledPrompt.trim()) {
          throw new JobValidationError(
            "Illustration prompt is empty. Generate or enter a prompt first.",
          );
        }
        return {
          projectId: input.projectId,
          title: `PixAI 삽화 생성 · ${ill.title}`,
          targetType: "illustration",
          targetId: ill.id,
        };
      }
      case "llm-plan-manga-page": {
        this.requireProject(input.projectId);
        const page = this.requireMangaPage(input.projectId, input.pageId);
        if (!input.plotBrief.trim()) {
          throw new JobValidationError("`plotBrief` is required.");
        }
        return {
          projectId: input.projectId,
          title: `만화 컷씬 기획 · ${page.title}`,
          targetType: "manga-page",
          targetId: page.id,
        };
      }
      case "llm-compile-panel": {
        this.requireProject(input.projectId);
        const panel = this.requireMangaPanel(
          input.projectId,
          input.pageId,
          input.panelId,
        );
        return {
          projectId: input.projectId,
          title: `컷 #${panel.panelIndex + 1} 프롬프트 생성`,
          targetType: "manga-panel",
          targetId: panel.id,
        };
      }
      case "pixai-generate-panel": {
        this.requireProject(input.projectId);
        const panel = this.requireMangaPanel(
          input.projectId,
          input.pageId,
          input.panelId,
        );
        if (!panel.compiledPrompt.trim()) {
          throw new JobValidationError(
            `Panel #${panel.panelIndex + 1} prompt is empty.`,
          );
        }
        return {
          projectId: input.projectId,
          title: `PixAI 컷 #${panel.panelIndex + 1} 생성`,
          targetType: "manga-panel",
          targetId: panel.id,
        };
      }
      case "pixai-inpaint-panel": {
        this.requireProject(input.projectId);
        const panel = this.requireMangaPanel(
          input.projectId,
          input.pageId,
          input.panelId,
        );
        if (!input.baseMediaId.trim()) {
          throw new JobValidationError("`baseMediaId` is required.");
        }
        if ((input.maskMediaId && !input.maskedImageMediaId) || (!input.maskMediaId && input.maskedImageMediaId)) {
          throw new JobValidationError(
            "`maskMediaId` and `maskedImageMediaId` must be provided together.",
          );
        }
        return {
          projectId: input.projectId,
          title: `PixAI 컷 #${panel.panelIndex + 1} AI 편집`,
          targetType: "manga-panel-edit",
          targetId: panel.id,
        };
      }
    }
  }

  enqueue(input: EnqueueJobInput): GenerationJobRecord {
    const meta = this.validateAndDescribeEnqueue(input);
    const job = createJob(this.db, {
      projectId: meta.projectId,
      kind: input.kind,
      title: meta.title,
      targetType: meta.targetType,
      targetId: meta.targetId,
      status: "queued",
      stage: "대기열 등록됨",
    });

    this.launchWorker(job.id, () => this.executeJob(job.id, input), meta.targetType, meta.targetId);
    return job;
  }

  private launchWorker(
    jobId: string,
    fn: () => Promise<void>,
    targetType: string | null,
    targetId: string | null,
  ): void {
    const promise = Promise.resolve()
      .then(fn)
      .catch((error: unknown) => {
        const message =
          error instanceof Error ? error.message : "작업 실행 중 오류가 발생했습니다.";
        updateJob(this.db, jobId, {
          status: "failed",
          stage: "실패",
          errorMessage: message,
        });

        if (targetId && targetType === "illustration") {
          updateIllustration(this.db, targetId, { status: "failed" });
        } else if (targetId && targetType === "manga-panel") {
          updateMangaPanel(this.db, targetId, { status: "failed" });
        }
      })
      .finally(() => {
        this.activeWorkers.delete(jobId);
      });

    this.activeWorkers.set(jobId, promise);
  }

  reconcileOrphanedJobs(): void {
    const active = listActiveJobs(this.db);
    for (const job of active) {
      if (this.activeWorkers.has(job.id)) {
        continue;
      }

      if (
        job.externalTaskId &&
        (job.kind === "pixai-generate-asset" ||
          job.kind === "pixai-generate-character-variation" ||
          job.kind === "pixai-quick-image" ||
          job.kind === "pixai-generate-illustration" ||
          job.kind === "pixai-generate-panel" ||
          job.kind === "pixai-inpaint-panel")
      ) {
        const taskId = job.externalTaskId;
        this.launchWorker(
          job.id,
          () => this.resumePixaiJob(job, taskId),
          job.targetType,
          job.targetId,
        );
      } else {
        updateJob(this.db, job.id, {
          status: "failed",
          stage: "중단됨",
          errorMessage: "서버 재시작으로 작업이 중단되었습니다. 다시 시도해 주세요.",
        });
      }
    }
  }

  async waitForIdle(): Promise<void> {
    while (this.activeWorkers.size > 0) {
      await Promise.allSettled(Array.from(this.activeWorkers.values()));
    }
  }

  private async executeJob(jobId: string, input: EnqueueJobInput): Promise<void> {
    updateJob(this.db, jobId, { status: "running", stage: "작업 시작 중" });

    switch (input.kind) {
      case "llm-expand-background":
        await this.runExpandBackground(jobId, input);
        break;
      case "llm-extract-elements":
        await this.runExtractElements(jobId, input);
        break;
      case "llm-expand-character":
        await this.runExpandCharacter(jobId, input);
        break;
      case "llm-expand-character-variation":
        await this.runExpandCharacterVariation(jobId, input);
        break;
      case "pixai-generate-character-variation":
        await this.runPixaiCharacterVariation(jobId, input);
        break;
      case "pixai-generate-asset":
        await this.runPixaiAsset(jobId, input);
        break;
      case "pixai-quick-image":
        await this.runPixaiQuickImage(jobId, input);
        break;
      case "llm-compile-illustration":
        await this.runCompileIllustration(jobId, input);
        break;
      case "pixai-generate-illustration":
        await this.runPixaiIllustration(jobId, input);
        break;
      case "llm-plan-manga-page":
        await this.runPlanMangaPage(jobId, input);
        break;
      case "llm-compile-panel":
        await this.runCompilePanel(jobId, input);
        break;
      case "pixai-generate-panel":
        await this.runPixaiPanel(jobId, input);
        break;
      case "pixai-inpaint-panel":
        await this.runPixaiInpaintPanel(jobId, input);
        break;
    }
  }

  private async runExpandBackground(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "llm-expand-background" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const background = this.requireBackground(input.projectId, input.backgroundId);
    const brief = input.brief?.trim() || background.brief || background.name;
    const referenceImage = input.useReferenceImage
      ? this.readLocalImagePart(background.referenceMediaId)
      : undefined;

    updateJob(this.db, jobId, { stage: "LLM 배경 상세 서술 생성 중" });

    const expanded = await expandBackgroundDescription(this.llmService, {
      project,
      name: background.name,
      brief,
      existingDescription: background.detailedDescription || undefined,
      referenceImage,
      providerId: input.providerId,
      model: input.model,
    });

    updateBackground(this.db, background.id, {
      brief,
      detailedDescription: expanded.detailedDescription,
      promptFragments: expanded.promptFragments,
      lightingMood: expanded.lightingMood,
    });

    let createdCount = 0;
    if (input.saveSuggestedElements) {
      for (const el of expanded.suggestedElements) {
        createElement(this.db, {
          projectId: project.id,
          backgroundId: background.id,
          category: el.category,
          name: el.name,
          detailedDescription: el.detailedDescription,
          promptFragments: el.promptFragments,
        });
        createdCount += 1;
      }
    }

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary: `추천 벽지·소품 ${expanded.suggestedElements.length}개 포함 서술 완료`,
        suggestedElements: expanded.suggestedElements,
        createdElementsCount: createdCount,
      },
    });
  }

  private async runExtractElements(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "llm-extract-elements" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const background = this.requireBackground(input.projectId, input.backgroundId);
    const referenceImage =
      input.useReferenceImage !== false
        ? this.readLocalImagePart(background.referenceMediaId)
        : undefined;

    updateJob(this.db, jobId, { stage: "LLM 벽지·소품 추출 중" });

    const extracted = await extractBackgroundElements(this.llmService, {
      project,
      background,
      referenceImage,
      focusHint: input.focusHint?.trim() || undefined,
      providerId: input.providerId,
      model: input.model,
    });

    const createdIds: string[] = [];
    for (const item of extracted.elements) {
      const saved = createElement(this.db, {
        projectId: project.id,
        backgroundId: background.id,
        category: item.category,
        name: item.name,
        detailedDescription: item.detailedDescription,
        promptFragments: item.promptFragments,
      });
      createdIds.push(saved.id);
    }

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary: `${createdIds.length}개의 벽지·소품 에셋을 추출해 저장했습니다.`,
        createdElementsCount: createdIds.length,
        elementIds: createdIds,
      },
    });
  }

  private async runExpandCharacter(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "llm-expand-character" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const character = this.requireCharacter(input.projectId, input.characterId);
    const brief = input.brief?.trim() || character.brief || character.name;
    const referenceImage = input.useSheetImage
      ? this.readLocalImagePart(character.sheetMediaId)
      : undefined;

    updateJob(this.db, jobId, { stage: "LLM 인물 상세 서술 생성 중" });

    const expanded = await expandCharacterDescription(this.llmService, {
      project,
      name: character.name,
      role: character.role,
      brief,
      existingDescription: character.detailedDescription || undefined,
      referenceImage,
      providerId: input.providerId,
      model: input.model,
    });

    updateCharacter(this.db, character.id, {
      brief,
      detailedDescription: expanded.detailedDescription,
      promptFragments: expanded.promptFragments,
    });

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary: "인물 상세 서술 및 캐릭터시트 프롬프트 생성 완료",
        sheetPrompt: expanded.sheetPrompt,
      },
    });
  }

  private async runExpandCharacterVariation(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "llm-expand-character-variation" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const { character, variation } = this.requireCharacterVariation(
      input.projectId,
      input.characterId,
      input.variationId,
    );
    const brief = input.brief?.trim() || variation.brief || variation.name;
    const baseSheetImage =
      input.useBaseSheetImage !== false
        ? this.readLocalImagePart(character.sheetMediaId)
        : undefined;
    const variationImage = this.readLocalImagePart(variation.sheetMediaId);

    updateJob(this.db, jobId, {
      stage: `LLM 변주 서술 생성 중 · ${variation.name}`,
    });

    const expanded = await expandCharacterVariation(this.llmService, {
      project,
      character,
      name: variation.name,
      category: variation.category,
      brief,
      existingDescription: variation.detailedDescription || undefined,
      baseSheetImage,
      variationImage,
      providerId: input.providerId,
      model: input.model,
    });

    updateCharacterVariation(this.db, variation.id, {
      brief,
      detailedDescription: expanded.detailedDescription,
      promptFragments: expanded.promptFragments,
    });

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary: `${character.name} (${variation.name}) 변주 서술 및 시트 프롬프트 생성 완료`,
        sheetPrompt: expanded.sheetPrompt,
      },
    });
  }

  private async runCompileIllustration(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "llm-compile-illustration" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const ill = this.requireIllustration(input.projectId, input.illustrationId);
    const rawAssets = this.resolveAssetsByIds(
      project.id,
      ill.backgroundId,
      ill.characterIds,
      ill.elementIds,
    );
    const variedCharacters = applyCharacterVariations(
      rawAssets.characters,
      ill.characterVariations,
    );
    const assets = {
      ...rawAssets,
      characters: variedCharacters,
    };

    const contextMediaIds =
      ill.contextMediaIds.length > 0
        ? ill.contextMediaIds.slice(0, 3)
        : selectDefaultContextMediaIds(assets).mediaIds;
    const contextDescriptions = this.describeContextMediaIds(
      contextMediaIds,
      assets,
    );

    updateJob(this.db, jobId, { stage: "LLM 초상세 삽화 프롬프트 생성 중" });

    const compiled = await compileIllustrationPrompt(this.llmService, {
      project,
      title: ill.title,
      background: assets.background,
      characters: assets.characters,
      elements: assets.elements,
      placementNotes: ill.placementNotes,
      aspectRatio: ill.aspectRatio,
      contextDescriptions,
      providerId: input.providerId,
      model: input.model,
    });

    updateIllustration(this.db, ill.id, {
      contextMediaIds,
      compiledPrompt: compiled.compiledPrompt,
      negativePrompt: compiled.negativePrompt,
    });

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary:
          compiled.compositionSummary ||
          `초상세 프롬프트 생성 완료 (${compiled.compiledPrompt.length}자)`,
        promptLength: compiled.compiledPrompt.length,
      },
    });
  }

  private async runPlanMangaPage(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "llm-plan-manga-page" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const page = this.requireMangaPage(input.projectId, input.pageId);

    const allBg = input.backgroundId ? getBackgroundById(this.db, input.backgroundId) : null;
    const background = allBg && allBg.projectId === project.id ? allBg : null;
    const rawAssets = this.resolveAssetsByIds(
      project.id,
      background?.id ?? null,
      input.characterIds ?? [],
      input.elementIds ?? [],
    );
    const variedCharacters = applyCharacterVariations(
      rawAssets.characters,
      input.characterVariations,
    );
    const assets = {
      ...rawAssets,
      characters: variedCharacters,
    };

    updateJob(this.db, jobId, {
      stage: `LLM ${page.panels.length}컷 스토리보드 구성 중`,
    });

    const planned = await planMangaPage(this.llmService, {
      project,
      pageTitle: page.title,
      plotBrief: input.plotBrief.trim(),
      panelCount: page.panels.length,
      panelAspectRatios: page.panels.map((p) => p.aspectRatio),
      background: assets.background,
      characters: assets.characters,
      elements: assets.elements,
      providerId: input.providerId,
      model: input.model,
    });

    for (let i = 0; i < page.panels.length; i += 1) {
      const targetPanel = page.panels[i];
      const planPanel = planned.panels[i];
      if (!planPanel) continue;

      const rawPanelAssets = this.resolveAssetsByIds(
        project.id,
        assets.background?.id ?? null,
        planPanel.characterIds,
        planPanel.elementIds,
      );
      const panelAssets = {
        ...rawPanelAssets,
        characters: applyCharacterVariations(
          rawPanelAssets.characters,
          input.characterVariations,
        ),
      };
      const autoContext = selectDefaultContextMediaIds(panelAssets).mediaIds;
      const panelVarMap: Record<string, string> = {};
      if (input.characterVariations) {
        for (const cid of planPanel.characterIds) {
          const vid = input.characterVariations[cid]?.trim();
          if (vid) {
            panelVarMap[cid] = vid;
          }
        }
      }

      const bubbles: SpeechBubble[] = planPanel.dialogue.map((d, bIdx) => ({
        id: crypto.randomUUID(),
        speaker: d.speaker,
        text: d.text,
        style: d.style,
        x: bIdx % 2 === 0 ? 0.25 : 0.72,
        y: Math.min(0.82, 0.18 + bIdx * 0.24),
      }));

      updateMangaPanel(this.db, targetPanel.id, {
        backgroundId: assets.background?.id ?? null,
        characterIds: planPanel.characterIds,
        characterVariations: panelVarMap,
        elementIds: planPanel.elementIds,
        sceneDescription: planPanel.sceneDescription,
        cameraAngle: planPanel.cameraAngle,
        dialogue: bubbles,
        contextMediaIds: autoContext,
        compiledPrompt: planPanel.compiledPrompt,
        negativePrompt: planPanel.negativePrompt,
      });
    }

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary: `${planned.panels.length}개 컷씬 구성 및 프롬프트 작성 완료`,
        plannedPanelsCount: planned.panels.length,
      },
    });
  }

  private async runCompilePanel(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "llm-compile-panel" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const page = this.requireMangaPage(input.projectId, input.pageId);
    const panel = this.requireMangaPanel(input.projectId, input.pageId, input.panelId);
    const rawAssets = this.resolveAssetsByIds(
      project.id,
      panel.backgroundId,
      panel.characterIds,
      panel.elementIds,
    );
    const assets = {
      ...rawAssets,
      characters: applyCharacterVariations(
        rawAssets.characters,
        panel.characterVariations,
      ),
    };

    const contextMediaIds =
      panel.contextMediaIds.length > 0
        ? panel.contextMediaIds.slice(0, 3)
        : selectDefaultContextMediaIds(assets).mediaIds;
    const contextDescriptions = this.describeContextMediaIds(
      contextMediaIds,
      assets,
    );
    const prevPanel =
      panel.panelIndex > 0
        ? page.panels.find((p) => p.panelIndex === panel.panelIndex - 1)
        : undefined;

    updateJob(this.db, jobId, {
      stage: `컷 #${panel.panelIndex + 1} 프롬프트 생성 중`,
    });

    const compiled = await compileMangaPanelPrompt(this.llmService, {
      project,
      panel,
      background: assets.background,
      characters: assets.characters,
      elements: assets.elements,
      previousPanelSummary: prevPanel?.sceneDescription || undefined,
      contextDescriptions,
      providerId: input.providerId,
      model: input.model,
    });

    updateMangaPanel(this.db, panel.id, {
      contextMediaIds,
      compiledPrompt: compiled.compiledPrompt,
      negativePrompt: compiled.negativePrompt,
    });

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary: `컷 #${panel.panelIndex + 1} 프롬프트 생성 완료`,
      },
    });
  }

  private async runAndPollPixaiCreate(
    jobId: string,
    params: {
      modelVersionId: string;
      prompt: string;
      negativePrompt?: string;
      aspectRatio?: PixaiAspectRatio;
      contextMediaIds?: string[];
      mode?: PixaiInferenceMode;
      style?: PixaiStyle | null;
      loras?: ProjectPixaiLora[];
      targetType: string | null;
      targetId: string | null;
    },
  ): Promise<void> {
    const pixaiClient = this.pixaiClientFactory();
    const localContextIds = (params.contextMediaIds ?? [])
      .filter((item) => item.trim().length > 0)
      .slice(0, 3);

    const contextImages: string[] = [];
    if (
      localContextIds.length > 0 &&
      params.modelVersionId === PIXAI_MODELS.TSUBAKI_3
    ) {
      updateJob(this.db, jobId, { stage: "레퍼런스 이미지 PixAI 동기화 중" });
      for (const localMediaId of localContextIds) {
        const pixaiMediaId = await this.mediaStore.ensurePixaiMediaId(
          localMediaId,
          pixaiClient,
        );
        contextImages.push(pixaiMediaId);
      }
    }

    const supportsTsubakiStyle =
      params.modelVersionId === PIXAI_MODELS.TSUBAKI_3 ||
      params.modelVersionId === PIXAI_MODELS.TSUBAKI_2;
    const mappedLoras = (params.loras ?? [])
      .filter((l) => l.modelId.trim().length > 0)
      .slice(0, MAX_PROJECT_LORAS)
      .map((l) => ({
        modelId: l.modelId.trim(),
        weight: l.weight,
        ...(l.triggerWords?.trim() ? { triggerWords: l.triggerWords.trim() } : {}),
      }));

    updateJob(this.db, jobId, { stage: "PixAI 생성 요청 전송 중" });
    const payload: CreateImageRequest = {
      modelVersionId: params.modelVersionId,
      prompt: params.prompt,
      ...(params.negativePrompt ? { negativePrompt: params.negativePrompt } : {}),
      ...(params.aspectRatio ? { aspectRatio: params.aspectRatio } : {}),
      promptHelper: "disable",
      ...(contextImages.length > 0 ? { contextImages } : {}),
      ...(params.mode ? { mode: params.mode } : {}),
      ...(params.style && supportsTsubakiStyle ? { style: params.style } : {}),
      ...(mappedLoras.length > 0 ? { loras: mappedLoras } : {}),
    };

    const created = await pixaiClient.createImage(payload);
    updateJob(this.db, jobId, {
      externalTaskId: created.id,
      stage: PIXAI_STATUS_LABEL[created.status] ?? "PixAI 생성 중",
    });

    if (params.targetId && params.targetType === "illustration") {
      updateIllustration(this.db, params.targetId, {
        status: "generating",
        pixaiTaskId: created.id,
      });
    } else if (params.targetId && params.targetType === "manga-panel") {
      updateMangaPanel(this.db, params.targetId, {
        status: "generating",
        pixaiTaskId: created.id,
      });
    }

    const finished =
      created.status === "completed"
        ? created
        : await pixaiClient.waitForTask(created.id, {
            intervalMs: this.pollIntervalMs,
            onUpdate: (t) => {
              updateJob(this.db, jobId, {
                stage: PIXAI_STATUS_LABEL[t.status] ?? `PixAI (${t.status})`,
              });
            },
          });

    await this.persistCompletedPixaiTask(
      jobId,
      finished,
      pixaiClient,
      params.targetType,
      params.targetId,
      params.prompt,
    );
  }

  private async runPixaiAsset(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "pixai-generate-asset" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    let autoPrompt = "";
    let ownTargetMediaId: string | null = null;
    if (input.targetType === "background") {
      const bg = this.requireBackground(input.projectId, input.targetId);
      ownTargetMediaId = bg.referenceMediaId;
      autoPrompt = buildBackgroundReferencePrompt({ project, background: bg });
    } else if (input.targetType === "element") {
      const el = this.requireElement(input.projectId, input.targetId);
      ownTargetMediaId = el.referenceMediaId;
      const parentBg = el.backgroundId
        ? getBackgroundById(this.db, el.backgroundId)
        : null;
      autoPrompt = buildElementReferencePrompt({
        project,
        element: el,
        background: parentBg,
      });
    } else {
      const ch = this.requireCharacter(input.projectId, input.targetId);
      ownTargetMediaId = ch.sheetMediaId;
      autoPrompt = buildCharacterSheetPrompt({ project, character: ch });
    }

    let promptUsed = input.promptOverride?.trim() || autoPrompt;
    if (!promptUsed) {
      throw new JobValidationError("Prompt cannot be empty.");
    }

    let contextMediaIds = [...(input.contextMediaIds ?? [])];
    const modelVersionId = project.pixaiModelVersionId || PIXAI_MODELS.TSUBAKI_3;
    const styleRefId = project.styleReferenceMediaId?.trim() || "";
    if (
      styleRefId &&
      input.useProjectStyleReference !== false &&
      modelVersionId === PIXAI_MODELS.TSUBAKI_3 &&
      styleRefId !== ownTargetMediaId &&
      !contextMediaIds.includes(styleRefId)
    ) {
      contextMediaIds = [styleRefId, ...contextMediaIds].slice(0, 3);
      const styleDirective =
        input.targetType === "character-sheet" ||
        input.targetType === "character-extra"
          ? "Adopt ONLY the exact art style, lineart weight, shading technique, eye rendering style, and head-to-body proportions of Image 1; do NOT copy Image 1's character hair, face, pose, or outfit. Draw a completely different character: "
          : "Adopt ONLY the exact art style, brushwork, lineart weight, and color rendering of Image 1; do NOT copy Image 1's subjects or characters. ";
      promptUsed = `${styleDirective}${promptUsed}`;
    }

    const defaultNeg =
      input.targetType === "background" || input.targetType === "element"
        ? "lowres, worst quality, low quality, bad anatomy, watermark, signature, people, person, character, 1girl, 1boy"
        : "lowres, worst quality, low quality, bad anatomy, watermark, signature";

    await this.runAndPollPixaiCreate(jobId, {
      modelVersionId,
      prompt: promptUsed,
      negativePrompt: input.negativePrompt?.trim() || defaultNeg,
      aspectRatio: input.aspectRatio ?? DEFAULT_ASPECT_BY_TARGET[input.targetType],
      contextMediaIds,
      mode: input.mode,
      style: project.pixaiStyle,
      loras: project.pixaiLoras,
      targetType: input.targetType,
      targetId: input.targetId,
    });
  }

  private async runPixaiCharacterVariation(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "pixai-generate-character-variation" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const { character, variation } = this.requireCharacterVariation(
      input.projectId,
      input.characterId,
      input.variationId,
    );
    const modelVersionId = project.pixaiModelVersionId || PIXAI_MODELS.TSUBAKI_3;
    const isTsubaki3 = modelVersionId === PIXAI_MODELS.TSUBAKI_3;

    const useBaseSheet =
      isTsubaki3 &&
      input.useBaseSheetReference !== false &&
      Boolean(character.sheetMediaId);
    const styleRefId = project.styleReferenceMediaId?.trim() || "";
    const useProjectStyleRef =
      !useBaseSheet &&
      isTsubaki3 &&
      Boolean(styleRefId) &&
      input.useProjectStyleReference !== false &&
      styleRefId !== variation.sheetMediaId;

    const contextMediaIds = useBaseSheet && character.sheetMediaId
      ? [character.sheetMediaId]
      : useProjectStyleRef
        ? [styleRefId]
        : [];

    const autoPrompt = buildCharacterVariationSheetPrompt({
      project,
      character,
      variation,
      hasBaseSheetReference: useBaseSheet,
    });

    let promptUsed = input.promptOverride?.trim() || autoPrompt;
    if (!promptUsed) {
      throw new JobValidationError("Prompt cannot be empty.");
    }

    if (useBaseSheet && !/Image\s*1/i.test(promptUsed)) {
      promptUsed = `Keep the exact same character identity, face, eyes, art style, lineart weight, and head-to-body proportions from Image 1, changing ONLY the outfit and styling as specified: ${promptUsed}`;
    } else if (useProjectStyleRef) {
      promptUsed = `Adopt ONLY the exact art style, lineart weight, shading technique, eye rendering style, and head-to-body proportions of Image 1; do NOT copy Image 1's character hair, face, pose, or outfit. Draw a completely different character: ${promptUsed}`;
    }

    await this.runAndPollPixaiCreate(jobId, {
      modelVersionId,
      prompt: promptUsed,
      negativePrompt:
        input.negativePrompt?.trim() ||
        "lowres, worst quality, low quality, bad anatomy, watermark, signature",
      aspectRatio: input.aspectRatio ?? "16:9",
      contextMediaIds,
      mode: input.mode,
      style: project.pixaiStyle,
      loras: project.pixaiLoras,
      targetType: "character-variation",
      targetId: variation.id,
    });
  }

  private async runPixaiQuickImage(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "pixai-quick-image" }>,
  ): Promise<void> {
    await this.runAndPollPixaiCreate(jobId, {
      modelVersionId: input.modelVersionId?.trim() || PIXAI_MODELS.TSUBAKI_3,
      prompt: input.prompt.trim(),
      negativePrompt: input.negativePrompt?.trim(),
      aspectRatio: input.aspectRatio,
      mode: input.mode,
      targetType: "quick-image",
      targetId: null,
    });
  }

  private async runPixaiIllustration(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "pixai-generate-illustration" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const ill = this.requireIllustration(input.projectId, input.illustrationId);
    updateIllustration(this.db, ill.id, { status: "generating" });

    await this.runAndPollPixaiCreate(jobId, {
      modelVersionId: project.pixaiModelVersionId || PIXAI_MODELS.TSUBAKI_3,
      prompt: ill.compiledPrompt,
      negativePrompt: ill.negativePrompt,
      aspectRatio: asAspectRatio(ill.aspectRatio),
      contextMediaIds: ill.contextMediaIds,
      mode: input.mode,
      style: project.pixaiStyle,
      loras: project.pixaiLoras,
      targetType: "illustration",
      targetId: ill.id,
    });
  }

  private async runPixaiPanel(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "pixai-generate-panel" }>,
  ): Promise<void> {
    const project = this.requireProject(input.projectId);
    const panel = this.requireMangaPanel(input.projectId, input.pageId, input.panelId);
    updateMangaPanel(this.db, panel.id, { status: "generating" });

    await this.runAndPollPixaiCreate(jobId, {
      modelVersionId: project.pixaiModelVersionId || PIXAI_MODELS.TSUBAKI_3,
      prompt: panel.compiledPrompt,
      negativePrompt: panel.negativePrompt,
      aspectRatio: asAspectRatio(panel.aspectRatio),
      contextMediaIds: panel.contextMediaIds,
      mode: input.mode,
      style: project.pixaiStyle,
      loras: project.pixaiLoras,
      targetType: "manga-panel",
      targetId: panel.id,
    });
  }

  private async runPixaiInpaintPanel(
    jobId: string,
    input: Extract<EnqueueJobInput, { kind: "pixai-inpaint-panel" }>,
  ): Promise<void> {
    const panel = this.requireMangaPanel(input.projectId, input.pageId, input.panelId);
    const pixaiClient = this.pixaiClientFactory();

    updateJob(this.db, jobId, { stage: "편집용 이미지 PixAI 업로드 중" });
    const baseImageMediaId = await this.mediaStore.ensurePixaiMediaId(
      input.baseMediaId,
      pixaiClient,
    );

    let maskMediaId: string | undefined;
    let maskedImageMediaId: string | undefined;
    if (input.maskMediaId && input.maskedImageMediaId) {
      maskMediaId = await this.mediaStore.ensurePixaiMediaId(
        input.maskMediaId,
        pixaiClient,
      );
      maskedImageMediaId = await this.mediaStore.ensurePixaiMediaId(
        input.maskedImageMediaId,
        pixaiClient,
      );
    }

    const strength =
      typeof input.strength === "number"
        ? Math.round(Math.max(0.01, Math.min(1, input.strength)) * 100) / 100
        : undefined;

    updateJob(this.db, jobId, { stage: "PixAI AI 편집 요청 전송 중" });
    const created = await pixaiClient.createInpaint({
      modelPreset: "v1",
      fillType: input.fillType,
      baseImageMediaId,
      ...(maskMediaId && maskedImageMediaId
        ? { maskMediaId, maskedImageMediaId }
        : {}),
      prompt: input.prompt.trim(),
      ...(strength !== undefined ? { strength } : {}),
      promptHelper: "disable",
    });

    updateJob(this.db, jobId, {
      externalTaskId: created.id,
      stage: PIXAI_STATUS_LABEL[created.status] ?? "PixAI AI 편집 중",
    });

    const finished =
      created.status === "completed"
        ? created
        : await pixaiClient.waitForTask(created.id, {
            intervalMs: this.pollIntervalMs,
            onUpdate: (t) => {
              updateJob(this.db, jobId, {
                stage: PIXAI_STATUS_LABEL[t.status] ?? `PixAI (${t.status})`,
              });
            },
          });

    await this.persistCompletedPixaiTask(
      jobId,
      finished,
      pixaiClient,
      "manga-panel-edit",
      panel.id,
      input.prompt.trim(),
    );
  }

  private async resumePixaiJob(
    job: GenerationJobRecord,
    taskId: string,
  ): Promise<void> {
    const pixaiClient = this.pixaiClientFactory();
    updateJob(this.db, job.id, {
      status: "running",
      stage: "재연결 후 PixAI 상태 확인 중",
    });

    const finished = await pixaiClient.waitForTask(taskId, {
      intervalMs: this.pollIntervalMs,
      onUpdate: (t) => {
        updateJob(this.db, job.id, {
          stage: PIXAI_STATUS_LABEL[t.status] ?? `PixAI (${t.status})`,
        });
      },
    });

    await this.persistCompletedPixaiTask(
      job.id,
      finished,
      pixaiClient,
      job.targetType,
      job.targetId,
      undefined,
    );
  }

  private async persistCompletedPixaiTask(
    jobId: string,
    task: PixaiTask,
    pixaiClient: PixaiClient,
    targetType: string | null,
    targetId: string | null,
    promptUsed?: string,
  ): Promise<void> {
    updateJob(this.db, jobId, { stage: "결과 이미지 로컬 저장 중" });

    let asset: MediaAssetRecord | null = getMediaAssetByPixaiTaskId(
      this.db,
      task.id,
    );

    if (!asset) {
      let imageUrl = task.outputs?.mediaUrls?.find(
        (u): u is string => typeof u === "string" && u.length > 0,
      );

      // Inpaint tasks may return mediaIds without pre-populated mediaUrls; resolve via batchGetMedia.
      if (!imageUrl && task.outputs?.mediaIds?.[0]) {
        const mediaList = await pixaiClient.batchGetMedia([
          task.outputs.mediaIds[0],
        ]);
        const first = mediaList[0];
        imageUrl =
          first?.urls?.find((u) => u.variant === "PUBLIC")?.url ??
          first?.urls?.[0]?.url ??
          first?.fileUrl ??
          undefined;
      }

      if (!imageUrl) {
        throw new JobValidationError(
          `PixAI task ${task.id} completed without output media URLs.`,
          "NO_OUTPUT_MEDIA",
          502,
        );
      }

      asset = await this.mediaStore.downloadAndSaveFromUrl(imageUrl, {
        source: "pixai",
        pixaiMediaId: task.outputs?.mediaIds?.[0] ?? null,
        pixaiTaskId: task.id,
      });
    }

    if (targetId) {
      switch (targetType) {
        case "background":
          updateBackground(this.db, targetId, { referenceMediaId: asset.id });
          break;
        case "element":
          updateElement(this.db, targetId, { referenceMediaId: asset.id });
          break;
        case "character-sheet":
          updateCharacter(this.db, targetId, { sheetMediaId: asset.id });
          break;
        case "character-variation":
          updateCharacterVariation(this.db, targetId, { sheetMediaId: asset.id });
          break;
        case "character-extra":
          addCharacterExtraMedia(this.db, targetId, asset.id);
          break;
        case "illustration":
          updateIllustration(this.db, targetId, {
            resultMediaId: asset.id,
            pixaiTaskId: task.id,
            status: "completed",
          });
          break;
        case "manga-panel":
          updateMangaPanel(this.db, targetId, {
            resultMediaId: asset.id,
            pixaiTaskId: task.id,
            status: "completed",
          });
          break;
        case "manga-panel-edit":
          updateMangaPanel(this.db, targetId, {
            editedMediaId: asset.id,
            pixaiTaskId: task.id,
            status: "completed",
          });
          break;
      }
    }

    updateJob(this.db, jobId, {
      status: "completed",
      stage: "완료",
      result: {
        summary: "이미지 생성 및 로컬 영구 저장 완료",
        mediaId: asset.id,
        mediaUrl: `/api/media/${asset.id}`,
        taskId: task.id,
        ...(typeof task.paidQuota === "number" ? { paidQuota: task.paidQuota } : {}),
        ...(promptUsed ? { promptUsed } : {}),
      },
    });
  }
}
