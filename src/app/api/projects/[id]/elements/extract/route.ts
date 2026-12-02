import { NextResponse } from "next/server";

import { createElement, type BackgroundElementRecord } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { getLlmService } from "@/lib/llm/server";
import { extractBackgroundElements } from "@/lib/studio";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../_lib/http";
import {
  readLocalMediaAsLlmPart,
  requireBackground,
  requireProject,
} from "../../_lib/guards";

interface ExtractElementsBody {
  backgroundId?: unknown;
  focusHint?: unknown;
  useReferenceImage?: unknown;
  save?: unknown;
  providerId?: unknown;
  model?: unknown;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    const project = requireProject(db, id);

    const body = await parseJsonBody<ExtractElementsBody>(request);
    const backgroundId =
      typeof body.backgroundId === "string" ? body.backgroundId.trim() : "";
    if (!backgroundId) {
      throw new HttpValidationError("`backgroundId` is required.");
    }

    const background = requireBackground(db, id, backgroundId);
    const referenceImage =
      body.useReferenceImage !== false
        ? readLocalMediaAsLlmPart(background.referenceMediaId)
        : undefined;

    const extracted = await extractBackgroundElements(getLlmService(), {
      project,
      background,
      referenceImage,
      focusHint: typeof body.focusHint === "string" ? body.focusHint.trim() : undefined,
      providerId: typeof body.providerId === "string" ? body.providerId : undefined,
      model: typeof body.model === "string" ? body.model : undefined,
    });

    const shouldSave = body.save !== false;
    const savedElements: BackgroundElementRecord[] = [];
    if (shouldSave) {
      for (const item of extracted.elements) {
        savedElements.push(
          createElement(db, {
            projectId: id,
            backgroundId,
            category: item.category,
            name: item.name,
            detailedDescription: item.detailedDescription,
            promptFragments: item.promptFragments,
          }),
        );
      }
    }

    return NextResponse.json({
      ok: true,
      suggested: extracted.elements,
      elements: savedElements,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
