import { NextResponse } from "next/server";

import { getMediaStore } from "@/lib/storage/server";
import { apiErrorResponse, HttpValidationError } from "../../_lib/http";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new HttpValidationError("FormData must include an image `file` field.");
    }

    if (file.size === 0) {
      throw new HttpValidationError("Uploaded image file cannot be empty.");
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      throw new HttpValidationError(
        `File exceeds maximum allowed size of ${MAX_UPLOAD_BYTES / (1024 * 1024)}MB.`,
        "PAYLOAD_TOO_LARGE",
        413,
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const asset = getMediaStore().saveBuffer({
      buffer,
      mimeType: file.type,
      source: "upload",
    });

    return NextResponse.json(
      {
        ok: true,
        asset,
        url: `/api/media/${asset.id}`,
      },
      { status: 201 },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
