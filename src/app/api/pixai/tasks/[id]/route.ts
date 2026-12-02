import { NextResponse } from "next/server";

import { getPixaiClient } from "@/lib/pixai/server";
import { pixaiErrorResponse } from "../../_lib/responses";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!id?.trim()) {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", message: "Task ID is required." },
      { status: 400 },
    );
  }

  try {
    const task = await getPixaiClient().getTask(id);
    return NextResponse.json(task);
  } catch (error) {
    return pixaiErrorResponse(error);
  }
}
