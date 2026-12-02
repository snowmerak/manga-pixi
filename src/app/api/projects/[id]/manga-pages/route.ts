import { NextResponse } from "next/server";

import {
  createMangaPage,
  listMangaPagesByProject,
  MANGA_LAYOUT_TEMPLATE_IDS,
  type MangaLayoutTemplateId,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../../_lib/http";
import { requireProject } from "../_lib/guards";

interface CreateMangaPageBody {
  title?: unknown;
  pageNumber?: unknown;
  layoutTemplate?: unknown;
}

function isTemplateId(value: unknown): value is MangaLayoutTemplateId {
  return (
    typeof value === "string" &&
    (MANGA_LAYOUT_TEMPLATE_IDS as readonly string[]).includes(value)
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    requireProject(db, id);
    const pages = listMangaPagesByProject(db, id);
    return NextResponse.json({ ok: true, pages });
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

    const body = await parseJsonBody<CreateMangaPageBody>(request).catch(
      () => ({}) as CreateMangaPageBody,
    );

    if (body.layoutTemplate !== undefined && !isTemplateId(body.layoutTemplate)) {
      throw new HttpValidationError(
        `\`layoutTemplate\` must be one of: ${MANGA_LAYOUT_TEMPLATE_IDS.join(", ")}.`,
      );
    }

    const page = createMangaPage(db, {
      projectId: id,
      title: typeof body.title === "string" ? body.title : undefined,
      pageNumber: typeof body.pageNumber === "number" ? body.pageNumber : undefined,
      layoutTemplate: body.layoutTemplate,
    });

    return NextResponse.json({ ok: true, page }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
