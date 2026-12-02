import { NextResponse } from "next/server";

import {
  addCharacterExtraMedia,
  getMediaAssetByPixaiTaskId,
  updateBackground,
  updateCharacter,
  updateElement,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { getPixaiClient } from "@/lib/pixai/server";
import { getMediaStore } from "@/lib/storage/server";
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

interface AttachTaskBody {
  taskId?: unknown;
  targetType?: unknown;
  targetId?: unknown;
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const body = await parseJsonBody<AttachTaskBody>(request);

    const taskId = typeof body.taskId === "string" ? body.taskId.trim() : "";
    if (!taskId) {
      throw new HttpValidationError("`taskId` is required.");
    }

    if (!isOneOf<AssetTargetType>(body.targetType, TARGET_TYPES)) {
      throw new HttpValidationError(
        `\`targetType\` must be one of: ${TARGET_TYPES.join(", ")}.`,
      );
    }

    const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
    if (!targetId) {
      throw new HttpValidationError("`targetId` is required.");
    }

    // Validate ownership before downloading or saving
    if (body.targetType === "background") {
      requireBackground(db, id, targetId);
    } else if (body.targetType === "element") {
      requireElement(db, id, targetId);
    } else {
      requireCharacter(db, id, targetId);
    }

    let asset = getMediaAssetByPixaiTaskId(db, taskId);
    if (!asset) {
      const task = await getPixaiClient().getTask(taskId);
      if (task.status !== "completed") {
        throw new HttpValidationError(
          `PixAI task ${taskId} is not completed yet (status: ${task.status}).`,
          "TASK_NOT_COMPLETED",
          409,
        );
      }

      const imageUrl = task.outputs?.mediaUrls?.find(
        (u): u is string => typeof u === "string" && u.length > 0,
      );
      if (!imageUrl) {
        throw new HttpValidationError(
          `PixAI task ${taskId} completed without output media URLs.`,
          "NO_OUTPUT_MEDIA",
          502,
        );
      }

      asset = await getMediaStore().downloadAndSaveFromUrl(imageUrl, {
        source: "pixai",
        pixaiMediaId: task.outputs?.mediaIds?.[0] ?? null,
        pixaiTaskId: taskId,
      });
    }

    switch (body.targetType) {
      case "background":
        updateBackground(db, targetId, { referenceMediaId: asset.id });
        break;
      case "element":
        updateElement(db, targetId, { referenceMediaId: asset.id });
        break;
      case "character-sheet":
        updateCharacter(db, targetId, { sheetMediaId: asset.id });
        break;
      case "character-extra":
        addCharacterExtraMedia(db, targetId, asset.id);
        break;
    }

    return NextResponse.json({
      ok: true,
      asset,
      mediaUrl: `/api/media/${asset.id}`,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
