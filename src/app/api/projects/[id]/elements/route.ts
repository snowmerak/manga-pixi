import { NextResponse } from "next/server";

import {
  BACKGROUND_ELEMENT_CATEGORIES,
  createElement,
  listElementsByProject,
  type BackgroundElementCategory,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../_lib/http";
import { requireBackground, requireProject } from "../_lib/guards";

interface CreateElementBody {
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
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    requireProject(db, id);

    const url = new URL(request.url);
    const backgroundId = url.searchParams.get("backgroundId") ?? undefined;
    const elements = listElementsByProject(db, id, { backgroundId });
    return NextResponse.json({ ok: true, elements });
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

    const body = await parseJsonBody<CreateElementBody>(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      throw new HttpValidationError("`name` is required.");
    }

    const category: BackgroundElementCategory =
      body.category === undefined
        ? "prop"
        : isElementCategory(body.category)
          ? body.category
          : (() => {
              throw new HttpValidationError(
                `\`category\` must be one of: ${BACKGROUND_ELEMENT_CATEGORIES.join(", ")}.`,
              );
            })();

    const backgroundId =
      typeof body.backgroundId === "string" && body.backgroundId.trim()
        ? body.backgroundId.trim()
        : null;
    if (backgroundId) {
      requireBackground(db, id, backgroundId);
    }

    const element = createElement(db, {
      projectId: id,
      backgroundId,
      category,
      name,
      detailedDescription:
        typeof body.detailedDescription === "string" ? body.detailedDescription : "",
      promptFragments:
        typeof body.promptFragments === "string" ? body.promptFragments : "",
      referenceMediaId:
        typeof body.referenceMediaId === "string" ? body.referenceMediaId : null,
    });

    return NextResponse.json({ ok: true, element }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
