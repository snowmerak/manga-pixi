import { NextResponse } from "next/server";

import {
  deleteProject,
  getMediaAssetById,
  getProjectById,
  PROJECT_MODES,
  updateProject,
  type ProjectMode,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import {
  validatePixaiStyleInput,
  validateProjectPixaiLorasInput,
} from "@/lib/pixai";
import {
  apiErrorResponse,
  HttpValidationError,
  parseJsonBody,
} from "../../_lib/http";

interface UpdateProjectBody {
  title?: unknown;
  mode?: unknown;
  synopsis?: unknown;
  styleNotes?: unknown;
  pixaiModelVersionId?: unknown;
  pixaiStyle?: unknown;
  pixaiLoras?: unknown;
  styleReferenceMediaId?: unknown;
}

function isProjectMode(value: unknown): value is ProjectMode {
  return (
    typeof value === "string" &&
    (PROJECT_MODES as readonly string[]).includes(value)
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const project = getProjectById(getDb(), id);
    if (!project) {
      throw new HttpValidationError(`Project "${id}" not found.`, "NOT_FOUND", 404);
    }
    return NextResponse.json({ ok: true, project });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody<UpdateProjectBody>(request);

    if (body.mode !== undefined && !isProjectMode(body.mode)) {
      throw new HttpValidationError(
        `\`mode\` must be one of: ${PROJECT_MODES.join(", ")}.`,
      );
    }
    if (body.title !== undefined && (typeof body.title !== "string" || !body.title.trim())) {
      throw new HttpValidationError("`title` cannot be empty.");
    }

    const db = getDb();
    let parsedPixaiStyle: ReturnType<typeof validatePixaiStyleInput> | undefined;
    let parsedPixaiLoras:
      | ReturnType<typeof validateProjectPixaiLorasInput>
      | undefined;

    try {
      if (body.pixaiStyle !== undefined) {
        parsedPixaiStyle = validatePixaiStyleInput(body.pixaiStyle);
      }
      if (body.pixaiLoras !== undefined) {
        parsedPixaiLoras = validateProjectPixaiLorasInput(body.pixaiLoras);
      }
    } catch (err) {
      throw new HttpValidationError(
        err instanceof Error ? err.message : "Invalid style/LoRA configuration.",
      );
    }

    let parsedStyleReferenceMediaId: string | null | undefined;
    if (body.styleReferenceMediaId !== undefined) {
      if (
        body.styleReferenceMediaId === null ||
        body.styleReferenceMediaId === ""
      ) {
        parsedStyleReferenceMediaId = null;
      } else if (typeof body.styleReferenceMediaId === "string") {
        const mediaId = body.styleReferenceMediaId.trim();
        if (!getMediaAssetById(db, mediaId)) {
          throw new HttpValidationError(
            `Media asset "${mediaId}" not found.`,
            "MEDIA_NOT_FOUND",
            400,
          );
        }
        parsedStyleReferenceMediaId = mediaId;
      } else {
        throw new HttpValidationError(
          "`styleReferenceMediaId` must be a string or null.",
        );
      }
    }

    const updated = updateProject(db, id, {
      ...(typeof body.title === "string" ? { title: body.title } : {}),
      ...(body.mode !== undefined ? { mode: body.mode } : {}),
      ...(typeof body.synopsis === "string" ? { synopsis: body.synopsis } : {}),
      ...(typeof body.styleNotes === "string" ? { styleNotes: body.styleNotes } : {}),
      ...(typeof body.pixaiModelVersionId === "string"
        ? { pixaiModelVersionId: body.pixaiModelVersionId }
        : {}),
      ...(parsedPixaiStyle !== undefined ? { pixaiStyle: parsedPixaiStyle } : {}),
      ...(parsedPixaiLoras !== undefined ? { pixaiLoras: parsedPixaiLoras } : {}),
      ...(parsedStyleReferenceMediaId !== undefined
        ? { styleReferenceMediaId: parsedStyleReferenceMediaId }
        : {}),
    });

    if (!updated) {
      throw new HttpValidationError(`Project "${id}" not found.`, "NOT_FOUND", 404);
    }

    return NextResponse.json({ ok: true, project: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const deleted = deleteProject(getDb(), id);
    if (!deleted) {
      throw new HttpValidationError(`Project "${id}" not found.`, "NOT_FOUND", 404);
    }
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
