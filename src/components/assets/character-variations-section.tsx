"use client";

import Image from "next/image";
import { useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import {
  CHARACTER_VARIATION_CATEGORIES,
  CHARACTER_VARIATION_CATEGORY_LABELS,
  type CharacterVariationCategory,
  type CharacterVariationRecord,
} from "@/lib/db/character-variations";
import type { CharacterRecord } from "@/lib/db/repositories/characters";
import type { PixaiAspectRatio } from "@/lib/pixai/types";
import { uploadLocalMediaFile } from "./pixai-job-runner";

interface CharacterVariationsSectionProps {
  projectId: string;
  character: CharacterRecord;
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}

const VARIATION_ASPECTS: PixaiAspectRatio[] = ["16:9", "3:2", "4:3", "1:1"];

export function CharacterVariationsSection({
  projectId,
  character,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: CharacterVariationsSectionProps) {
  const { enqueueJob, pushToast, getActiveJobsForTarget } = useJobs();
  const variations = character.variations ?? [];
  const [selectedVarId, setSelectedVarId] = useState<string | null>(
    variations[0]?.id ?? null,
  );
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] =
    useState<CharacterVariationCategory>("outfit");
  const [newBrief, setNewBrief] = useState("");
  const [creating, setCreating] = useState(false);

  const activeVar =
    variations.find((v) => v.id === selectedVarId) ?? variations[0] ?? null;

  async function handleCreateVariation(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(character.id)}/variations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newName.trim(),
            category: newCategory,
            brief: newBrief.trim(),
          }),
        },
      );
      const data = (await res.json()) as {
        ok: boolean;
        variation?: CharacterVariationRecord;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.variation) {
        pushToast({
          variant: "error",
          title: "변주 추가 실패",
          message: data.message,
        });
        return;
      }
      setNewName("");
      setNewBrief("");
      setSelectedVarId(data.variation.id);
      await onRefresh();
      pushToast({
        variant: "success",
        title: "의상/스타일 변주 추가됨",
        message: `${character.name} (${data.variation.name})`,
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteVariation(varId: string) {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(character.id)}/variations/${encodeURIComponent(varId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      if (selectedVarId === varId) {
        setSelectedVarId(null);
      }
      await onRefresh();
    }
  }

  return (
    <div className="space-y-4 border-t border-zinc-200 pt-5 dark:border-zinc-800">
      <div>
        <h3 className="text-sm font-semibold">
          의상 · 스타일 변주 ({variations.length})
        </h3>
        <p className="mt-0.5 text-xs text-zinc-500">
          기본 캐릭터의 얼굴·체형·정체성을 유지한 채 사복, 하복, 헤어스타일 변경,
          특수 복장 등의 변주를 등록해 일러스트·만화 컷마다 골라 쓸 수 있습니다.
        </p>
      </div>

      <form
        onSubmit={handleCreateVariation}
        className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <input
          type="text"
          placeholder="변주 이름 (예: 사복 · 카페, 하복 교복, 포니테일)"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          required
          className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <select
          value={newCategory}
          onChange={(e) =>
            setNewCategory(e.target.value as CharacterVariationCategory)
          }
          className="rounded border border-zinc-300 bg-white px-2 py-1.5 text-xs sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950"
        >
          {CHARACTER_VARIATION_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {CHARACTER_VARIATION_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="변주 메모 (예: 흰 니트, 베이지 롱스커트, 낮게 묶은 머리)"
          value={newBrief}
          onChange={(e) => setNewBrief(e.target.value)}
          className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <button
          type="submit"
          disabled={creating || !newName.trim()}
          className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 sm:col-span-2"
        >
          {creating ? "추가 중..." : "+ 변주 추가"}
        </button>
      </form>

      {variations.length > 0 ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {variations.map((v) => {
              const selected = activeVar?.id === v.id;
              const running = getActiveJobsForTarget(v.id).length > 0;
              return (
                <div
                  key={v.id}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                    selected
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40"
                      : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedVarId(v.id)}
                    className="flex items-center gap-1.5 text-left"
                  >
                    {running ? (
                      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
                    ) : null}
                    <span className="rounded bg-zinc-100 px-1 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {CHARACTER_VARIATION_CATEGORY_LABELS[v.category]}
                    </span>
                    <span className="font-medium">{v.name}</span>
                    {v.sheetMediaId ? (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                        · 시트
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteVariation(v.id)}
                    className="ml-1 rounded px-1 text-[11px] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>

          {activeVar ? (
            <CharacterVariationEditor
              key={`${activeVar.id}:${activeVar.updatedAt}`}
              projectId={projectId}
              character={character}
              variation={activeVar}
              selectedProviderId={selectedProviderId}
              selectedModel={selectedModel}
              enqueueJob={enqueueJob}
              pushToast={pushToast}
              onRefresh={onRefresh}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CharacterVariationEditor({
  projectId,
  character,
  variation,
  selectedProviderId,
  selectedModel,
  enqueueJob,
  pushToast,
  onRefresh,
}: {
  projectId: string;
  character: CharacterRecord;
  variation: CharacterVariationRecord;
  selectedProviderId: string;
  selectedModel: string;
  enqueueJob: ReturnType<typeof useJobs>["enqueueJob"];
  pushToast: ReturnType<typeof useJobs>["pushToast"];
  onRefresh: () => Promise<void>;
}) {
  const { getActiveJobsForTarget, getLatestJobForTarget } = useJobs();
  const [name, setName] = useState(variation.name);
  const [category, setCategory] = useState<CharacterVariationCategory>(
    variation.category,
  );
  const [brief, setBrief] = useState(variation.brief);
  const [detailedDescription, setDetailedDescription] = useState(
    variation.detailedDescription,
  );
  const [promptFragments, setPromptFragments] = useState(
    variation.promptFragments,
  );
  const [customSheetPrompt, setCustomSheetPrompt] = useState<string | null>(
    null,
  );
  const [aspectRatio, setAspectRatio] = useState<PixaiAspectRatio>("16:9");
  const [useBaseSheetRef, setUseBaseSheetRef] = useState(true);
  const [saving, setSaving] = useState(false);

  const activeJobs = getActiveJobsForTarget(variation.id);
  const latestExpandJob = getLatestJobForTarget(
    variation.id,
    "llm-expand-character-variation",
  );
  const suggestedSheetPrompt =
    typeof latestExpandJob?.result?.sheetPrompt === "string"
      ? latestExpandJob.result.sheetPrompt
      : "";
  const sheetPromptValue = customSheetPrompt ?? suggestedSheetPrompt;

  async function persistVariation(): Promise<boolean> {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(character.id)}/variations/${encodeURIComponent(variation.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category,
          brief,
          detailedDescription,
          promptFragments,
        }),
      },
    );
    const data = (await res.json()) as { ok: boolean; message?: string };
    if (!res.ok || !data.ok) {
      pushToast({
        variant: "error",
        title: "변주 저장 실패",
        message: data.message,
      });
      return false;
    }
    return true;
  }

  async function handleSave() {
    setSaving(true);
    try {
      const ok = await persistVariation();
      if (ok) {
        await onRefresh();
        pushToast({
          variant: "success",
          title: "변주 저장됨",
          message: `${character.name} (${name})`,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleExpandWithLlm() {
    const ok = await persistVariation();
    if (!ok) return;
    await enqueueJob({
      kind: "llm-expand-character-variation",
      projectId,
      characterId: character.id,
      variationId: variation.id,
      brief,
      useBaseSheetImage: useBaseSheetRef,
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
    });
  }

  async function handleGenerateSheet() {
    const ok = await persistVariation();
    if (!ok) return;
    await enqueueJob({
      kind: "pixai-generate-character-variation",
      projectId,
      characterId: character.id,
      variationId: variation.id,
      promptOverride: sheetPromptValue.trim() || undefined,
      aspectRatio,
      useBaseSheetReference: useBaseSheetRef,
    });
  }

  async function handleUploadSheet(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setSaving(true);
    try {
      const { asset } = await uploadLocalMediaFile(file);
      await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(character.id)}/variations/${encodeURIComponent(variation.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sheetMediaId: asset.id }),
        },
      );
      await onRefresh();
      pushToast({
        variant: "success",
        title: "변주 시트 업로드됨",
        message: `${character.name} (${name})`,
      });
    } catch (err) {
      pushToast({
        variant: "error",
        title: "업로드 실패",
        message: err instanceof Error ? err.message : "업로드 오류",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold">
          변주 편집: {character.name} — {variation.name}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExpandWithLlm()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            LLM 변주 서술·태그 생성
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {saving ? "저장 중..." : "변주 저장"}
          </button>
        </div>
      </div>

      {activeJobs.length > 0 ? (
        <div className="space-y-1 rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          {activeJobs.map((job) => (
            <div key={job.id} className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
              <span className="font-medium">{job.title}</span>
              <span className="opacity-80">— {job.stage}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <input
          type="text"
          placeholder="변주 이름"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <select
          value={category}
          onChange={(e) =>
            setCategory(e.target.value as CharacterVariationCategory)
          }
          className="rounded border border-zinc-300 bg-white px-2 py-1.5 text-xs sm:col-span-3 dark:border-zinc-700 dark:bg-zinc-950"
        >
          {CHARACTER_VARIATION_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {CHARACTER_VARIATION_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="간단 메모"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4 dark:border-zinc-700 dark:bg-zinc-950"
        />
      </div>

      <textarea
        rows={3}
        placeholder="변주 상세 서술 (의상 소재, 색감, 헤어/소품 포인트)"
        value={detailedDescription}
        onChange={(e) => setDetailedDescription(e.target.value)}
        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
      />

      <textarea
        rows={2}
        placeholder="변주 적용 영문 프롬프트 태그 (예: 1girl, black bob hair, oversized cream knit sweater, brown pleated skirt)"
        value={promptFragments}
        onChange={(e) => setPromptFragments(e.target.value)}
        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-950"
      />

      {character.sheetMediaId ? (
        <label className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
          <input
            type="checkbox"
            checked={useBaseSheetRef}
            onChange={(e) => setUseBaseSheetRef(e.target.checked)}
          />
          <span>
            기본 캐릭터 시트 참고 (Image 1로 첨부하여 얼굴·화풍·비율 유지하고
            의상/스타일만 변경)
          </span>
        </label>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value as PixaiAspectRatio)}
            className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
          >
            {VARIATION_ASPECTS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleGenerateSheet()}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
          >
            PixAI 변주 시트 생성
          </button>
          <label className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900">
            시트 업로드
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => void handleUploadSheet(e)}
            />
          </label>
        </div>
      </div>

      {sheetPromptValue ? (
        <textarea
          rows={2}
          placeholder="변주 시트 프롬프트 (수정 가능)"
          value={sheetPromptValue}
          onChange={(e) => setCustomSheetPrompt(e.target.value)}
          className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-950"
        />
      ) : null}

      {variation.sheetMediaId ? (
        <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
          <Image
            src={`/api/media/${variation.sheetMediaId}`}
            alt={`${character.name} (${variation.name}) sheet`}
            width={1280}
            height={720}
            unoptimized
            className="max-h-80 w-full bg-white object-contain dark:bg-zinc-950"
          />
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-zinc-300 py-5 text-center text-[11px] text-zinc-500 dark:border-zinc-700">
          아직 이 변주의 시트 이미지가 없습니다. 생성하거나 업로드하세요.
        </p>
      )}
    </div>
  );
}
