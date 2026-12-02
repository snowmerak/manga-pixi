import { NextResponse } from "next/server";

import {
  deleteMangaPage,
  MANGA_LAYOUT_TEMPLATE_IDS,
  updateMangaPage,
  type MangaLayoutTemplateId,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../../_lib/http";
import { requireMangaPage, requireProject } from "../../_lib/guards";

interface UpdateMangaPageBody {
  title?: unknown;
  pageNumber?: unknown;
  layoutTemplate?: unknown;
  exportedMediaId?: unknown;
}

function isTemplateId(value: unknown): value is MangaLayoutTemplateId {
  return (
    typeof value === "string" &&
    (MANGA_LAYOUT_TEMPLATE_IDS as readonly string[]).includes(value)
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; pageId: string }> },
) {
  try {
    const { id, pageId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const page = requireMangaPage(db, id, pageId);
    return NextResponse.json({ ok: true, page });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; pageId: string }> },
) {
  try {
    const { id, pageId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireMangaPage(db, id, pageId);

    const body = await parseJsonBody<UpdateMangaPageBody>(request);
    if (body.layoutTemplate !== undefined && !isTemplateId(body.layoutTemplate)) {
      throw new HttpValidationError(
        `\`layoutTemplate\` must be one of: ${MANGA_LAYOUT_TEMPLATE_IDS.join(", ")}.`,
      );
    }

    const updated = updateMangaPage(db, pageId, {
      ...(typeof body.title === "string" ? { title: body.title } : {}),
      ...(typeof body.pageNumber === "number" ? { pageNumber: body.pageNumber } : {}),
      ...(body.layoutTemplate !== undefined
        ? { layoutTemplate: body.layoutTemplate }
        : {}),
      ...(body.exportedMediaId === null || typeof body.exportedMediaId === "string"
        ? { exportedMediaId: body.exportedMediaId }
        : {}),
    });

    return NextResponse.json({ ok: true, page: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; pageId: string }> },
) {
  try {
    const { id, pageId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireMangaPage(db, id, pageId);
    deleteMangaPage(db, pageId);
    return NextResponse.json({ ok: true, deletedId: pageId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
