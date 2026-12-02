import { NextResponse } from "next/server";

import {
  CHARACTER_VARIATION_CATEGORIES,
  createCharacterVariation,
  isCharacterVariationCategory,
  listVariationsByCharacter,
  type CharacterVariationCategory,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../../_lib/http";
import { requireCharacter, requireProject } from "../../../_lib/guards";

interface CreateVariationBody {
  name?: unknown;
  category?: unknown;
  brief?: unknown;
  detailedDescription?: unknown;
  promptFragments?: unknown;
  sheetMediaId?: unknown;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; charId: string }> },
) {
  try {
    const { id, charId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireCharacter(db, id, charId);
    const variations = listVariationsByCharacter(db, charId);
    return NextResponse.json({ ok: true, variations });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; charId: string }> },
) {
  try {
    const { id, charId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireCharacter(db, id, charId);

    const body = await parseJsonBody<CreateVariationBody>(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      throw new HttpValidationError("`name` is required.");
    }

    let category: CharacterVariationCategory = "outfit";
    if (body.category !== undefined) {
      if (!isCharacterVariationCategory(body.category)) {
        throw new HttpValidationError(
          `\`category\` must be one of: ${CHARACTER_VARIATION_CATEGORIES.join(", ")}.`,
        );
      }
      category = body.category;
    }

    const variation = createCharacterVariation(db, {
      projectId: id,
      characterId: charId,
      name,
      category,
      brief: typeof body.brief === "string" ? body.brief : "",
      detailedDescription:
        typeof body.detailedDescription === "string"
          ? body.detailedDescription
          : "",
      promptFragments:
        typeof body.promptFragments === "string" ? body.promptFragments : "",
      sheetMediaId:
        typeof body.sheetMediaId === "string" ? body.sheetMediaId : null,
    });

    return NextResponse.json({ ok: true, variation }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
