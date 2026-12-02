import { NextResponse } from "next/server";

import {
  createProject,
  listProjects,
  PROJECT_MODES,
  type ProjectMode,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { apiErrorResponse, HttpValidationError, parseJsonBody } from "../_lib/http";

interface CreateProjectBody {
  title?: unknown;
  mode?: unknown;
  synopsis?: unknown;
  styleNotes?: unknown;
  pixaiModelVersionId?: unknown;
}

function isProjectMode(value: unknown): value is ProjectMode {
  return (
    typeof value === "string" &&
    (PROJECT_MODES as readonly string[]).includes(value)
  );
}

export async function GET() {
  try {
    const projects = listProjects(getDb());
    return NextResponse.json({ ok: true, projects });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody<CreateProjectBody>(request);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
      throw new HttpValidationError("`title` is required.");
    }

    const mode: ProjectMode =
      body.mode === undefined
        ? "manga"
        : isProjectMode(body.mode)
          ? body.mode
          : (() => {
              throw new HttpValidationError(
                `\`mode\` must be one of: ${PROJECT_MODES.join(", ")}.`,
              );
            })();

    const project = createProject(getDb(), {
      title,
      mode,
      synopsis: typeof body.synopsis === "string" ? body.synopsis : "",
      styleNotes: typeof body.styleNotes === "string" ? body.styleNotes : "",
      pixaiModelVersionId:
        typeof body.pixaiModelVersionId === "string"
          ? body.pixaiModelVersionId
          : undefined,
    });

    return NextResponse.json({ ok: true, project }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
