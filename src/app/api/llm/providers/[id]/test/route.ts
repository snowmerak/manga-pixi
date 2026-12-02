import { NextResponse } from "next/server";

import { getLlmService } from "@/lib/llm/server";
import { apiErrorResponse } from "../../../../_lib/http";

interface TestBody {
  runPrompt?: unknown;
  model?: unknown;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    let body: TestBody = {};
    try {
      const text = await request.text();
      if (text.trim()) {
        body = JSON.parse(text) as TestBody;
      }
    } catch {
      body = {};
    }

    const service = getLlmService();
    const verification = await service.verifyProvider(id);

    if (body.runPrompt === true) {
      const response = await service.generate({
        providerId: id,
        model: typeof body.model === "string" ? body.model : undefined,
        request: {
          messages: [{ role: "user", text: "Reply with exactly: OK" }],
          temperature: 0,
          maxOutputTokens: 512,
        },
      });

      return NextResponse.json({
        ok: true,
        modelCount: verification.modelCount,
        sample: {
          model: response.model,
          text: response.text.trim(),
          usage: response.usage,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      modelCount: verification.modelCount,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
