import { NextResponse } from "next/server";

import {
  addCharacterExtraMedia,
  deleteCharacter,
  removeCharacterExtraMedia,
  updateCharacter,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../_lib/http";
import { requireCharacter, requireProject } from "../../_lib/guards";

interface UpdateCharacterBody {
  name?: unknown;
  role?: unknown;
  brief?: unknown;
  detailedDescription?: unknown;
  promptFragments?: unknown;
  sheetMediaId?: unknown;
  extraMediaIds?: unknown;
  addExtraMediaId?: unknown;
  removeExtraMediaId?: unknown;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; charId: string }> },
) {
  try {
    const { id, charId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const character = requireCharacter(db, id, charId);
    return NextResponse.json({ ok: true, character });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; charId: string }> },
) {
  try {
    const { id, charId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireCharacter(db, id, charId);

    const body = await parseJsonBody<UpdateCharacterBody>(request);
    if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) {
      throw new HttpValidationError("`name` cannot be empty.");
    }

    let updated = updateCharacter(db, charId, {
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(typeof body.role === "string" ? { role: body.role } : {}),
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
      ...(Array.isArray(body.extraMediaIds)
        ? {
            extraMediaIds: body.extraMediaIds.filter(
              (x): x is string => typeof x === "string",
            ),
          }
        : {}),
    });

    if (typeof body.addExtraMediaId === "string" && body.addExtraMediaId.trim()) {
      updated = addCharacterExtraMedia(db, charId, body.addExtraMediaId.trim());
    }
    if (typeof body.removeExtraMediaId === "string" && body.removeExtraMediaId.trim()) {
      updated = removeCharacterExtraMedia(db, charId, body.removeExtraMediaId.trim());
    }

    return NextResponse.json({ ok: true, character: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; charId: string }> },
) {
  try {
    const { id, charId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireCharacter(db, id, charId);
    deleteCharacter(db, charId);
    return NextResponse.json({ ok: true, deletedId: charId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
