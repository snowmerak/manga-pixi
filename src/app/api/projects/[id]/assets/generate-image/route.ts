import { NextResponse } from "next/server";

import { getBackgroundById } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  PIXAI_ASPECT_RATIOS,
  PIXAI_INFERENCE_MODES,
  PIXAI_MODELS,
  type CreateImageRequest,
  type PixaiAspectRatio,
  type PixaiInferenceMode,
} from "@/lib/pixai";
import { getPixaiClient } from "@/lib/pixai/server";
import { getMediaStore } from "@/lib/storage/server";
import {
  buildBackgroundReferencePrompt,
  buildCharacterSheetPrompt,
  buildElementReferencePrompt,
} from "@/lib/studio";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../_lib/http";
import {
  requireBackground,
  requireCharacter,
  requireElement,
  requireProject,
} from "../../_lib/guards";

const TARGET_TYPES = [
  "background",
  "element",
  "character-sheet",
  "character-extra",
] as const;
type AssetTargetType = (typeof TARGET_TYPES)[number];

interface GenerateAssetImageBody {
  targetType?: unknown;
  targetId?: unknown;
  promptOverride?: unknown;
  negativePrompt?: unknown;
  aspectRatio?: unknown;
  contextMediaIds?: unknown;
  mode?: unknown;
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

const DEFAULT_ASPECT_BY_TARGET: Record<AssetTargetType, PixaiAspectRatio> = {
  background: "16:9",
  element: "1:1",
  "character-sheet": "16:9",
  "character-extra": "3:4",
};

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    const project = requireProject(db, id);
    const body = await parseJsonBody<GenerateAssetImageBody>(request);

    if (!isOneOf<AssetTargetType>(body.targetType, TARGET_TYPES)) {
      throw new HttpValidationError(
        `\`targetType\` must be one of: ${TARGET_TYPES.join(", ")}.`,
      );
    }

    const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
    if (!targetId) {
      throw new HttpValidationError("`targetId` is required.");
    }

    let autoPrompt = "";
    switch (body.targetType) {
      case "background": {
        const bg = requireBackground(db, id, targetId);
        autoPrompt = buildBackgroundReferencePrompt({ project, background: bg });
        break;
      }
      case "element": {
        const el = requireElement(db, id, targetId);
        const parentBg = el.backgroundId ? getBackgroundById(db, el.backgroundId) : null;
        autoPrompt = buildElementReferencePrompt({
          project,
          element: el,
          background: parentBg,
        });
        break;
      }
      case "character-sheet":
      case "character-extra": {
        const ch = requireCharacter(db, id, targetId);
        autoPrompt = buildCharacterSheetPrompt({ project, character: ch });
        break;
      }
    }

    const promptUsed =
      typeof body.promptOverride === "string" && body.promptOverride.trim()
        ? body.promptOverride.trim()
        : autoPrompt;

    if (!promptUsed) {
      throw new HttpValidationError("Prompt cannot be empty.");
    }

    const defaultNeg =
      body.targetType === "background" || body.targetType === "element"
        ? "lowres, worst quality, low quality, bad anatomy, watermark, signature, people, person, character, 1girl, 1boy"
        : "lowres, worst quality, low quality, bad anatomy, watermark, signature";

    const negativePrompt =
      typeof body.negativePrompt === "string" && body.negativePrompt.trim()
        ? body.negativePrompt.trim()
        : defaultNeg;

    const aspectRatio = isOneOf<PixaiAspectRatio>(body.aspectRatio, PIXAI_ASPECT_RATIOS)
      ? body.aspectRatio
      : DEFAULT_ASPECT_BY_TARGET[body.targetType];

    const pixaiClient = getPixaiClient();
    const mediaStore = getMediaStore();

    const localContextIds = Array.isArray(body.contextMediaIds)
      ? body.contextMediaIds
          .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          .slice(0, 3)
      : [];

    const modelVersionId = project.pixaiModelVersionId || PIXAI_MODELS.TSUBAKI_3;
    const contextImages: string[] = [];
    if (localContextIds.length > 0 && modelVersionId === PIXAI_MODELS.TSUBAKI_3) {
      for (const localMediaId of localContextIds) {
        const pixaiMediaId = await mediaStore.ensurePixaiMediaId(
          localMediaId,
          pixaiClient,
        );
        contextImages.push(pixaiMediaId);
      }
    }

    const payload: CreateImageRequest = {
      modelVersionId,
      prompt: promptUsed,
      negativePrompt,
      aspectRatio,
      promptHelper: "disable",
      ...(contextImages.length > 0 ? { contextImages } : {}),
      ...(isOneOf<PixaiInferenceMode>(body.mode, PIXAI_INFERENCE_MODES)
        ? { mode: body.mode }
        : {}),
    };

    const task = await pixaiClient.createImage(payload);
    return NextResponse.json({ ok: true, task, promptUsed }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
