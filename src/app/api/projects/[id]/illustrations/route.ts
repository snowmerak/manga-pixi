import { NextResponse } from "next/server";

import {
  createIllustration,
  listIllustrationsByProject,
  normalizeStringRecord,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../_lib/http";
import { requireProject } from "../_lib/guards";

interface CreateIllustrationBody {
  title?: unknown;
  backgroundId?: unknown;
  characterIds?: unknown;
  characterVariations?: unknown;
  elementIds?: unknown;
  placementNotes?: unknown;
  contextMediaIds?: unknown;
  compiledPrompt?: unknown;
  negativePrompt?: unknown;
  aspectRatio?: unknown;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const illustrations = listIllustrationsByProject(db, id);
    return NextResponse.json({ ok: true, illustrations });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    requireProject(db, id);

    const body = await parseJsonBody<CreateIllustrationBody>(request);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
      throw new HttpValidationError("`title` is required.");
    }

    const illustration = createIllustration(db, {
      projectId: id,
      title,
      backgroundId:
        typeof body.backgroundId === "string" && body.backgroundId.trim()
          ? body.backgroundId.trim()
          : null,
      characterIds: Array.isArray(body.characterIds)
        ? body.characterIds.filter((x): x is string => typeof x === "string")
        : [],
      characterVariations: normalizeStringRecord(
        body.characterVariations as Record<string, string> | undefined,
      ),
      elementIds: Array.isArray(body.elementIds)
        ? body.elementIds.filter((x): x is string => typeof x === "string")
        : [],
      placementNotes:
        typeof body.placementNotes === "string" ? body.placementNotes : "",
      contextMediaIds: Array.isArray(body.contextMediaIds)
        ? body.contextMediaIds.filter((x): x is string => typeof x === "string")
        : [],
      compiledPrompt:
        typeof body.compiledPrompt === "string" ? body.compiledPrompt : "",
      negativePrompt:
        typeof body.negativePrompt === "string" ? body.negativePrompt : undefined,
      aspectRatio: typeof body.aspectRatio === "string" ? body.aspectRatio : "3:4",
    });

    return NextResponse.json({ ok: true, illustration }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
