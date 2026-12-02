import { NextResponse } from "next/server";

import {
  CHARACTER_VARIATION_CATEGORIES,
  deleteCharacterVariation,
  isCharacterVariationCategory,
  updateCharacterVariation,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../../../_lib/http";
import {
  requireCharacterVariation,
  requireProject,
} from "../../../../_lib/guards";

interface UpdateVariationBody {
  name?: unknown;
  category?: unknown;
  brief?: unknown;
  detailedDescription?: unknown;
  promptFragments?: unknown;
  sheetMediaId?: unknown;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; charId: string; varId: string }> },
) {
  try {
    const { id, charId, varId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const variation = requireCharacterVariation(db, id, charId, varId);
    return NextResponse.json({ ok: true, variation });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; charId: string; varId: string }> },
) {
  try {
    const { id, charId, varId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireCharacterVariation(db, id, charId, varId);

    const body = await parseJsonBody<UpdateVariationBody>(request);
    if (
      body.name !== undefined &&
      (typeof body.name !== "string" || !body.name.trim())
    ) {
      throw new HttpValidationError("`name` cannot be empty.");
    }
    if (
      body.category !== undefined &&
      !isCharacterVariationCategory(body.category)
    ) {
      throw new HttpValidationError(
        `\`category\` must be one of: ${CHARACTER_VARIATION_CATEGORIES.join(", ")}.`,
      );
    }

    const updated = updateCharacterVariation(db, varId, {
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(body.category !== undefined && isCharacterVariationCategory(body.category)
        ? { category: body.category }
        : {}),
      ...(typeof body.brief === "string" ? { brief: body.brief } : {}),
      ...(typeof body.detailedDescription === "string"
        ? { detailedDescription: body.detailedDescription }
        : {}),
      ...(typeof body.promptFragments === "string"
        ? { promptFragments: body.promptFragments }
        : {}),
      ...(body.sheetMediaId === null || typeof body.sheetMediaId === "string"
        ? { sheetMediaId: body.sheetMediaId }
        : {}),
    });

    return NextResponse.json({ ok: true, variation: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; charId: string; varId: string }> },
) {
  try {
    const { id, charId, varId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireCharacterVariation(db, id, charId, varId);
    deleteCharacterVariation(db, varId);
    return NextResponse.json({ ok: true, deletedId: varId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
