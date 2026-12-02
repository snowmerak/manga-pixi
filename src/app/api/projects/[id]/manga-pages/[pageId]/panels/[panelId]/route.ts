import { NextResponse } from "next/server";

import {
  deleteMangaPanel,
  normalizeStringRecord,
  updateMangaPanel,
  type SpeechBubble,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { apiErrorResponse, parseJsonBody } from "../../../../../../_lib/http";
import { requireMangaPanel, requireProject } from "../../../../_lib/guards";

interface UpdatePanelBody {
  panelIndex?: unknown;
  backgroundId?: unknown;
  characterIds?: unknown;
  characterVariations?: unknown;
  elementIds?: unknown;
  sceneDescription?: unknown;
  cameraAngle?: unknown;
  dialogue?: unknown;
  contextMediaIds?: unknown;
  compiledPrompt?: unknown;
  negativePrompt?: unknown;
  aspectRatio?: unknown;
  editedMediaId?: unknown;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; pageId: string; panelId: string }> },
) {
  try {
    const { id, pageId, panelId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireMangaPanel(db, id, pageId, panelId);

    const body = await parseJsonBody<UpdatePanelBody>(request);

    const updated = updateMangaPanel(db, panelId, {
      ...(typeof body.panelIndex === "number" ? { panelIndex: body.panelIndex } : {}),
      ...(body.backgroundId === null || typeof body.backgroundId === "string"
        ? {
            backgroundId:
              typeof body.backgroundId === "string"
                ? body.backgroundId.trim() || null
                : null,
          }
        : {}),
      ...(Array.isArray(body.characterIds)
        ? {
            characterIds: body.characterIds.filter(
              (x): x is string => typeof x === "string",
            ),
          }
        : {}),
      ...(body.characterVariations &&
      typeof body.characterVariations === "object" &&
      !Array.isArray(body.characterVariations)
        ? {
            characterVariations: normalizeStringRecord(
              body.characterVariations as Record<string, string>,
            ),
          }
        : {}),
      ...(Array.isArray(body.elementIds)
        ? {
            elementIds: body.elementIds.filter(
              (x): x is string => typeof x === "string",
            ),
          }
        : {}),
      ...(typeof body.sceneDescription === "string"
        ? { sceneDescription: body.sceneDescription }
        : {}),
      ...(typeof body.cameraAngle === "string" ? { cameraAngle: body.cameraAngle } : {}),
      ...(Array.isArray(body.dialogue)
        ? { dialogue: body.dialogue as SpeechBubble[] }
        : {}),
      ...(Array.isArray(body.contextMediaIds)
        ? {
            contextMediaIds: body.contextMediaIds.filter(
              (x): x is string => typeof x === "string",
            ),
          }
        : {}),
      ...(typeof body.compiledPrompt === "string"
        ? { compiledPrompt: body.compiledPrompt }
        : {}),
      ...(typeof body.negativePrompt === "string"
        ? { negativePrompt: body.negativePrompt }
        : {}),
      ...(typeof body.aspectRatio === "string" ? { aspectRatio: body.aspectRatio } : {}),
      ...(body.editedMediaId === null || typeof body.editedMediaId === "string"
        ? { editedMediaId: body.editedMediaId }
        : {}),
    });

    return NextResponse.json({ ok: true, panel: updated });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; pageId: string; panelId: string }> },
) {
  try {
    const { id, pageId, panelId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireMangaPanel(db, id, pageId, panelId);
    deleteMangaPanel(db, panelId);
    return NextResponse.json({ ok: true, deletedId: panelId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
