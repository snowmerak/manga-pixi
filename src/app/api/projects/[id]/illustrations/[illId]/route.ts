import { NextResponse } from "next/server";

import {
  deleteIllustration,
  normalizeStringRecord,
  updateIllustration,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../_lib/http";
import { requireIllustration, requireProject } from "../../_lib/guards";

interface UpdateIllustrationBody {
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
  context: { params: Promise<{ id: string; illId: string }> },
) {
  try {
    const { id, illId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const illustration = requireIllustration(db, id, illId);
    return NextResponse.json({ ok: true, illustration });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; illId: string }> },
) {
  try {
    const { id, illId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireIllustration(db, id, illId);

    const body = await parseJsonBody<UpdateIllustrationBody>(request);
    if (body.title !== undefined && (typeof body.title !== "string" || !body.title.trim())) {
      throw new HttpValidationError("`title` cannot be empty.");
    }

    const updated = updateIllustration(db, illId, {
      ...(typeof body.title === "string" ? { title: body.title } : {}),
      ...(body.backgroundId === null || typeof body.backgroundId === "string"
        ? {
            backgroundId:
              typeof body.backgroundId === "string"
                ? body.backgroundId.trim() || null
                : null,
          }
        : {}),
      ...(Array.isArray(body.characterIds)
        ? {
            characterIds: body.characterIds.filter(
              (x): x is string => typeof x === "string",
            ),
          }
        : {}),
      ...(body.characterVariations &&
      typeof body.characterVariations === "object" &&
      !Array.isArray(body.characterVariations)
        ? {
            characterVariations: normalizeStringRecord(
              body.characterVariations as Record<string, string>,
            ),
          }
        : {}),
      ...(Array.isArray(body.elementIds)
        ? {
            elementIds: body.elementIds.filter(
              (x): x is string => typeof x === "string",
            ),
          }
        : {}),
      ...(typeof body.placementNotes === "string"
        ? { placementNotes: body.placementNotes }
        : {}),
      ...(Array.isArray(body.contextMediaIds)
        ? {
            contextMediaIds: body.contextMediaIds.filter(
              (x): x is string => typeof x === "string",
            ),
          }
        : {}),
      ...(typeof body.compiledPrompt === "string"
        ? { compiledPrompt: body.compiledPrompt }
        : {}),
      ...(typeof body.negativePrompt === "string"
        ? { negativePrompt: body.negativePrompt }
        : {}),
      ...(typeof body.aspectRatio === "string" ? { aspectRatio: body.aspectRatio } : {}),
    });

    return NextResponse.json({ ok: true, illustration: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; illId: string }> },
) {
  try {
    const { id, illId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireIllustration(db, id, illId);
    deleteIllustration(db, illId);
    return NextResponse.json({ ok: true, deletedId: illId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
