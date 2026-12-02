import { NextResponse } from "next/server";

import { createCharacter, listCharactersByProject } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../_lib/http";
import { requireProject } from "../_lib/guards";

interface CreateCharacterBody {
  name?: unknown;
  role?: unknown;
  brief?: unknown;
  detailedDescription?: unknown;
  promptFragments?: unknown;
  sheetMediaId?: unknown;
  extraMediaIds?: unknown;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const characters = listCharactersByProject(db, id);
    return NextResponse.json({ ok: true, characters });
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

    const body = await parseJsonBody<CreateCharacterBody>(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      throw new HttpValidationError("`name` is required.");
    }

    const extraMediaIds = Array.isArray(body.extraMediaIds)
      ? body.extraMediaIds.filter((x): x is string => typeof x === "string")
      : [];

    const character = createCharacter(db, {
      projectId: id,
      name,
      role: typeof body.role === "string" ? body.role : "",
      brief: typeof body.brief === "string" ? body.brief : "",
      detailedDescription:
        typeof body.detailedDescription === "string" ? body.detailedDescription : "",
      promptFragments:
        typeof body.promptFragments === "string" ? body.promptFragments : "",
      sheetMediaId: typeof body.sheetMediaId === "string" ? body.sheetMediaId : null,
      extraMediaIds,
    });

    return NextResponse.json({ ok: true, character }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
