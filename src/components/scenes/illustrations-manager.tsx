"use client";

import Image from "next/image";
import { useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import type { BackgroundElementRecord } from "@/lib/db/repositories/background-elements";
import type { BackgroundRecord } from "@/lib/db/repositories/backgrounds";
import type { CharacterRecord } from "@/lib/db/repositories/characters";
import type { IllustrationRecord } from "@/lib/db/repositories/illustrations";
import { PIXAI_ASPECT_RATIOS, type PixaiAspectRatio } from "@/lib/pixai/types";

interface IllustrationsManagerProps {
  projectId: string;
  backgrounds: BackgroundRecord[];
  elements: BackgroundElementRecord[];
  characters: CharacterRecord[];
  illustrations: IllustrationRecord[];
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}

interface RefMediaOption {
  mediaId: string;
  label: string;
}

export function IllustrationsManager({
  projectId,
  backgrounds,
  elements,
  characters,
  illustrations,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: IllustrationsManagerProps) {
  const { getActiveJobsForTarget } = useJobs();
  const [selectedId, setSelectedId] = useState<string | null>(
    illustrations[0]?.id ?? null,
  );
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);

  const activeIll =
    illustrations.find((i) => i.id === selectedId) ?? illustrations[0] ?? null;

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/illustrations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: newTitle,
            backgroundId: backgrounds[0]?.id ?? null,
          }),
        },
      );
      const data = (await res.json()) as {
        ok: boolean;
        illustration?: IllustrationRecord;
      };
      if (res.ok && data.ok && data.illustration) {
        setNewTitle("");
        setSelectedId(data.illustration.id);
        await onRefresh();
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(illId: string) {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/illustrations/${encodeURIComponent(illId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      if (selectedId === illId) {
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
          <h3 className="text-sm font-semibold">새 일러스트 삽화 만들기</h3>
          <div className="mt-3 space-y-2.5">
            <input
              type="text"
              placeholder="삽화 제목 (예: 표지 · 다락방의 만남)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="submit"
              disabled={creating || !newTitle.trim()}
              className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {creating ? "추가 중..." : "삽화 추가"}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="text-sm font-semibold">
            삽화 목록 ({illustrations.length})
          </h3>
          {illustrations.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">등록된 삽화가 없습니다.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {illustrations.map((ill) => {
                const selected = ill.id === activeIll?.id;
                const runningJobs = getActiveJobsForTarget(ill.id);
                return (
                  <li
                    key={ill.id}
                    className={`rounded-lg border p-2.5 ${
                      selected
                        ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                        : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(ill.id)}
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium">{ill.title}</span>
                          {runningJobs.length > 0 ? (
                            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
                          ) : null}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                          {ill.aspectRatio} ·{" "}
                          {ill.resultMediaId ? "이미지 완료" : ill.status}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(ill.id)}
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
        {activeIll ? (
          <IllustrationEditor
            key={`${activeIll.id}:${activeIll.updatedAt}`}
            projectId={projectId}
            illustration={activeIll}
            backgrounds={backgrounds}
            elements={elements}
            characters={characters}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={onRefresh}
          />
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
            왼쪽에서 일러스트 삽화를 추가하거나 선택하세요.
          </div>
        )}
      </div>
    </div>
  );
}

function IllustrationEditor({
  projectId,
  illustration,
  backgrounds,
  elements,
  characters,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: {
  projectId: string;
  illustration: IllustrationRecord;
  backgrounds: BackgroundRecord[];
  elements: BackgroundElementRecord[];
  characters: CharacterRecord[];
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}) {
  const { enqueueJob, pushToast, getActiveJobsForTarget } = useJobs();

  const [title, setTitle] = useState(illustration.title);
  const [backgroundId, setBackgroundId] = useState<string>(
    illustration.backgroundId ?? "",
  );
  const [characterIds, setCharacterIds] = useState<string[]>(
    illustration.characterIds,
  );
  const [characterVariations, setCharacterVariations] = useState<
    Record<string, string>
  >(illustration.characterVariations);
  const [elementIds, setElementIds] = useState<string[]>(illustration.elementIds);
  const [placementNotes, setPlacementNotes] = useState(
    illustration.placementNotes,
  );
  const [contextMediaIds, setContextMediaIds] = useState<string[]>(
    illustration.contextMediaIds,
  );
  const [compiledPrompt, setCompiledPrompt] = useState(
    illustration.compiledPrompt,
  );
  const [negativePrompt, setNegativePrompt] = useState(
    illustration.negativePrompt,
  );
  const [aspectRatio, setAspectRatio] = useState<PixaiAspectRatio>(
    (PIXAI_ASPECT_RATIOS as readonly string[]).includes(illustration.aspectRatio)
      ? (illustration.aspectRatio as PixaiAspectRatio)
      : "3:4",
  );
  const [saving, setSaving] = useState(false);

  const activeJobs = getActiveJobsForTarget(illustration.id);

  // Collect all available reference images from selected/project assets
  const availableRefMedia: RefMediaOption[] = [];
  const seenMedia = new Set<string>();
  const addMediaOpt = (mediaId: string | null | undefined, label: string) => {
    if (!mediaId || seenMedia.has(mediaId)) return;
    seenMedia.add(mediaId);
    availableRefMedia.push({ mediaId, label });
  };

  for (const ch of characters) {
    addMediaOpt(ch.sheetMediaId, `캐릭터시트: ${ch.name}`);
    for (const v of ch.variations ?? []) {
      addMediaOpt(v.sheetMediaId, `${ch.name} 변주 (${v.name})`);
    }
    ch.extraMediaIds.forEach((mId, idx) =>
      addMediaOpt(mId, `${ch.name} 추가 #${idx + 1}`),
    );
  }
  for (const bg of backgrounds) {
    addMediaOpt(bg.referenceMediaId, `배경: ${bg.name}`);
  }
  for (const el of elements) {
    addMediaOpt(el.referenceMediaId, `소품: ${el.name}`);
  }

  function toggleItem(
    id: string,
    list: string[],
    setter: (next: string[]) => void,
  ) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  function toggleContextMedia(mediaId: string) {
    if (contextMediaIds.includes(mediaId)) {
      setContextMediaIds(contextMediaIds.filter((x) => x !== mediaId));
    } else if (contextMediaIds.length < 3) {
      setContextMediaIds([...contextMediaIds, mediaId]);
    } else {
      pushToast({
        variant: "info",
        title: "최대 3장 선택 가능",
        message: "PixAI Tsubaki.3 contextImages는 최대 3장까지 지원합니다.",
      });
    }
  }

  async function persistFields(): Promise<boolean> {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/illustrations/${encodeURIComponent(illustration.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          backgroundId: backgroundId || null,
          characterIds,
          characterVariations,
          elementIds,
          placementNotes,
          contextMediaIds,
          compiledPrompt,
          negativePrompt,
          aspectRatio,
        }),
      },
    );
    const data = (await res.json()) as { ok: boolean; message?: string };
    if (!res.ok || !data.ok) {
      pushToast({
        variant: "error",
        title: "삽화 저장 실패",
        message: data.message,
      });
      return false;
    }
    return true;
  }

  async function handleSave() {
    setSaving(true);
    try {
      const ok = await persistFields();
      if (ok) {
        await onRefresh();
        pushToast({ variant: "success", title: "삽화 설정 저장됨", message: title });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCompilePrompt() {
    const ok = await persistFields();
    if (!ok) return;
    await enqueueJob({
      kind: "llm-compile-illustration",
      projectId,
      illustrationId: illustration.id,
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
    });
  }

  async function handleGeneratePixai() {
    const ok = await persistFields();
    if (!ok) return;
    await enqueueJob({
      kind: "pixai-generate-illustration",
      projectId,
      illustrationId: illustration.id,
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{illustration.title}</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleCompilePrompt()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            LLM 초상세 프롬프트 생성
          </button>
          <button
            type="button"
            disabled={!compiledPrompt.trim()}
            onClick={() => void handleGeneratePixai()}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            PixAI 삽화 생성
          </button>
        </div>
      </div>

      {activeJobs.length > 0 ? (
        <div className="space-y-1 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          {activeJobs.map((job) => (
            <div key={job.id} className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-600" />
              <span className="font-medium">{job.title}</span>
              <span>({job.stage})</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            제목
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            비율 (Aspect Ratio)
          </label>
          <select
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value as PixaiAspectRatio)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          >
            {PIXAI_ASPECT_RATIOS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          배경 선택
        </label>
        <select
          value={backgroundId}
          onChange={(e) => setBackgroundId(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">(배경 미지정)</option>
          {backgrounds.map((bg) => (
            <option key={bg.id} value={bg.id}>
              {bg.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            등장인물 ({characterIds.length}명 선택)
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {characters.length === 0 ? (
              <span className="text-xs text-zinc-400">등록된 인물 없음</span>
            ) : (
              characters.map((ch) => {
                const checked = characterIds.includes(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => toggleItem(ch.id, characterIds, setCharacterIds)}
                    className={`rounded-full border px-2.5 py-1 text-xs transition ${
                      checked
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                    }`}
                  >
                    {ch.name}
                  </button>
                );
              })
            )}
          </div>
          {characterIds.some((cid) => {
            const ch = characters.find((c) => c.id === cid);
            return Boolean(ch && ch.variations?.length > 0);
          }) ? (
            <div className="mt-2 space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-900">
              <span className="block text-[11px] font-medium text-zinc-500">
                등장인물 의상 · 스타일 변주:
              </span>
              {characterIds.map((cid) => {
                const ch = characters.find((c) => c.id === cid);
                if (!ch || !ch.variations?.length) return null;
                return (
                  <div
                    key={cid}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium">{ch.name}</span>
                    <select
                      value={characterVariations[cid] ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCharacterVariations((prev) => {
                          const next = { ...prev };
                          if (val) next[cid] = val;
                          else delete next[cid];
                          return next;
                        });
                      }}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="">기본 의상/스타일</option>
                      {ch.variations.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <div>
          <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            벽지 · 소품 ({elementIds.length}개 선택)
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {elements.length === 0 ? (
              <span className="text-xs text-zinc-400">등록된 소품 없음</span>
            ) : (
              elements.map((el) => {
                const checked = elementIds.includes(el.id);
                return (
                  <button
                    key={el.id}
                    type="button"
                    onClick={() => toggleItem(el.id, elementIds, setElementIds)}
                    className={`rounded-full border px-2.5 py-1 text-xs transition ${
                      checked
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                    }`}
                  >
                    {el.name}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          배치 · 포즈 · 카메라 구도 · 시선 지시
        </label>
        <textarea
          rows={3}
          placeholder="예: 로우 앵글 대각선 구도. 전경 왼쪽 책상 모서리에 황동 스탠드가 있고, 중경 중앙 창가에 하린이 뒤돌아 서서 노을빛을 받으며 서연을 바라보고 있다."
          value={placementNotes}
          onChange={(e) => setPlacementNotes(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      {availableRefMedia.length > 0 ? (
        <div>
          <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            레퍼런스 이미지 첨부 (`contextImages` · {contextMediaIds.length}/3 선택, 미선택 시 자동 선택)
          </span>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {availableRefMedia.map((opt) => {
              const selected = contextMediaIds.includes(opt.mediaId);
              return (
                <button
                  key={opt.mediaId}
                  type="button"
                  onClick={() => toggleContextMedia(opt.mediaId)}
                  className={`overflow-hidden rounded-lg border text-left transition ${
                    selected
                      ? "border-indigo-500 ring-2 ring-indigo-500/40"
                      : "border-zinc-200 opacity-75 hover:opacity-100 dark:border-zinc-800"
                  }`}
                >
                  <Image
                    src={`/api/media/${opt.mediaId}`}
                    alt={opt.label}
                    width={160}
                    height={160}
                    unoptimized
                    className="h-16 w-full bg-zinc-100 object-cover dark:bg-zinc-900"
                  />
                  <div className="truncate px-1.5 py-1 text-[10px]">
                    {opt.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div>
        <div className="flex items-center justify-between">
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            컴파일된 초상세 영문 프롬프트
          </label>
          <span className="font-mono text-[11px] text-zinc-500">
            {compiledPrompt.length} / 9500자
          </span>
        </div>
        <textarea
          rows={6}
          value={compiledPrompt}
          onChange={(e) => setCompiledPrompt(e.target.value)}
          placeholder="상단의 [LLM 초상세 프롬프트 생성]을 누르거나 직접 입력하세요."
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Negative Prompt
        </label>
        <input
          type="text"
          value={negativePrompt}
          onChange={(e) => setNegativePrompt(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div className="flex justify-end border-t border-zinc-200 pt-3 dark:border-zinc-800">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? "저장 중..." : "삽화 설정 저장"}
        </button>
      </div>

      <div className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">생성된 일러스트 결과</h3>
          {illustration.resultMediaId ? (
            <a
              href={`/api/media/${illustration.resultMediaId}`}
              download={`${illustration.title}.png`}
              className="rounded border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              다운로드
            </a>
          ) : null}
        </div>
        {illustration.resultMediaId ? (
          <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
            <Image
              src={`/api/media/${illustration.resultMediaId}`}
              alt={illustration.title}
              width={1280}
              height={1280}
              unoptimized
              className="max-h-[32rem] w-full bg-zinc-100 object-contain dark:bg-zinc-900"
            />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-zinc-300 py-8 text-center text-xs text-zinc-500 dark:border-zinc-700">
            아직 생성된 이미지가 없습니다.
          </p>
        )}
      </div>
    </div>
  );
}
