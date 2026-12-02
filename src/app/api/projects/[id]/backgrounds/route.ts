import { NextResponse } from "next/server";

import { createBackground, listBackgroundsByProject } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../_lib/http";
import { requireProject } from "../_lib/guards";

interface CreateBackgroundBody {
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
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const backgrounds = listBackgroundsByProject(db, id);
    return NextResponse.json({ ok: true, backgrounds });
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

    const body = await parseJsonBody<CreateBackgroundBody>(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      throw new HttpValidationError("`name` is required.");
    }

    const background = createBackground(db, {
      projectId: id,
      name,
      brief: typeof body.brief === "string" ? body.brief : "",
      detailedDescription:
        typeof body.detailedDescription === "string" ? body.detailedDescription : "",
      promptFragments:
        typeof body.promptFragments === "string" ? body.promptFragments : "",
      lightingMood: typeof body.lightingMood === "string" ? body.lightingMood : "",
      colorPaletteJson:
        typeof body.colorPaletteJson === "string" ? body.colorPaletteJson : null,
      referenceMediaId:
        typeof body.referenceMediaId === "string" ? body.referenceMediaId : null,
    });

    return NextResponse.json({ ok: true, background }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
