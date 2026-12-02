"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import type { GenerationJobRecord } from "@/lib/db/repositories/jobs";
import { useJobs } from "./jobs-provider";

function statusBadge(status: GenerationJobRecord["status"]) {
  switch (status) {
    case "queued":
      return "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300";
    case "running":
      return "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300";
    case "completed":
      return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
    case "failed":
      return "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300";
  }
}

function statusLabel(status: GenerationJobRecord["status"]) {
  switch (status) {
    case "queued":
      return "대기";
    case "running":
      return "진행 중";
    case "completed":
      return "완료";
    case "failed":
      return "실패";
  }
}

export function JobOverlay() {
  const {
    jobs,
    activeJobs,
    toasts,
    browserNotifPermission,
    dismissToast,
    dismissJob,
    clearFinishedJobs,
    enableBrowserNotifications,
  } = useJobs();
  const [dockOpen, setDockOpen] = useState(false);

  const hasFinished = jobs.some(
    (j) => j.status === "completed" || j.status === "failed",
  );

  return (
    <>
      {/* Toast Notifications */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 top-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => {
          const borderStyle =
            toast.variant === "success"
              ? "border-emerald-300 bg-white dark:border-emerald-800 dark:bg-zinc-950"
              : toast.variant === "error"
                ? "border-red-300 bg-white dark:border-red-800 dark:bg-zinc-950"
                : "border-indigo-300 bg-white dark:border-indigo-800 dark:bg-zinc-950";

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${borderStyle}`}
            >
              {toast.mediaUrl ? (
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-800">
                  <Image
                    src={toast.mediaUrl}
                    alt={toast.title}
                    width={48}
                    height={48}
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : null}

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {toast.title}
                </p>
                {toast.message ? (
                  <p className="mt-0.5 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">
                    {toast.message}
                  </p>
                ) : null}
                {toast.href ? (
                  <Link
                    href={toast.href}
                    className="mt-1 inline-block text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    워크스페이스에서 확인 →
                  </Link>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="알림 닫기"
                className="rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      {/* Floating Job Activity Dock */}
      {(jobs.length > 0 || browserNotifPermission === "default") && (
        <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
          {dockOpen ? (
            <div className="w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    비동기 생성 작업 ({jobs.length})
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    진행 중 {activeJobs.length}건 · 페이지 이동해도 유지됩니다
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {browserNotifPermission === "default" ? (
                    <button
                      type="button"
                      onClick={() => void enableBrowserNotifications()}
                      className="rounded border border-zinc-300 px-2 py-1 text-[11px] font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    >
                      브라우저 알림 켜기
                    </button>
                  ) : null}
                  {hasFinished ? (
                    <button
                      type="button"
                      onClick={() => void clearFinishedJobs()}
                      className="rounded border border-zinc-300 px-2 py-1 text-[11px] font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    >
                      완료 비우기
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setDockOpen(false)}
                    className="rounded px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                  >
                    접기
                  </button>
                </div>
              </div>

              <div className="max-h-80 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800">
                {jobs.length === 0 ? (
                  <p className="p-6 text-center text-xs text-zinc-500">
                    최근 생성 작업이 없습니다.
                  </p>
                ) : (
                  jobs.map((job) => {
                    const mediaUrl =
                      typeof job.result?.mediaUrl === "string"
                        ? job.result.mediaUrl
                        : undefined;
                    const summary =
                      typeof job.result?.summary === "string"
                        ? job.result.summary
                        : undefined;

                    return (
                      <div key={job.id} className="flex items-start gap-3 p-3 text-xs">
                        {mediaUrl ? (
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded border border-zinc-200 dark:border-zinc-800">
                            <Image
                              src={mediaUrl}
                              alt={job.title}
                              width={40}
                              height={40}
                              unoptimized
                              className="h-full w-full object-cover"
                            />
                          </div>
                        ) : null}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${statusBadge(job.status)}`}
                            >
                              {statusLabel(job.status)}
                            </span>
                            <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                              {job.title}
                            </span>
                          </div>

                          <p className="mt-1 text-[11px] text-zinc-500">
                            {job.status === "failed"
                              ? job.errorMessage || job.stage
                              : job.status === "completed"
                                ? summary || job.stage
                                : job.stage}
                          </p>

                          {job.projectId ? (
                            <Link
                              href={`/projects/${job.projectId}`}
                              className="mt-0.5 inline-block text-[11px] text-indigo-600 hover:underline dark:text-indigo-400"
                            >
                              프로젝트 열기
                            </Link>
                          ) : null}
                        </div>

                        {job.status === "completed" || job.status === "failed" ? (
                          <button
                            type="button"
                            onClick={() => void dismissJob(job.id)}
                            aria-label="작업 기록 삭제"
                            className="rounded px-1.5 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900"
                          >
                            ✕
                          </button>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setDockOpen((prev) => !prev)}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium shadow-lg transition ${
              activeJobs.length > 0
                ? "border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500"
                : "border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-900"
            }`}
          >
            {activeJobs.length > 0 ? (
              <>
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-white" />
                <span>생성 작업 {activeJobs.length}건 진행 중</span>
              </>
            ) : (
              <span>작업 알림함 ({jobs.length})</span>
            )}
          </button>
        </div>
      )}
    </>
  );
}
