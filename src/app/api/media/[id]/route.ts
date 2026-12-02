import { NextResponse } from "next/server";

import { getMediaStore } from "@/lib/storage/server";
import { apiErrorResponse, HttpValidationError } from "../../_lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const found = getMediaStore().readFile(id);
    if (!found) {
      throw new HttpValidationError(`Media "${id}" not found.`, "NOT_FOUND", 404);
    }

    return new NextResponse(new Uint8Array(found.buffer), {
      status: 200,
      headers: {
        "Content-Type": found.asset.mimeType,
        "Content-Length": String(found.buffer.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
