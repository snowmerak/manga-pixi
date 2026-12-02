import { NextResponse } from "next/server";

import { updateCharacter } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { getLlmService } from "@/lib/llm/server";
import { expandCharacterDescription } from "@/lib/studio";
import { apiErrorResponse, parseJsonBody } from "../../../../../_lib/http";
import {
  readLocalMediaAsLlmPart,
  requireCharacter,
  requireProject,
} from "../../../_lib/guards";

interface ExpandCharacterBody {
  providerId?: unknown;
  model?: unknown;
  brief?: unknown;
  useSheetImage?: unknown;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; charId: string }> },
) {
  try {
    const { id, charId } = await context.params;
    const db = getDb();
    const project = requireProject(db, id);
    const character = requireCharacter(db, id, charId);

    const body = await parseJsonBody<ExpandCharacterBody>(request).catch(
      () => ({}) as ExpandCharacterBody,
    );

    const brief =
      typeof body.brief === "string" && body.brief.trim()
        ? body.brief.trim()
        : character.brief || character.name;

    const referenceImage =
      body.useSheetImage === true
        ? readLocalMediaAsLlmPart(character.sheetMediaId)
        : undefined;

    const expanded = await expandCharacterDescription(getLlmService(), {
      project,
      name: character.name,
      role: character.role,
      brief,
      existingDescription: character.detailedDescription || undefined,
      referenceImage,
      providerId: typeof body.providerId === "string" ? body.providerId : undefined,
      model: typeof body.model === "string" ? body.model : undefined,
    });

    const updated = updateCharacter(db, charId, {
      brief,
      detailedDescription: expanded.detailedDescription,
      promptFragments: expanded.promptFragments,
    });

    return NextResponse.json({
      ok: true,
      character: updated,
      sheetPrompt: expanded.sheetPrompt,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
