"use client";

import Image from "next/image";
import { useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import type { BackgroundRecord } from "@/lib/db/repositories/backgrounds";
import type { PixaiAspectRatio } from "@/lib/pixai/types";
import type { SuggestedBackgroundElement } from "@/lib/studio/asset-ai";
import { uploadLocalMediaFile } from "./pixai-job-runner";

interface BackgroundsManagerProps {
  projectId: string;
  backgrounds: BackgroundRecord[];
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
  onJumpToElements?: (backgroundId: string) => void;
}

const BG_ASPECTS: PixaiAspectRatio[] = ["16:9", "3:2", "4:3", "1:1", "3:4"];

export function BackgroundsManager({
  projectId,
  backgrounds,
  selectedProviderId,
  selectedModel,
  onRefresh,
  onJumpToElements,
}: BackgroundsManagerProps) {
  const { getActiveJobsForTarget } = useJobs();
  const [selectedId, setSelectedId] = useState<string | null>(
    backgrounds[0]?.id ?? null,
  );
  const [newName, setNewName] = useState("");
  const [newBrief, setNewBrief] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const activeBg =
    backgrounds.find((b) => b.id === selectedId) ?? backgrounds[0] ?? null;

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/backgrounds`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName, brief: newBrief }),
        },
      );
      const data = (await res.json()) as {
        ok: boolean;
        background?: BackgroundRecord;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.background) {
        setCreateError(data.message ?? "배경 추가 실패");
        return;
      }
      setNewName("");
      setNewBrief("");
      setSelectedId(data.background.id);
      await onRefresh();
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(bgId: string) {
    setCreateError(null);
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/backgrounds/${encodeURIComponent(bgId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      if (selectedId === bgId) {
        setSelectedId(null);
      }
      await onRefresh();
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-4">
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950"
        >
          <h3 className="text-sm font-semibold">새 배경 마스터 추가</h3>
          <div className="mt-3 space-y-2.5">
            <input
              type="text"
              placeholder="배경 이름 (예: 주인공의 다락방)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <textarea
              rows={2}
              placeholder="간단 메모 (예: 낡은 목조 다락방, 빗소리, 낡은 책상과 스탠드)"
              value={newBrief}
              onChange={(e) => setNewBrief(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            {createError ? (
              <p className="text-xs text-red-600 dark:text-red-400">{createError}</p>
            ) : null}
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {creating ? "추가 중..." : "배경 추가"}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="text-sm font-semibold">배경 목록 ({backgrounds.length})</h3>
          {backgrounds.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">등록된 배경이 없습니다.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {backgrounds.map((bg) => {
                const selected = bg.id === activeBg?.id;
                const runningJobs = getActiveJobsForTarget(bg.id);
                return (
                  <li
                    key={bg.id}
                    className={`rounded-lg border p-2.5 ${
                      selected
                        ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                        : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(bg.id)}
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium">{bg.name}</span>
                          {runningJobs.length > 0 ? (
                            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
                          ) : null}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                          소품 {bg.elementsCount} ·{" "}
                          {bg.referenceMediaId ? "레퍼런스 있음" : "이미지 없음"}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(bg.id)}
                        className="rounded px-1.5 py-0.5 text-xs text-red-600 hover:bg-red-50 dark:text-red-400"
                      >
                        삭제
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="lg:col-span-8">
        {activeBg ? (
          <BackgroundEditor
            key={`${activeBg.id}:${activeBg.updatedAt}`}
            projectId={projectId}
            activeBg={activeBg}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={onRefresh}
            onJumpToElements={onJumpToElements}
          />
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
            왼쪽에서 배경 마스터를 추가하거나 선택하세요.
          </div>
        )}
      </div>
    </div>
  );
}

