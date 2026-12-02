import { NextResponse } from "next/server";

import { clearFinishedJobs } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { apiErrorResponse } from "../../_lib/http";

export async function POST(request: Request) {
  try {
    let projectId: string | undefined;
    try {
      const text = await request.text();
      if (text.trim()) {
        const body = JSON.parse(text) as { projectId?: unknown };
        if (typeof body.projectId === "string" && body.projectId.trim()) {
          projectId = body.projectId.trim();
        }
      }
    } catch {
      projectId = undefined;
    }

    const cleared = clearFinishedJobs(getDb(), projectId);
    return NextResponse.json({ ok: true, cleared });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
