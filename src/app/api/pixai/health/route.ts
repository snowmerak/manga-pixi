import { NextResponse } from "next/server";

import { PIXAI_MODELS } from "@/lib/pixai";
import { getPixaiClient } from "@/lib/pixai/server";
import { pixaiErrorResponse } from "../_lib/responses";

export async function GET() {
  try {
    const client = getPixaiClient();
    const [auth, defaultModel, sizeConfig] = await Promise.all([
      client.verifyCredentials(),
      client.getModelVersion(PIXAI_MODELS.TSUBAKI_3),
      client.getModelSizeConfig(PIXAI_MODELS.TSUBAKI_3),
    ]);

    return NextResponse.json({
      ok: true,
      authenticated: auth.authenticated,
      defaultModel: {
        id: defaultModel.id,
        title: defaultModel.modelTitle ?? defaultModel.name ?? "Tsubaki.3",
        modelType: defaultModel.modelType ?? null,
        status: defaultModel.status ?? null,
      },
      sizeRangesCount: sizeConfig.ranges.length,
    });
  } catch (error) {
    return pixaiErrorResponse(error);
  }
}