function BackgroundEditor({
  projectId,
  activeBg,
  selectedProviderId,
  selectedModel,
  onRefresh,
  onJumpToElements,
}: {
  projectId: string;
  activeBg: BackgroundRecord;
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
  onJumpToElements?: (backgroundId: string) => void;
}) {
  const {
    enqueueJob,
    pushToast,
    getActiveJobsForTarget,
    getLatestJobForTarget,
  } = useJobs();

  const [name, setName] = useState(activeBg.name);
  const [brief, setBrief] = useState(activeBg.brief);
  const [detailedDescription, setDetailedDescription] = useState(
    activeBg.detailedDescription,
  );
  const [promptFragments, setPromptFragments] = useState(
    activeBg.promptFragments,
  );
  const [lightingMood, setLightingMood] = useState(activeBg.lightingMood);
  const [aspectRatio, setAspectRatio] = useState<PixaiAspectRatio>("16:9");
  const [useRefImageForLlm, setUseRefImageForLlm] = useState(false);
  const [addedSuggestedNames, setAddedSuggestedNames] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const activeTargetJobs = getActiveJobsForTarget(activeBg.id);
  const latestExpandJob = getLatestJobForTarget(
    activeBg.id,
    "llm-expand-background",
  );
  const suggestedElements = Array.isArray(
    latestExpandJob?.result?.suggestedElements,
  )
    ? (latestExpandJob.result
        .suggestedElements as SuggestedBackgroundElement[]).filter(
        (el) => !addedSuggestedNames.includes(el.name),
      )
    : [];

  async function persistEditorFields(): Promise<boolean> {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/backgrounds/${encodeURIComponent(activeBg.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          brief,
          detailedDescription,
          promptFragments,
          lightingMood,
        }),
      },
    );
    const data = (await res.json()) as { ok: boolean; message?: string };
    if (!res.ok || !data.ok) {
      pushToast({
        variant: "error",
        title: "배경 저장 실패",
        message: data.message,
      });
      return false;
    }
    return true;
  }

  async function handleSave() {
    setSaving(true);
    try {
      const ok = await persistEditorFields();
      if (ok) {
        await onRefresh();
        pushToast({
          variant: "success",
          title: "배경 서술 저장됨",
          message: name,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleExpandWithLlm() {
    await persistEditorFields();
    await enqueueJob({
      kind: "llm-expand-background",
      projectId,
      backgroundId: activeBg.id,
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
      brief,
      useReferenceImage: useRefImageForLlm,
    });
  }

  async function handleExtractElements() {
    await persistEditorFields();
    await enqueueJob({
      kind: "llm-extract-elements",
      projectId,
      backgroundId: activeBg.id,
      useReferenceImage: Boolean(activeBg.referenceMediaId),
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
    });
  }

  async function handleGeneratePixai() {
    const ok = await persistEditorFields();
    if (!ok) return;
    await enqueueJob({
      kind: "pixai-generate-asset",
      projectId,
      targetType: "background",
      targetId: activeBg.id,
      aspectRatio,
    });
  }

  async function handleSaveSuggestedElement(item: SuggestedBackgroundElement) {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/elements`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backgroundId: activeBg.id,
          category: item.category,
          name: item.name,
          detailedDescription: item.detailedDescription,
          promptFragments: item.promptFragments,
        }),
      },
    );
    if (res.ok) {
      setAddedSuggestedNames((prev) => [...prev, item.name]);
      await onRefresh();
      pushToast({
        variant: "success",
        title: "세부 에셋 추가됨",
        message: item.name,
      });
    }
  }

  async function handleUploadReference(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setSaving(true);
    try {
      const { asset } = await uploadLocalMediaFile(file);
      await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/backgrounds/${encodeURIComponent(activeBg.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ referenceMediaId: asset.id }),
        },
      );
      await onRefresh();
      pushToast({
        variant: "success",
        title: "배경 레퍼런스 업로드됨",
        message: activeBg.name,
      });
    } catch (err) {
      pushToast({
        variant: "error",
        title: "업로드 실패",
        message: err instanceof Error ? err.message : "업로드 중 오류",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{activeBg.name}</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExpandWithLlm()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            LLM 상세 서술 생성
          </button>
          <button
            type="button"
            onClick={() => void handleExtractElements()}
            className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
          >
            벽지·소품 AI 추출
          </button>
          {onJumpToElements ? (
            <button
              type="button"
              onClick={() => onJumpToElements(activeBg.id)}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              소품 탭 ({activeBg.elementsCount}) →
            </button>
          ) : null}
        </div>
      </div>

      {activeTargetJobs.length > 0 ? (
        <div className="space-y-1 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          {activeTargetJobs.map((job) => (
            <div key={job.id} className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-600 dark:bg-indigo-400" />
              <span className="font-medium">{job.title}</span>
              <span className="text-indigo-600 dark:text-indigo-300">
                ({job.stage})
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            배경 이름
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            조명 / 분위기 (Lighting & Mood)
          </label>
          <input
            type="text"
            value={lightingMood}
            onChange={(e) => setLightingMood(e.target.value)}
            placeholder="warm golden afternoon sunlight, soft dust motes"
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          간단 메모 / 프롬프트 의도
        </label>
        <textarea
          rows={2}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          전체 배경 상세 서술 (공간 구조 · 재질 · 벽지 · 바닥 · 소품)
        </label>
        <textarea
          rows={5}
          value={detailedDescription}
          onChange={(e) => setDetailedDescription(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          영문 PixAI 프롬프트 조각 (Prompt Fragments)
        </label>
        <textarea
          rows={3}
          value={promptFragments}
          onChange={(e) => setPromptFragments(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div>
          {activeBg.referenceMediaId ? (
            <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={useRefImageForLlm}
                onChange={(e) => setUseRefImageForLlm(e.target.checked)}
              />
              LLM 서술 시 현재 이미지 참고
            </label>
          ) : null}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? "저장 중..." : "서술 저장"}
        </button>
      </div>

      {suggestedElements.length > 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h4 className="text-xs font-semibold">
            LLM 추천 벽지·소품 ({suggestedElements.length})
          </h4>
          <div className="mt-2 space-y-2">
            {suggestedElements.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                className="flex items-start justify-between gap-3 rounded border border-zinc-200 bg-white p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div>
                  <span className="mr-2 rounded bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] dark:bg-zinc-800">
                    {item.category}
                  </span>
                  <span className="font-medium">{item.name}</span>
                  <p className="mt-1 text-zinc-600 dark:text-zinc-400">
                    {item.detailedDescription}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveSuggestedElement(item)}
                  className="shrink-0 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                >
                  에셋 추가
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">배경 마스터 레퍼런스 이미지</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as PixaiAspectRatio)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            >
              {BG_ASPECTS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleGeneratePixai()}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
            >
              PixAI 배경 생성
            </button>
            <label className="cursor-pointer rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
              이미지 업로드
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleUploadReference(e)}
              />
            </label>
          </div>
        </div>

        {activeBg.referenceMediaId ? (
          <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
            <Image
              src={`/api/media/${activeBg.referenceMediaId}`}
              alt={activeBg.name}
              width={1280}
              height={720}
              unoptimized
              className="max-h-96 w-full bg-zinc-100 object-contain dark:bg-zinc-900"
            />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-zinc-300 py-8 text-center text-xs text-zinc-500 dark:border-zinc-700">
            아직 배경 레퍼런스 이미지가 없습니다. PixAI로 생성하거나 기존 이미지를 업로드하세요.
          </p>
        )}
      </div>
    </div>
  );
}
