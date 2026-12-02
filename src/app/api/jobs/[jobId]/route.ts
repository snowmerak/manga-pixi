import { NextResponse } from "next/server";

import { deleteJob, getJobById } from "@/lib/db";
import { getDb } from "@/lib/db/server";
import { getJobRunner } from "@/lib/jobs/server";
import { apiErrorResponse, HttpValidationError } from "../../_lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  try {
    getJobRunner().reconcileOrphanedJobs();
    const { jobId } = await context.params;
    const job = getJobById(getDb(), jobId);
    if (!job) {
      throw new HttpValidationError(`Job "${jobId}" not found.`, "NOT_FOUND", 404);
    }
    return NextResponse.json({ ok: true, job });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  try {
    const { jobId } = await context.params;
    const db = getDb();
    const job = getJobById(db, jobId);
    if (!job) {
      throw new HttpValidationError(`Job "${jobId}" not found.`, "NOT_FOUND", 404);
    }
    if (job.status === "queued" || job.status === "running") {
      throw new HttpValidationError(
        "Cannot delete a job while it is still running.",
        "JOB_IN_PROGRESS",
        409,
      );
    }
    deleteJob(db, jobId);
    return NextResponse.json({ ok: true, deletedId: jobId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
