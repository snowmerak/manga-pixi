import { NextResponse } from "next/server";

import { listJobs } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { type AssetJobTargetType, type EnqueueJobInput } from "@/lib/jobs";
import { getJobRunner } from "@/lib/jobs/server";
import {
  PIXAI_ASPECT_RATIOS,
  PIXAI_INFERENCE_MODES,
  type PixaiAspectRatio,
  type PixaiInferenceMode,
} from "@/lib/pixai";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../_lib/http";

const ASSET_TARGETS: readonly AssetJobTargetType[] = [
  "background",
  "element",
  "character-sheet",
  "character-extra",
];

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

function requireString(value: unknown, field: string): string {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) {
    throw new HttpValidationError(`\`${field}\` is required.`);
  }
  return s;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function optionalStringRecord(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof k === "string" && k.trim() && typeof v === "string" && v.trim()) {
      out[k.trim()] = v.trim();
    }
  }
  return out;
}

function parseEnqueueInput(raw: Record<string, unknown>): EnqueueJobInput {
  switch (raw.kind) {
    case "llm-expand-background":
      return {
        kind: "llm-expand-background",
        projectId: requireString(raw.projectId, "projectId"),
        backgroundId: requireString(raw.backgroundId, "backgroundId"),
        providerId: optionalString(raw.providerId),
        model: optionalString(raw.model),
        brief: optionalString(raw.brief),
        useReferenceImage: raw.useReferenceImage === true,
        saveSuggestedElements: raw.saveSuggestedElements === true,
      };

    case "llm-extract-elements":
      return {
        kind: "llm-extract-elements",
        projectId: requireString(raw.projectId, "projectId"),
        backgroundId: requireString(raw.backgroundId, "backgroundId"),
        focusHint: optionalString(raw.focusHint),
        useReferenceImage: raw.useReferenceImage !== false,
        providerId: optionalString(raw.providerId),
        model: optionalString(raw.model),
      };

    case "llm-expand-character":
      return {
        kind: "llm-expand-character",
        projectId: requireString(raw.projectId, "projectId"),
        characterId: requireString(raw.characterId, "characterId"),
        providerId: optionalString(raw.providerId),
        model: optionalString(raw.model),
        brief: optionalString(raw.brief),
        useSheetImage: raw.useSheetImage === true,
      };

    case "llm-expand-character-variation":
      return {
        kind: "llm-expand-character-variation",
        projectId: requireString(raw.projectId, "projectId"),
        characterId: requireString(raw.characterId, "characterId"),
        variationId: requireString(raw.variationId, "variationId"),
        brief: optionalString(raw.brief),
        useBaseSheetImage: raw.useBaseSheetImage !== false,
        providerId: optionalString(raw.providerId),
        model: optionalString(raw.model),
      };

    case "pixai-generate-character-variation":
      return {
        kind: "pixai-generate-character-variation",
        projectId: requireString(raw.projectId, "projectId"),
        characterId: requireString(raw.characterId, "characterId"),
        variationId: requireString(raw.variationId, "variationId"),
        promptOverride: optionalString(raw.promptOverride),
        negativePrompt: optionalString(raw.negativePrompt),
        aspectRatio: isOneOf<PixaiAspectRatio>(raw.aspectRatio, PIXAI_ASPECT_RATIOS)
          ? raw.aspectRatio
          : undefined,
        useBaseSheetReference:
          typeof raw.useBaseSheetReference === "boolean"
            ? raw.useBaseSheetReference
            : undefined,
        useProjectStyleReference:
          typeof raw.useProjectStyleReference === "boolean"
            ? raw.useProjectStyleReference
            : undefined,
        mode: isOneOf<PixaiInferenceMode>(raw.mode, PIXAI_INFERENCE_MODES)
          ? raw.mode
          : undefined,
      };

    case "pixai-generate-asset": {
      if (!isOneOf<AssetJobTargetType>(raw.targetType, ASSET_TARGETS)) {
        throw new HttpValidationError(
          `\`targetType\` must be one of: ${ASSET_TARGETS.join(", ")}.`,
        );
      }
      return {
        kind: "pixai-generate-asset",
        projectId: requireString(raw.projectId, "projectId"),
        targetType: raw.targetType,
        targetId: requireString(raw.targetId, "targetId"),
        promptOverride: optionalString(raw.promptOverride),
        negativePrompt: optionalString(raw.negativePrompt),
        aspectRatio: isOneOf<PixaiAspectRatio>(raw.aspectRatio, PIXAI_ASPECT_RATIOS)
          ? raw.aspectRatio
          : undefined,
        contextMediaIds: Array.isArray(raw.contextMediaIds)
          ? raw.contextMediaIds.filter((x): x is string => typeof x === "string")
          : undefined,
        useProjectStyleReference:
          typeof raw.useProjectStyleReference === "boolean"
            ? raw.useProjectStyleReference
            : undefined,
        mode: isOneOf<PixaiInferenceMode>(raw.mode, PIXAI_INFERENCE_MODES)
          ? raw.mode
          : undefined,
      };
    }

    case "pixai-quick-image":
      return {
        kind: "pixai-quick-image",
        prompt: requireString(raw.prompt, "prompt"),
        negativePrompt: optionalString(raw.negativePrompt),
        modelVersionId: optionalString(raw.modelVersionId),
        aspectRatio: isOneOf<PixaiAspectRatio>(raw.aspectRatio, PIXAI_ASPECT_RATIOS)
          ? raw.aspectRatio
          : undefined,
        mode: isOneOf<PixaiInferenceMode>(raw.mode, PIXAI_INFERENCE_MODES)
          ? raw.mode
          : undefined,
      };

    case "llm-compile-illustration":
      return {
        kind: "llm-compile-illustration",
        projectId: requireString(raw.projectId, "projectId"),
        illustrationId: requireString(raw.illustrationId, "illustrationId"),
        providerId: optionalString(raw.providerId),
        model: optionalString(raw.model),
      };

    case "pixai-generate-illustration":
      return {
        kind: "pixai-generate-illustration",
        projectId: requireString(raw.projectId, "projectId"),
        illustrationId: requireString(raw.illustrationId, "illustrationId"),
        mode: isOneOf<PixaiInferenceMode>(raw.mode, PIXAI_INFERENCE_MODES)
          ? raw.mode
          : undefined,
      };

    case "llm-plan-manga-page":
      return {
        kind: "llm-plan-manga-page",
        projectId: requireString(raw.projectId, "projectId"),
        pageId: requireString(raw.pageId, "pageId"),
        plotBrief: requireString(raw.plotBrief, "plotBrief"),
        backgroundId: optionalString(raw.backgroundId),
        characterIds: Array.isArray(raw.characterIds)
          ? raw.characterIds.filter((x): x is string => typeof x === "string")
          : undefined,
        characterVariations: optionalStringRecord(raw.characterVariations),
        elementIds: Array.isArray(raw.elementIds)
          ? raw.elementIds.filter((x): x is string => typeof x === "string")
          : undefined,
        providerId: optionalString(raw.providerId),
        model: optionalString(raw.model),
      };

    case "llm-compile-panel":
      return {
        kind: "llm-compile-panel",
        projectId: requireString(raw.projectId, "projectId"),
        pageId: requireString(raw.pageId, "pageId"),
        panelId: requireString(raw.panelId, "panelId"),
        providerId: optionalString(raw.providerId),
        model: optionalString(raw.model),
      };

    case "pixai-generate-panel":
      return {
        kind: "pixai-generate-panel",
        projectId: requireString(raw.projectId, "projectId"),
        pageId: requireString(raw.pageId, "pageId"),
        panelId: requireString(raw.panelId, "panelId"),
        mode: isOneOf<PixaiInferenceMode>(raw.mode, PIXAI_INFERENCE_MODES)
          ? raw.mode
          : undefined,
      };

    case "pixai-inpaint-panel": {
      const fillType = raw.fillType === "outpaint" ? "outpaint" : "inpaint";
      return {
        kind: "pixai-inpaint-panel",
        projectId: requireString(raw.projectId, "projectId"),
        pageId: requireString(raw.pageId, "pageId"),
        panelId: requireString(raw.panelId, "panelId"),
        baseMediaId: requireString(raw.baseMediaId, "baseMediaId"),
        fillType,
        prompt: typeof raw.prompt === "string" ? raw.prompt.trim() : "",
        strength: typeof raw.strength === "number" ? raw.strength : undefined,
        maskMediaId: optionalString(raw.maskMediaId),
        maskedImageMediaId: optionalString(raw.maskedImageMediaId),
      };
    }

    default:
      throw new HttpValidationError("Unsupported or missing job `kind`.");
  }
}

export async function GET(request: Request) {
  try {
    const runner = getJobRunner();
    runner.reconcileOrphanedJobs();

    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId")?.trim() || undefined;
    const rawLimit = Number(url.searchParams.get("limit") ?? "40");
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 40;

    const jobs = listJobs(getDb(), { projectId, limit });
    const activeCount = jobs.filter(
      (j) => j.status === "queued" || j.status === "running",
    ).length;

    return NextResponse.json({ ok: true, jobs, activeCount });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await parseJsonBody<Record<string, unknown>>(request);
    const input = parseEnqueueInput(raw);
    const job = getJobRunner().enqueue(input);
    return NextResponse.json({ ok: true, job }, { status: 202 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
