"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import {
  PIXAI_ASPECT_RATIOS,
  PIXAI_INFERENCE_MODES,
  type PixaiAspectRatio,
  type PixaiInferenceMode,
} from "@/lib/pixai/types";

interface HealthResponse {
  ok: boolean;
  authenticated?: boolean;
  defaultModel?: {
    id: string;
    title: string;
    modelType: string | null;
    status: string | null;
  };
  sizeRangesCount?: number;
  code?: string | number;
  message?: string;
}

async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  try {
    const res = await fetch("/api/pixai/health", { cache: "no-store", signal });
    return (await res.json()) as HealthResponse;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: error instanceof Error ? error.message : "Failed to reach /api/pixai/health",
    };
  }
}

export function PixaiTester() {
  const { jobs, enqueueJob } = useJobs();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const [prompt, setPrompt] = useState(
    "manga panel, 1girl, silver hair, school uniform, rooftop sunset, clean ink lineart, screentone",
  );
  const [negativePrompt, setNegativePrompt] = useState("lowres, worst quality, bad anatomy");
  const [aspectRatio, setAspectRatio] = useState<PixaiAspectRatio>("3:4");
  const [mode, setMode] = useState<"" | PixaiInferenceMode>("");

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((data) => {
        setHealth(data);
        setHealthLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setHealthLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, []);

  async function handleRecheckHealth() {
    setHealthLoading(true);
    const data = await fetchHealth();
    setHealth(data);
    setHealthLoading(false);
  }

  async function handleGenerate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await enqueueJob({
      kind: "pixai-quick-image",
      prompt,
      negativePrompt,
      aspectRatio,
      ...(mode ? { mode } : {}),
    });
  }

  const quickJobs = jobs.filter((j) => j.kind === "pixai-quick-image");

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              1. PIXAI_API_KEY 연결 상태 확인 (크레딧 소모 없음)
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              서버 환경 변수 <code className="font-mono">PIXAI_API_KEY</code> 인증 및 기본 모델
              (Tsubaki.3) 조회 상태를 확인합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRecheckHealth()}
            disabled={healthLoading}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {healthLoading ? "확인 중..." : "연결 다시 확인"}
          </button>
        </div>

        <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          {health === null ? (
            <p className="text-zinc-500">연결 확인 중...</p>
          ) : health.ok ? (
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-zinc-500">인증 상태</dt>
                <dd className="font-medium text-emerald-600 dark:text-emerald-400">
                  인증 성공 (Bearer API Key 유효)
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">기본 모델</dt>
                <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                  {health.defaultModel?.title} ({health.defaultModel?.id})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">모델 타입 / 상태</dt>
                <dd className="font-mono text-zinc-700 dark:text-zinc-300">
                  {health.defaultModel?.modelType ?? "-"} / {health.defaultModel?.status ?? "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">지원 해상도 범위 수</dt>
                <dd className="font-mono text-zinc-700 dark:text-zinc-300">
                  {health.sizeRangesCount ?? 0}개 범위
                </dd>
              </div>
            </dl>
          ) : (
            <div className="text-red-600 dark:text-red-400">
              <p className="font-semibold">연결 실패 ({String(health.code ?? "ERROR")})</p>
              <p className="mt-1">{health.message}</p>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          2. 비동기 테스트 이미지 생성 (수동 실행 · 크레딧 사용)
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          버튼을 누르면 작업 대기열에 등록되며, 다른 탭/프로젝트로 이동해도 백그라운드에서
          완료 후 알림이 표시됩니다.
        </p>

        <form onSubmit={handleGenerate} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="prompt"
              className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              Prompt
            </label>
            <textarea
              id="prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              required
            />
          </div>

          <div>
            <label
              htmlFor="negativePrompt"
              className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              Negative Prompt
            </label>
            <input
              id="negativePrompt"
              type="text"
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="aspectRatio"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                Aspect Ratio
              </label>
              <select
                id="aspectRatio"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as PixaiAspectRatio)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {PIXAI_ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio} value={ratio}>
                    {ratio}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="mode"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                Mode (Tsubaki.3)
              </label>
              <select
                id="mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as "" | PixaiInferenceMode)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="">기본값 (모델 자동)</option>
                {PIXAI_INFERENCE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={!prompt.trim()}
            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            비동기 테스트 이미지 생성 요청
          </button>
        </form>

        {quickJobs.length > 0 ? (
          <div className="mt-6 space-y-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <h3 className="text-sm font-semibold">최근 빠른 테스트 결과 ({quickJobs.length})</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {quickJobs.map((job) => {
                const mediaUrl =
                  typeof job.result?.mediaUrl === "string"
                    ? job.result.mediaUrl
                    : undefined;
                return (
                  <div
                    key={job.id}
                    className="space-y-2 rounded-lg border border-zinc-200 p-3 text-xs dark:border-zinc-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{job.title}</span>
                      <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] dark:bg-zinc-800">
                        {job.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      {job.status === "failed" ? job.errorMessage : job.stage}
                    </p>
                    {mediaUrl ? (
                      <div className="overflow-hidden rounded border border-zinc-200 dark:border-zinc-800">
                        <Image
                          src={mediaUrl}
                          alt={job.title}
                          width={768}
                          height={1024}
                          unoptimized
                          className="h-64 w-full bg-zinc-100 object-contain dark:bg-zinc-900"
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
