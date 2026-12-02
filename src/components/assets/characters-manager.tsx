"use client";

import Image from "next/image";
import { useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import type { CharacterRecord } from "@/lib/db/repositories/characters";
import type { PixaiAspectRatio } from "@/lib/pixai/types";
import { CharacterVariationsSection } from "./character-variations-section";
import { uploadLocalMediaFile } from "./pixai-job-runner";

interface CharactersManagerProps {
  projectId: string;
  characters: CharacterRecord[];
  projectStyleReferenceMediaId?: string | null;
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}

const SHEET_ASPECTS: PixaiAspectRatio[] = ["16:9", "3:2", "4:3", "1:1"];

export function CharactersManager({
  projectId,
  characters,
  projectStyleReferenceMediaId,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: CharactersManagerProps) {
  const { getActiveJobsForTarget } = useJobs();
  const [selectedId, setSelectedId] = useState<string | null>(
    characters[0]?.id ?? null,
  );
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("");
  const [newBrief, setNewBrief] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const activeChar =
    characters.find((c) => c.id === selectedId) ?? characters[0] ?? null;

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/characters`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newName,
            role: newRole,
            brief: newBrief,
          }),
        },
      );
      const data = (await res.json()) as {
        ok: boolean;
        character?: CharacterRecord;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.character) {
        setCreateError(data.message ?? "캐릭터 추가 실패");
        return;
      }
      setNewName("");
      setNewRole("");
      setNewBrief("");
      setSelectedId(data.character.id);
      await onRefresh();
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(charId: string) {
    setCreateError(null);
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(charId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      if (selectedId === charId) {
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
          <h3 className="text-sm font-semibold">새 등장인물 추가</h3>
          <div className="mt-3 space-y-2.5">
            <input
              type="text"
              placeholder="이름 (예: 하린)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <input
              type="text"
              placeholder="역할 (예: 주인공 · 고교 2학년)"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <textarea
              rows={2}
              placeholder="외형/의상 메모 (예: 은발 단발, 호박색 눈, 낡은 가디건, 검은 스커트)"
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
              {creating ? "추가 중..." : "등장인물 추가"}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="text-sm font-semibold">등장인물 ({characters.length})</h3>
          {characters.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">등록된 등장인물이 없습니다.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {characters.map((ch) => {
                const selected = ch.id === activeChar?.id;
                const runningJobs = getActiveJobsForTarget(ch.id);
                return (
                  <li
                    key={ch.id}
                    className={`rounded-lg border p-2.5 ${
                      selected
                        ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                        : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(ch.id)}
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium">{ch.name}</span>
                          {runningJobs.length > 0 ? (
                            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
                          ) : null}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                          {ch.role ? `${ch.role} · ` : ""}
                          {ch.sheetMediaId ? "시트 있음" : "시트 없음"} · 변주{" "}
                          {ch.variations?.length ?? 0} · 추가{" "}
                          {ch.extraMediaIds.length}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(ch.id)}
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
        {activeChar ? (
          <CharacterEditor
            key={`${activeChar.id}:${activeChar.updatedAt}`}
            projectId={projectId}
            activeChar={activeChar}
            projectStyleReferenceMediaId={projectStyleReferenceMediaId}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={onRefresh}
          />
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
            왼쪽에서 등장인물을 추가하거나 선택하세요.
          </div>
        )}
      </div>
    </div>
  );
}

