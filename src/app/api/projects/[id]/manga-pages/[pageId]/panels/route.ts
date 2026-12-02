import { NextResponse } from "next/server";

import {
  createMangaPanel,
  normalizeStringRecord,
  type SpeechBubble,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { apiErrorResponse, parseJsonBody } from "../../../../../_lib/http";
import { requireMangaPage, requireProject } from "../../../_lib/guards";

interface CreatePanelBody {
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
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; pageId: string }> },
) {
  try {
    const { id, pageId } = await context.params;
    const db = getDb();
    requireProject(db, id);
    requireMangaPage(db, id, pageId);

    const body = await parseJsonBody<CreatePanelBody>(request).catch(
      () => ({}) as CreatePanelBody,
    );

    const panel = createMangaPanel(db, {
      pageId,
      panelIndex: typeof body.panelIndex === "number" ? body.panelIndex : undefined,
      backgroundId:
        typeof body.backgroundId === "string" && body.backgroundId.trim()
          ? body.backgroundId.trim()
          : null,
      characterIds: Array.isArray(body.characterIds)
        ? body.characterIds.filter((x): x is string => typeof x === "string")
        : [],
      characterVariations: normalizeStringRecord(
        body.characterVariations as Record<string, string> | undefined,
      ),
      elementIds: Array.isArray(body.elementIds)
        ? body.elementIds.filter((x): x is string => typeof x === "string")
        : [],
      sceneDescription:
        typeof body.sceneDescription === "string" ? body.sceneDescription : "",
      cameraAngle: typeof body.cameraAngle === "string" ? body.cameraAngle : "",
      dialogue: Array.isArray(body.dialogue)
        ? (body.dialogue as SpeechBubble[])
        : [],
      contextMediaIds: Array.isArray(body.contextMediaIds)
        ? body.contextMediaIds.filter((x): x is string => typeof x === "string")
        : [],
      compiledPrompt:
        typeof body.compiledPrompt === "string" ? body.compiledPrompt : "",
      negativePrompt:
        typeof body.negativePrompt === "string" ? body.negativePrompt : undefined,
      aspectRatio: typeof body.aspectRatio === "string" ? body.aspectRatio : "3:4",
    });

    return NextResponse.json({ ok: true, panel }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
