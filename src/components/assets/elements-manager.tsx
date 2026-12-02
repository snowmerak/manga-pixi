"use client";

import Image from "next/image";
import { useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import {
  BACKGROUND_ELEMENT_CATEGORIES,
  type BackgroundElementCategory,
  type BackgroundElementRecord,
} from "@/lib/db/repositories/background-elements";
import type { BackgroundRecord } from "@/lib/db/repositories/backgrounds";
import type { PixaiAspectRatio } from "@/lib/pixai/types";
import { uploadLocalMediaFile } from "./pixai-job-runner";

const CATEGORY_LABELS: Record<BackgroundElementCategory, string> = {
  wallpaper: "벽지 / 패턴",
  prop: "소품",
  furniture: "가구",
  texture: "질감 / 바닥재",
  architecture: "건축 요소",
  other: "기타",
};

interface ElementsManagerProps {
  projectId: string;
  backgrounds: BackgroundRecord[];
  elements: BackgroundElementRecord[];
  initialFilterBackgroundId?: string;
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}

export function ElementsManager({
  projectId,
  backgrounds,
  elements,
  initialFilterBackgroundId,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: ElementsManagerProps) {
  const { enqueueJob, pushToast, getActiveJobsForTarget } = useJobs();

  const [filterBgId, setFilterBgId] = useState<string>(
    initialFilterBackgroundId ?? "",
  );
  const [extractBgId, setExtractBgId] = useState<string>(
    initialFilterBackgroundId || backgrounds[0]?.id || "",
  );
  const [focusHint, setFocusHint] = useState("");
  const [useBgImage, setUseBgImage] = useState(true);

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] =
    useState<BackgroundElementCategory>("wallpaper");
  const [newBgId, setNewBgId] = useState<string>(
    initialFilterBackgroundId || backgrounds[0]?.id || "",
  );
  const [newDescription, setNewDescription] = useState("");
  const [newPromptFragments, setNewPromptFragments] = useState("");
  const [creating, setCreating] = useState(false);

  const [useParentContext, setUseParentContext] = useState(true);
  const [aspectRatio, setAspectRatio] = useState<PixaiAspectRatio>("1:1");

  const filtered = filterBgId
    ? elements.filter((el) => el.backgroundId === filterBgId)
    : elements;

  const activeExtractBgId = extractBgId || backgrounds[0]?.id || "";
  const extractJobs = activeExtractBgId
    ? getActiveJobsForTarget(activeExtractBgId).filter(
        (j) => j.kind === "llm-extract-elements",
      )
    : [];

  async function handleExtract() {
    if (!activeExtractBgId) {
      pushToast({
        variant: "error",
        title: "배경 필요",
        message: "먼저 배경 마스터를 하나 이상 생성하세요.",
      });
      return;
    }

    await enqueueJob({
      kind: "llm-extract-elements",
      projectId,
      backgroundId: activeExtractBgId,
      focusHint: focusHint.trim() || undefined,
      useReferenceImage: useBgImage,
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
    });
    setFocusHint("");
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/elements`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            backgroundId: newBgId || null,
            category: newCategory,
            name: newName,
            detailedDescription: newDescription,
            promptFragments: newPromptFragments,
          }),
        },
      );
      const data = (await res.json()) as { ok: boolean; message?: string };
      if (!res.ok || !data.ok) {
        pushToast({
          variant: "error",
          title: "에셋 추가 실패",
          message: data.message,
        });
        return;
      }
      setNewName("");
      setNewDescription("");
      setNewPromptFragments("");
      await onRefresh();
      pushToast({
        variant: "success",
        title: "세부 에셋 추가됨",
        message: newName,
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleGenerateElementImage(el: BackgroundElementRecord) {
    const parentBg = el.backgroundId
      ? backgrounds.find((b) => b.id === el.backgroundId)
      : undefined;
    const contextMediaIds =
      useParentContext && parentBg?.referenceMediaId
        ? [parentBg.referenceMediaId]
        : [];

    await enqueueJob({
      kind: "pixai-generate-asset",
      projectId,
      targetType: "element",
      targetId: el.id,
      aspectRatio,
      contextMediaIds,
    });
  }

  async function handleUploadElementImage(
    el: BackgroundElementRecord,
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const { asset } = await uploadLocalMediaFile(file);
      await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/elements/${encodeURIComponent(el.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ referenceMediaId: asset.id }),
        },
      );
      await onRefresh();
      pushToast({
        variant: "success",
        title: "레퍼런스 업로드됨",
        message: el.name,
      });
    } catch (err) {
      pushToast({
        variant: "error",
        title: "업로드 실패",
        message: err instanceof Error ? err.message : "업로드 오류",
      });
    }
  }

  async function handleDelete(elementId: string) {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/elements/${encodeURIComponent(elementId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      await onRefresh();
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="text-base font-semibold">배경에서 벽지 · 소품 AI 추출</h2>
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
          배경 마스터의 서술과 이미지를 분석해 개별 벽지 패턴, 가구, 소품 레퍼런스 항목을
          백그라운드에서 추출합니다.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
          <select
            value={activeExtractBgId}
            onChange={(e) => setExtractBgId(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm md:col-span-4 dark:border-zinc-700 dark:bg-zinc-900"
          >
            {backgrounds.length === 0 ? (
              <option value="">등록된 배경 없음</option>
            ) : (
              backgrounds.map((bg) => (
                <option key={bg.id} value={bg.id}>
                  {bg.name}
                </option>
              ))
            )}
          </select>

          <input
            type="text"
            placeholder="추출 초점 (선택: 예: 벽지 무늬, 찻잔 세트, 창틀)"
            value={focusHint}
            onChange={(e) => setFocusHint(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm md:col-span-5 dark:border-zinc-700 dark:bg-zinc-900"
          />

          <button
            type="button"
            disabled={backgrounds.length === 0}
            onClick={() => void handleExtract()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 md:col-span-3"
          >
            AI 벽지·소품 추출
          </button>
        </div>

        <label className="mt-2 inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <input
            type="checkbox"
            checked={useBgImage}
            onChange={(e) => setUseBgImage(e.target.checked)}
          />
          배경 레퍼런스 이미지가 있으면 멀티모달로 함께 분석
        </label>

        {extractJobs.length > 0 ? (
          <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
            {extractJobs[0].title} — {extractJobs[0].stage}
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h3 className="text-sm font-semibold">직접 세부 에셋 추가</h3>
        <form onSubmit={handleCreate} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            type="text"
            placeholder="이름 (예: 꽃무늬 빈티지 벽지)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm md:col-span-3 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <select
            value={newCategory}
            onChange={(e) =>
              setNewCategory(e.target.value as BackgroundElementCategory)
            }
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm md:col-span-2 dark:border-zinc-700 dark:bg-zinc-900"
          >
            {BACKGROUND_ELEMENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
          <select
            value={newBgId}
            onChange={(e) => setNewBgId(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm md:col-span-3 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">(독립 소품)</option>
            {backgrounds.map((bg) => (
              <option key={bg.id} value={bg.id}>
                {bg.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="영문 프롬프트 조각"
            value={newPromptFragments}
            onChange={(e) => setNewPromptFragments(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs md:col-span-4 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <input
            type="text"
            placeholder="한국어 설명 (선택)"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm md:col-span-9 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 md:col-span-3 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {creating ? "추가 중..." : "에셋 추가"}
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-base font-semibold">
              벽지 · 소품 레퍼런스 ({filtered.length})
            </h3>
            <select
              value={filterBgId}
              onChange={(e) => setFilterBgId(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">전체 배경</option>
              {backgrounds.map((bg) => (
                <option key={bg.id} value={bg.id}>
                  {bg.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={useParentContext}
                onChange={(e) => setUseParentContext(e.target.checked)}
              />
              상위 배경을 `contextImages`로 참조
            </label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as PixaiAspectRatio)}
              className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="1:1">1:1</option>
              <option value="3:4">3:4</option>
              <option value="4:3">4:3</option>
              <option value="16:9">16:9</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
            아직 등록된 벽지·소품 에셋이 없습니다.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((el) => {
              const parentBg = el.backgroundId
                ? backgrounds.find((b) => b.id === el.backgroundId)
                : null;
              const runningJobs = getActiveJobsForTarget(el.id);

              return (
                <div
                  key={el.id}
                  className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          {CATEGORY_LABELS[el.category]}
                        </span>
                        <h4 className="mt-1 font-semibold">{el.name}</h4>
                        {parentBg ? (
                          <p className="text-[11px] text-zinc-500">
                            배경: {parentBg.name}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDelete(el.id)}
                        className="rounded px-1.5 py-0.5 text-xs text-red-600 hover:bg-red-50 dark:text-red-400"
                      >
                        삭제
                      </button>
                    </div>

                    {runningJobs.length > 0 ? (
                      <div className="flex items-center gap-1.5 rounded bg-indigo-50 px-2 py-1 text-[11px] text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                        <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-500" />
                        <span>{runningJobs[0].stage}</span>
                      </div>
                    ) : null}

                    {el.detailedDescription ? (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        {el.detailedDescription}
                      </p>
                    ) : null}
                    {el.promptFragments ? (
                      <p className="rounded bg-zinc-50 p-2 font-mono text-[11px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
                        {el.promptFragments}
                      </p>
                    ) : null}

                    {el.referenceMediaId ? (
                      <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
                        <Image
                          src={`/api/media/${el.referenceMediaId}`}
                          alt={el.name}
                          width={512}
                          height={512}
                          unoptimized
                          className="h-44 w-full bg-zinc-100 object-contain dark:bg-zinc-900"
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => void handleGenerateElementImage(el)}
                      className="flex-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      {runningJobs.length > 0 ? "추가 생성 요청" : "PixAI 생성"}
                    </button>
                    <label className="cursor-pointer rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
                      업로드
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handleUploadElementImage(el, e)}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
