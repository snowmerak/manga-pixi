import { NextResponse } from "next/server";

import { getLlmService } from "@/lib/llm/server";
import { apiErrorResponse } from "../../../../_lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const models = await getLlmService().listModels(id);
    return NextResponse.json({ ok: true, models });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
