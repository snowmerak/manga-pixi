import { NextResponse } from "next/server";

import { getPixaiClient } from "@/lib/pixai/server";
import { HttpValidationError } from "../../../../_lib/http";
import { pixaiErrorResponse } from "../../../_lib/responses";

export async function GET(
  request: Request,
  context: { params: Promise<{ modelId: string }> },
) {
  try {
    const { modelId } = await context.params;
    const trimmedId = modelId.trim();
    if (!trimmedId) {
      throw new HttpValidationError("`modelId` is required.");
    }

    const { searchParams } = new URL(request.url);
    const baseModelType =
      searchParams.get("baseModelType")?.trim() || "MMDIT26B_MODEL";

    const versions = await getPixaiClient().listModelVersions(trimmedId, {
      baseModelType,
    });

    return NextResponse.json({
      ok: true,
      modelId: trimmedId,
      baseModelType,
      versions,
    });
  } catch (error) {
    return pixaiErrorResponse(error);
  }
}
