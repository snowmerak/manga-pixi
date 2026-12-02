import { NextResponse } from "next/server";

import { deleteBackground, updateBackground } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../_lib/http";
import { requireBackground, requireProject } from "../../_lib/guards";

interface UpdateBackgroundBody {
  name?: unknown;
  brief?: unknown;
  detailedDescription?: unknown;
  promptFragments?: unknown;
  lightingMood?: unknown;
  colorPaletteJson?: unknown;
  referenceMediaId?: unknown;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; bgId: string }> },
) {
  try {
    const { id, bgId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const background = requireBackground(db, id, bgId);
    return NextResponse.json({ ok: true, background });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; bgId: string }> },
) {
  try {
    const { id, bgId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireBackground(db, id, bgId);

    const body = await parseJsonBody<UpdateBackgroundBody>(request);
    if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) {
      throw new HttpValidationError("`name` cannot be empty.");
    }

    const updated = updateBackground(db, bgId, {
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(typeof body.brief === "string" ? { brief: body.brief } : {}),
      ...(typeof body.detailedDescription === "string"
        ? { detailedDescription: body.detailedDescription }
        : {}),
      ...(typeof body.promptFragments === "string"
        ? { promptFragments: body.promptFragments }
        : {}),
      ...(typeof body.lightingMood === "string" ? { lightingMood: body.lightingMood } : {}),
      ...(body.colorPaletteJson === null || typeof body.colorPaletteJson === "string"
        ? { colorPaletteJson: body.colorPaletteJson }
        : {}),
      ...(body.referenceMediaId === null || typeof body.referenceMediaId === "string"
        ? { referenceMediaId: body.referenceMediaId }
        : {}),
    });

    return NextResponse.json({ ok: true, background: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; bgId: string }> },
) {
  try {
    const { id, bgId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireBackground(db, id, bgId);
    deleteBackground(db, bgId);
    return NextResponse.json({ ok: true, deletedId: bgId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