function CharacterEditor({
  projectId,
  activeChar,
  projectStyleReferenceMediaId,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: {
  projectId: string;
  activeChar: CharacterRecord;
  projectStyleReferenceMediaId?: string | null;
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}) {
  const {
    enqueueJob,
    pushToast,
    getActiveJobsForTarget,
    getLatestJobForTarget,
  } = useJobs();

  const [name, setName] = useState(activeChar.name);
  const [role, setRole] = useState(activeChar.role);
  const [brief, setBrief] = useState(activeChar.brief);
  const [detailedDescription, setDetailedDescription] = useState(
    activeChar.detailedDescription,
  );
  const [promptFragments, setPromptFragments] = useState(
    activeChar.promptFragments,
  );
  const [customSheetPrompt, setCustomSheetPrompt] = useState<string | null>(null);
  const [aspectRatio, setAspectRatio] = useState<PixaiAspectRatio>("16:9");
  const [useSheetForLlm, setUseSheetForLlm] = useState(false);
  const [useProjectStyleRef, setUseProjectStyleRef] = useState(true);
  const [saving, setSaving] = useState(false);

  const activeTargetJobs = getActiveJobsForTarget(activeChar.id);
  const latestExpandJob = getLatestJobForTarget(
    activeChar.id,
    "llm-expand-character",
  );
  const suggestedSheetPrompt =
    typeof latestExpandJob?.result?.sheetPrompt === "string"
      ? latestExpandJob.result.sheetPrompt
      : "";
  const sheetPromptValue = customSheetPrompt ?? suggestedSheetPrompt;

  async function persistEditorFields(): Promise<boolean> {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(activeChar.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          role,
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
        title: "인물 저장 실패",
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
          title: "등장인물 저장됨",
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
      kind: "llm-expand-character",
      projectId,
      characterId: activeChar.id,
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
      brief,
      useSheetImage: useSheetForLlm,
    });
  }

  async function handleGenerateSheet() {
    const ok = await persistEditorFields();
    if (!ok) return;
    await enqueueJob({
      kind: "pixai-generate-asset",
      projectId,
      targetType: "character-sheet",
      targetId: activeChar.id,
      promptOverride: sheetPromptValue.trim() || undefined,
      aspectRatio,
      contextMediaIds: activeChar.sheetMediaId ? [activeChar.sheetMediaId] : [],
      useProjectStyleReference: useProjectStyleRef,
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
        `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(activeChar.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sheetMediaId: asset.id }),
        },
      );
      await onRefresh();
      pushToast({
        variant: "success",
        title: "캐릭터시트 업로드됨",
        message: activeChar.name,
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

  async function handleUploadExtra(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setSaving(true);
    try {
      const { asset } = await uploadLocalMediaFile(file);
      await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(activeChar.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ addExtraMediaId: asset.id }),
        },
      );
      await onRefresh();
      pushToast({
        variant: "success",
        title: "추가 레퍼런스 등록됨",
        message: activeChar.name,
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

  async function handleRemoveExtra(mediaId: string) {
    await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(activeChar.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ removeExtraMediaId: mediaId }),
      },
    );
    await onRefresh();
  }

  return (
    <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{activeChar.name}</h2>
        <button
          type="button"
          onClick={() => void handleExpandWithLlm()}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
        >
          LLM 인물 서술 생성
        </button>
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
            이름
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
            역할 / 나이대
          </label>
          <input
            type="text"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          간단 외형 / 성격 메모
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
          인물 외형·의상·표정 상세 서술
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
          재사용 영문 캐릭터 태그 (Prompt Fragments)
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
          {activeChar.sheetMediaId ? (
            <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={useSheetForLlm}
                onChange={(e) => setUseSheetForLlm(e.target.checked)}
              />
              기존 캐릭터시트 이미지를 분석해서 서술 채우기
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

      <div className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">캐릭터시트 (재활용 레퍼런스)</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as PixaiAspectRatio)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            >
              {SHEET_ASPECTS.map((r) => (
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
              PixAI 캐릭터시트 생성
            </button>
            <label className="cursor-pointer rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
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

        {projectStyleReferenceMediaId &&
        projectStyleReferenceMediaId !== activeChar.sheetMediaId ? (
          <label className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
            <input
              type="checkbox"
              checked={useProjectStyleRef}
              onChange={(e) => setUseProjectStyleRef(e.target.checked)}
            />
            <span>
              프로젝트 화풍 참고 이미지 적용 (인물은 새로 생성하고 그림체·비율만 참조)
            </span>
          </label>
        ) : null}

        {sheetPromptValue ? (
          <div>
            <label className="block text-[11px] font-medium text-zinc-500">
              캐릭터시트 전용 프롬프트 (수정 가능)
            </label>
            <textarea
              rows={2}
              value={sheetPromptValue}
              onChange={(e) => setCustomSheetPrompt(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
        ) : null}

        {activeChar.sheetMediaId ? (
          <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
            <Image
              src={`/api/media/${activeChar.sheetMediaId}`}
              alt={`${activeChar.name} character sheet`}
              width={1280}
              height={720}
              unoptimized
              className="max-h-96 w-full bg-zinc-100 object-contain dark:bg-zinc-900"
            />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-zinc-300 py-8 text-center text-xs text-zinc-500 dark:border-zinc-700">
            아직 캐릭터시트가 없습니다. PixAI로 생성하거나 기존 시트 이미지를 업로드하세요.
          </p>
        )}
      </div>

      <div className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">
            추가 표정 · 의상 레퍼런스 ({activeChar.extraMediaIds.length})
          </h3>
          <label className="cursor-pointer rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
            추가 이미지 업로드
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => void handleUploadExtra(e)}
            />
          </label>
        </div>

        {activeChar.extraMediaIds.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {activeChar.extraMediaIds.map((mediaId) => (
              <div
                key={mediaId}
                className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800"
              >
                <Image
                  src={`/api/media/${mediaId}`}
                  alt="Extra character reference"
                  width={400}
                  height={400}
                  unoptimized
                  className="h-36 w-full bg-zinc-100 object-contain dark:bg-zinc-900"
                />
                <button
                  type="button"
                  onClick={() => void handleRemoveExtra(mediaId)}
                  className="w-full border-t border-zinc-200 py-1 text-[11px] text-red-600 hover:bg-red-50 dark:border-zinc-800 dark:text-red-400"
                >
                  제거
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <CharacterVariationsSection
        projectId={projectId}
        character={activeChar}
        selectedProviderId={selectedProviderId}
        selectedModel={selectedModel}
        onRefresh={onRefresh}
      />
    </div>
  );
}
