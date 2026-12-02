import { NextResponse } from "next/server";

import {
  BACKGROUND_ELEMENT_CATEGORIES,
  deleteElement,
  updateElement,
  type BackgroundElementCategory,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../_lib/http";
import {
  requireBackground,
  requireElement,
  requireProject,
} from "../../_lib/guards";

interface UpdateElementBody {
  backgroundId?: unknown;
  category?: unknown;
  name?: unknown;
  detailedDescription?: unknown;
  promptFragments?: unknown;
  referenceMediaId?: unknown;
}

function isElementCategory(value: unknown): value is BackgroundElementCategory {
  return (
    typeof value === "string" &&
    (BACKGROUND_ELEMENT_CATEGORIES as readonly string[]).includes(value)
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; elementId: string }> },
) {
  try {
    const { id, elementId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const element = requireElement(db, id, elementId);
    return NextResponse.json({ ok: true, element });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; elementId: string }> },
) {
  try {
    const { id, elementId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireElement(db, id, elementId);

    const body = await parseJsonBody<UpdateElementBody>(request);
    if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) {
      throw new HttpValidationError("`name` cannot be empty.");
    }
    if (body.category !== undefined && !isElementCategory(body.category)) {
      throw new HttpValidationError(
        `\`category\` must be one of: ${BACKGROUND_ELEMENT_CATEGORIES.join(", ")}.`,
      );
    }
    if (typeof body.backgroundId === "string" && body.backgroundId.trim()) {
      requireBackground(db, id, body.backgroundId.trim());
    }

    const updated = updateElement(db, elementId, {
      ...(body.backgroundId === null || typeof body.backgroundId === "string"
        ? {
            backgroundId:
              typeof body.backgroundId === "string"
                ? body.backgroundId.trim() || null
                : null,
          }
        : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(typeof body.detailedDescription === "string"
        ? { detailedDescription: body.detailedDescription }
        : {}),
      ...(typeof body.promptFragments === "string"
        ? { promptFragments: body.promptFragments }
        : {}),
      ...(body.referenceMediaId === null || typeof body.referenceMediaId === "string"
        ? { referenceMediaId: body.referenceMediaId }
        : {}),
    });

    return NextResponse.json({ ok: true, element: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; elementId: string }> },
) {
  try {
    const { id, elementId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireElement(db, id, elementId);
    deleteElement(db, elementId);
    return NextResponse.json({ ok: true, deletedId: elementId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
