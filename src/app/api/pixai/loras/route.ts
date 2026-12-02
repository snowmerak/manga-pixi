import { NextResponse } from "next/server";

import { PIXAI_MODELS } from "@/lib/pixai";
import { getPixaiClient } from "@/lib/pixai/server";
import { pixaiErrorResponse } from "../_lib/responses";

const KNOWN_VERSION_BASE_TYPES: Record<string, string> = {
  [PIXAI_MODELS.TSUBAKI_3]: "MMDIT26B_MODEL",
  [PIXAI_MODELS.TSUBAKI_2]: "MMDIT26A_MODEL",
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const keyword = searchParams.get("keyword")?.trim() || undefined;
    const rawSize = Number(searchParams.get("size") ?? "20");
    const rawOffset = Number(searchParams.get("offset") ?? "0");
    const size = Number.isFinite(rawSize)
      ? Math.max(1, Math.min(40, Math.floor(rawSize)))
      : 20;
    const offset = Number.isFinite(rawOffset)
      ? Math.max(0, Math.floor(rawOffset))
      : 0;

    const modelVersionId =
      searchParams.get("modelVersionId")?.trim() || PIXAI_MODELS.TSUBAKI_3;
    let baseModelType = searchParams.get("baseModelType")?.trim() || "";

    const client = getPixaiClient();
    if (!baseModelType) {
      if (KNOWN_VERSION_BASE_TYPES[modelVersionId]) {
        baseModelType = KNOWN_VERSION_BASE_TYPES[modelVersionId];
      } else {
        try {
          const mv = await client.getModelVersion(modelVersionId);
          baseModelType = mv.modelType?.trim() || "MMDIT26B_MODEL";
        } catch {
          baseModelType = "MMDIT26B_MODEL";
        }
      }
    }

    const result = await client.searchModels({
      usageType: "LORA",
      keyword,
      loraBaseModelTypes: baseModelType,
      size,
      offset,
    });

    return NextResponse.json({
      ok: true,
      baseModelType,
      items: result.data,
      hasMore: result.hasMore,
    });
  } catch (error) {
    return pixaiErrorResponse(error);
  }
}
