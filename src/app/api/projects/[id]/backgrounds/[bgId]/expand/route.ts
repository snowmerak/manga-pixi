import { NextResponse } from "next/server";

import {
  createElement,
  updateBackground,
  type BackgroundElementRecord,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { getLlmService } from "@/lib/llm/server";
import { expandBackgroundDescription } from "@/lib/studio";
import { apiErrorResponse, parseJsonBody } from "../../../../../_lib/http";
import {
  readLocalMediaAsLlmPart,
  requireBackground,
  requireProject,
} from "../../../_lib/guards";

interface ExpandBackgroundBody {
  providerId?: unknown;
  model?: unknown;
  brief?: unknown;
  useReferenceImage?: unknown;
  saveSuggestedElements?: unknown;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; bgId: string }> },
) {
  try {
    const { id, bgId } = await context.params;
    const db = getDb();
    const project = requireProject(db, id);
    const background = requireBackground(db, id, bgId);

    const body = await parseJsonBody<ExpandBackgroundBody>(request).catch(
      () => ({}) as ExpandBackgroundBody,
    );

    const brief =
      typeof body.brief === "string" && body.brief.trim()
        ? body.brief.trim()
        : background.brief || background.name;

    const referenceImage =
      body.useReferenceImage === true
        ? readLocalMediaAsLlmPart(background.referenceMediaId)
        : undefined;

    const expanded = await expandBackgroundDescription(getLlmService(), {
      project,
      name: background.name,
      brief,
      existingDescription: background.detailedDescription || undefined,
      referenceImage,
      providerId: typeof body.providerId === "string" ? body.providerId : undefined,
      model: typeof body.model === "string" ? body.model : undefined,
    });

    const updated = updateBackground(db, bgId, {
      brief,
      detailedDescription: expanded.detailedDescription,
      promptFragments: expanded.promptFragments,
      lightingMood: expanded.lightingMood,
    });

    const createdElements: BackgroundElementRecord[] = [];
    if (body.saveSuggestedElements === true) {
      for (const el of expanded.suggestedElements) {
        createdElements.push(
          createElement(db, {
            projectId: id,
            backgroundId: bgId,
            category: el.category,
            name: el.name,
            detailedDescription: el.detailedDescription,
            promptFragments: el.promptFragments,
          }),
        );
      }
    }

    return NextResponse.json({
      ok: true,
      background: updated,
      suggestedElements: expanded.suggestedElements,
      createdElements,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
