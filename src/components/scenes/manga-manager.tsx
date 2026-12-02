"use client";

import Image from "next/image";
import { useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import {
  MANGA_LAYOUT_TEMPLATES,
  SPEECH_BUBBLE_STYLES,
  type MangaLayoutTemplateId,
  type SpeechBubble,
  type SpeechBubbleStyle,
} from "@/lib/db/manga-layouts";
import type { BackgroundElementRecord } from "@/lib/db/repositories/background-elements";
import type { BackgroundRecord } from "@/lib/db/repositories/backgrounds";
import type { CharacterRecord } from "@/lib/db/repositories/characters";
import type {
  MangaPageRecord,
  MangaPanelRecord,
} from "@/lib/db/repositories/manga";
import { PIXAI_ASPECT_RATIOS, type PixaiAspectRatio } from "@/lib/pixai/types";
import { MangaPageComposer } from "./manga-page-composer";
import { PanelInpaintModal } from "./panel-inpaint-modal";

interface MangaManagerProps {
  projectId: string;
  backgrounds: BackgroundRecord[];
  elements: BackgroundElementRecord[];
  characters: CharacterRecord[];
  pages: MangaPageRecord[];
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}

const BUBBLE_STYLE_LABELS: Record<SpeechBubbleStyle, string> = {
  speech: "대사 말풍선",
  thought: "속마음",
  shout: "외침/강조",
  narration: "내레이션 박스",
};

export function MangaManager({
  projectId,
  backgrounds,
  elements,
  characters,
  pages,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: MangaManagerProps) {
  const { enqueueJob, pushToast, getActiveJobsForTarget } = useJobs();

  const [selectedPageId, setSelectedPageId] = useState<string | null>(
    pages[0]?.id ?? null,
  );
  const [newPageTitle, setNewPageTitle] = useState("");
  const [newTemplate, setNewTemplate] =
    useState<MangaLayoutTemplateId>("4-koma-vertical");
  const [creatingPage, setCreatingPage] = useState(false);

  const [viewMode, setViewMode] = useState<"panels" | "composer">("panels");

  // AI storyboard form state
  const [plotBrief, setPlotBrief] = useState("");
  const [planBgId, setPlanBgId] = useState<string>(backgrounds[0]?.id ?? "");
  const [planCharIds, setPlanCharIds] = useState<string[]>(
    characters.map((c) => c.id),
  );
  const [planCharVariations, setPlanCharVariations] = useState<
    Record<string, string>
  >({});

  const activePage =
    pages.find((p) => p.id === selectedPageId) ?? pages[0] ?? null;

  const pageActiveJobs = activePage
    ? getActiveJobsForTarget(activePage.id)
    : [];

  async function handleCreatePage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatingPage(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/manga-pages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: newPageTitle.trim() || undefined,
            layoutTemplate: newTemplate,
          }),
        },
      );
      const data = (await res.json()) as {
        ok: boolean;
        page?: MangaPageRecord;
      };
      if (res.ok && data.ok && data.page) {
        setNewPageTitle("");
        setSelectedPageId(data.page.id);
        await onRefresh();
      }
    } finally {
      setCreatingPage(false);
    }
  }

  async function handleDeletePage(pageId: string) {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/manga-pages/${encodeURIComponent(pageId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      if (selectedPageId === pageId) {
        setSelectedPageId(null);
      }
      await onRefresh();
    }
  }

  async function handlePlanPage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activePage || !plotBrief.trim()) return;
    await enqueueJob({
      kind: "llm-plan-manga-page",
      projectId,
      pageId: activePage.id,
      plotBrief: plotBrief.trim(),
      backgroundId: planBgId || undefined,
      characterIds: planCharIds,
      characterVariations: planCharVariations,
      elementIds: elements
        .filter((e) => !planBgId || e.backgroundId === planBgId)
        .map((e) => e.id),
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
    });
  }

  async function handleBatchGenerateMissingPanels() {
    if (!activePage) return;
    const targets = activePage.panels.filter(
      (p) => p.compiledPrompt.trim().length > 0 && !p.resultMediaId,
    );
    if (targets.length === 0) {
      pushToast({
        variant: "info",
        title: "생성할 컷 없음",
        message: "프롬프트가 있고 아직 이미지가 없는 컷이 없습니다.",
      });
      return;
    }

    for (const panel of targets) {
      await enqueueJob({
        kind: "pixai-generate-panel",
        projectId,
        pageId: activePage.id,
        panelId: panel.id,
      });
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">페이지 선택:</span>
            {pages.map((p) => {
              const selected = p.id === activePage?.id;
              return (
                <div key={p.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setSelectedPageId(p.id)}
                    className={`rounded-l-lg border px-3 py-1.5 text-xs font-medium ${
                      selected
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
                    }`}
                  >
                    {p.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeletePage(p.id)}
                    aria-label="페이지 삭제"
                    className="rounded-r-lg border border-l-0 border-zinc-300 px-2 py-1.5 text-xs text-red-500 hover:bg-red-50 dark:border-zinc-700 dark:hover:bg-red-950/40"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleCreatePage} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="새 페이지 제목 (선택)"
              value={newPageTitle}
              onChange={(e) => setNewPageTitle(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
            <select
              value={newTemplate}
              onChange={(e) =>
                setNewTemplate(e.target.value as MangaLayoutTemplateId)
              }
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            >
              {Object.values(MANGA_LAYOUT_TEMPLATES).map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={creatingPage}
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              + 페이지 추가
            </button>
          </form>
        </div>
      </section>

      {activePage ? (
        <>
          <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">
                  AI 컷씬 스토리보드 자동 기획 ({activePage.panels.length}컷 ·{" "}
                  {MANGA_LAYOUT_TEMPLATES[activePage.layoutTemplate]?.label ??
                    activePage.layoutTemplate}
                  )
                </h2>
                <p className="text-xs text-zinc-500">
                  페이지 줄거리와 등장인물을 적으면 LLM이 각 컷의 구도·대사·영문 프롬프트를
                  백그라운드에서 한 번에 채워줍니다.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleBatchGenerateMissingPanels()}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  미생성 컷 일괄 PixAI 생성
                </button>
                <div className="inline-flex rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700">
                  <button
                    type="button"
                    onClick={() => setViewMode("panels")}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      viewMode === "panels"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    컷별 편집기
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("composer")}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      viewMode === "composer"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    페이지 조판 & 내보내기
                  </button>
                </div>
              </div>
            </div>

            {pageActiveJobs.length > 0 ? (
              <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                {pageActiveJobs[0].title} — {pageActiveJobs[0].stage}
              </div>
            ) : null}

            <form onSubmit={handlePlanPage} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <select
                  value={planBgId}
                  onChange={(e) => setPlanBgId(e.target.value)}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs md:col-span-3 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">(기본 배경 선택)</option>
                  {backgrounds.map((bg) => (
                    <option key={bg.id} value={bg.id}>
                      {bg.name}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center gap-1.5 md:col-span-9">
                  <span className="text-xs text-zinc-500">출연 인물:</span>
                  {characters.map((ch) => {
                    const checked = planCharIds.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() =>
                          setPlanCharIds((prev) =>
                            prev.includes(ch.id)
                              ? prev.filter((x) => x !== ch.id)
                              : [...prev, ch.id],
                          )
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-xs ${
                          checked
                            ? "border-indigo-500 bg-indigo-600 text-white"
                            : "border-zinc-300 dark:border-zinc-700"
                        }`}
                      >
                        {ch.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {planCharIds.some((cid) => {
                const ch = characters.find((c) => c.id === cid);
                return Boolean(ch && ch.variations?.length > 0);
              }) ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                  <span className="font-medium text-zinc-500">
                    기획 적용 변주:
                  </span>
                  {planCharIds.map((cid) => {
                    const ch = characters.find((c) => c.id === cid);
                    if (!ch || !ch.variations?.length) return null;
                    return (
                      <label key={cid} className="flex items-center gap-1.5">
                        <span>{ch.name}</span>
                        <select
                          value={planCharVariations[cid] ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPlanCharVariations((prev) => {
                              const next = { ...prev };
                              if (val) next[cid] = val;
                              else delete next[cid];
                              return next;
                            });
                          }}
                          className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                        >
                          <option value="">기본</option>
                          {ch.variations.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
                </div>
              ) : null}

              <div className="flex flex-col gap-2 sm:flex-row">
                <textarea
                  rows={2}
                  placeholder="페이지 줄거리/연출 (예: 1컷: 문이 열리며 하린이 들어온다. 2컷: 책상 위 편지를 발견하고 놀란다. 3컷: 창밖을 보며 결심한 표정. 4컷: 클로즈업으로 '가자.'라고 말한다.)"
                  value={plotBrief}
                  onChange={(e) => setPlotBrief(e.target.value)}
                  required
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
                <button
                  type="submit"
                  disabled={!plotBrief.trim()}
                  className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  LLM 컷씬 자동 기획
                </button>
              </div>
            </form>
          </section>

          {viewMode === "composer" ? (
            <MangaPageComposer
              projectId={projectId}
              page={activePage}
              onRefresh={onRefresh}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {activePage.panels.map((panel) => (
                <PanelEditorCard
                  key={`${panel.id}:${panel.updatedAt}`}
                  projectId={projectId}
                  pageId={activePage.id}
                  panel={panel}
                  backgrounds={backgrounds}
                  elements={elements}
                  characters={characters}
                  selectedProviderId={selectedProviderId}
                  selectedModel={selectedModel}
                  onRefresh={onRefresh}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-300 p-12 text-center text-sm text-zinc-500 dark:border-zinc-700">
          상단에서 새 만화 페이지를 추가해 시작하세요.
        </div>
      )}
    </div>
  );
}

function PanelEditorCard({
  projectId,
  pageId,
  panel,
  backgrounds,
  elements,
  characters,
  selectedProviderId,
  selectedModel,
  onRefresh,
}: {
  projectId: string;
  pageId: string;
  panel: MangaPanelRecord;
  backgrounds: BackgroundRecord[];
  elements: BackgroundElementRecord[];
  characters: CharacterRecord[];
  selectedProviderId: string;
  selectedModel: string;
  onRefresh: () => Promise<void>;
}) {
  const { enqueueJob, pushToast, getActiveJobsForTarget } = useJobs();

  const [sceneDescription, setSceneDescription] = useState(
    panel.sceneDescription,
  );
  const [cameraAngle, setCameraAngle] = useState(panel.cameraAngle);
  const [backgroundId, setBackgroundId] = useState(panel.backgroundId ?? "");
  const [characterIds, setCharacterIds] = useState<string[]>(panel.characterIds);
  const [characterVariations, setCharacterVariations] = useState<
    Record<string, string>
  >(panel.characterVariations);
  const [compiledPrompt, setCompiledPrompt] = useState(panel.compiledPrompt);
  const [negativePrompt, setNegativePrompt] = useState(panel.negativePrompt);
  const [aspectRatio, setAspectRatio] = useState<PixaiAspectRatio>(
    (PIXAI_ASPECT_RATIOS as readonly string[]).includes(panel.aspectRatio)
      ? (panel.aspectRatio as PixaiAspectRatio)
      : "3:4",
  );
  const [dialogue, setDialogue] = useState<SpeechBubble[]>(panel.dialogue);
  const [showOriginal, setShowOriginal] = useState(false);
  const [inpaintOpen, setInpaintOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeJobs = getActiveJobsForTarget(panel.id);
  const activeMediaId = showOriginal
    ? panel.resultMediaId
    : (panel.editedMediaId ?? panel.resultMediaId);

  async function persistPanel(): Promise<boolean> {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/manga-pages/${encodeURIComponent(pageId)}/panels/${encodeURIComponent(panel.id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backgroundId: backgroundId || null,
          characterIds,
          characterVariations,
          sceneDescription,
          cameraAngle,
          dialogue,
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
        title: `컷 #${panel.panelIndex + 1} 저장 실패`,
        message: data.message,
      });
      return false;
    }
    return true;
  }

  async function handleSave() {
    setSaving(true);
    try {
      const ok = await persistPanel();
      if (ok) {
        await onRefresh();
        pushToast({
          variant: "success",
          title: `컷 #${panel.panelIndex + 1} 저장됨`,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCompilePrompt() {
    const ok = await persistPanel();
    if (!ok) return;
    await enqueueJob({
      kind: "llm-compile-panel",
      projectId,
      pageId,
      panelId: panel.id,
      providerId: selectedProviderId || undefined,
      model: selectedModel || undefined,
    });
  }

  async function handleGeneratePixai() {
    const ok = await persistPanel();
    if (!ok) return;
    await enqueueJob({
      kind: "pixai-generate-panel",
      projectId,
      pageId,
      panelId: panel.id,
    });
  }

  function addBubble() {
    setDialogue((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        speaker: characters[0]?.name ?? "",
        text: "대사를 입력하세요",
        x: 0.3,
        y: 0.25,
        style: "speech",
      },
    ]);
  }

  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
            컷 #{panel.panelIndex + 1}
          </span>
          <select
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value as PixaiAspectRatio)}
            className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          >
            {PIXAI_ASPECT_RATIOS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void handleCompilePrompt()}
            className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
          >
            LLM 프롬프트
          </button>
          <button
            type="button"
            disabled={!compiledPrompt.trim()}
            onClick={() => void handleGeneratePixai()}
            className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            PixAI 생성
          </button>
          {activeMediaId ? (
            <button
              type="button"
              onClick={() => setInpaintOpen(true)}
              className="rounded border border-amber-400 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300"
            >
              AI 편집(Inpaint)
            </button>
          ) : null}
        </div>
      </div>

      {activeJobs.length > 0 ? (
        <div className="rounded bg-indigo-50 px-2.5 py-1.5 text-xs text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">
          {activeJobs[0].title} — {activeJobs[0].stage}
        </div>
      ) : null}

      {activeMediaId ? (
        <div className="space-y-1.5">
          <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
            <Image
              src={`/api/media/${activeMediaId}`}
              alt={`Panel ${panel.panelIndex + 1}`}
              width={768}
              height={768}
              unoptimized
              className="max-h-64 w-full bg-zinc-100 object-contain dark:bg-zinc-900"
            />
          </div>
          {panel.editedMediaId && panel.resultMediaId ? (
            <div className="flex items-center justify-between text-[11px] text-zinc-500">
              <span>
                {showOriginal ? "원본 이미지 표시 중" : "AI 편집본 표시 중"}
              </span>
              <button
                type="button"
                onClick={() => setShowOriginal((v) => !v)}
                className="text-indigo-600 hover:underline dark:text-indigo-400"
              >
                {showOriginal ? "편집본 보기" : "원본과 비교"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <select
          value={backgroundId}
          onChange={(e) => setBackgroundId(e.target.value)}
          className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">(배경 미지정)</option>
          {backgrounds.map((bg) => (
            <option key={bg.id} value={bg.id}>
              {bg.name}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="카메라 앵글 (예: close-up, low angle)"
          value={cameraAngle}
          onChange={(e) => setCameraAngle(e.target.value)}
          className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div className="flex flex-wrap gap-1">
        {characters.map((ch) => {
          const checked = characterIds.includes(ch.id);
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() =>
                setCharacterIds((prev) =>
                  prev.includes(ch.id)
                    ? prev.filter((x) => x !== ch.id)
                    : [...prev, ch.id],
                )
              }
              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                checked
                  ? "border-indigo-500 bg-indigo-600 text-white"
                  : "border-zinc-300 dark:border-zinc-700"
              }`}
            >
              {ch.name}
            </button>
          );
        })}
        {elements.length > 0 ? (
          <span className="ml-1 self-center text-[10px] text-zinc-400">
            · 소품 {panel.elementIds.length}개 연결됨
          </span>
        ) : null}
      </div>

      {characterIds.some((cid) => {
        const ch = characters.find((c) => c.id === cid);
        return Boolean(ch && ch.variations?.length > 0);
      }) ? (
        <div className="flex flex-wrap items-center gap-2 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900">
          <span className="text-zinc-500">컷 변주:</span>
          {characterIds.map((cid) => {
            const ch = characters.find((c) => c.id === cid);
            if (!ch || !ch.variations?.length) return null;
            return (
              <label key={cid} className="flex items-center gap-1">
                <span>{ch.name}</span>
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
                  className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="">기본</option>
                  {ch.variations.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      ) : null}

      <textarea
        rows={2}
        placeholder="컷 씬 설명 (한국어)"
        value={sceneDescription}
        onChange={(e) => setSceneDescription(e.target.value)}
        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
      />

      <textarea
        rows={3}
        placeholder="영문 PixAI 프롬프트"
        value={compiledPrompt}
        onChange={(e) => setCompiledPrompt(e.target.value)}
        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-900"
      />

      <input
        type="text"
        placeholder="네거티브 프롬프트 (예: lowres, speech bubble, text)"
        value={negativePrompt}
        onChange={(e) => setNegativePrompt(e.target.value)}
        className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-900"
      />

      <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">
            말풍선 / 대사 ({dialogue.length})
          </span>
          <button
            type="button"
            onClick={addBubble}
            className="rounded border border-zinc-300 bg-white px-2 py-0.5 text-[11px] hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950"
          >
            + 대사 추가
          </button>
        </div>

        {dialogue.map((bubble, idx) => (
          <div
            key={bubble.id}
            className="space-y-1.5 rounded border border-zinc-200 bg-white p-2 text-xs dark:border-zinc-800 dark:bg-zinc-950"
          >
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                placeholder="화자"
                value={bubble.speaker}
                onChange={(e) =>
                  setDialogue((prev) =>
                    prev.map((b, i) =>
                      i === idx ? { ...b, speaker: e.target.value } : b,
                    ),
                  )
                }
                className="w-24 rounded border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              />
              <select
                value={bubble.style}
                onChange={(e) =>
                  setDialogue((prev) =>
                    prev.map((b, i) =>
                      i === idx
                        ? { ...b, style: e.target.value as SpeechBubbleStyle }
                        : b,
                    ),
                  )
                }
                className="rounded border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              >
                {SPEECH_BUBBLE_STYLES.map((st) => (
                  <option key={st} value={st}>
                    {BUBBLE_STYLE_LABELS[st]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  setDialogue((prev) => prev.filter((_, i) => i !== idx))
                }
                className="ml-auto text-red-500 hover:underline"
              >
                삭제
              </button>
            </div>
            <input
              type="text"
              value={bubble.text}
              onChange={(e) =>
                setDialogue((prev) =>
                  prev.map((b, i) =>
                    i === idx ? { ...b, text: e.target.value } : b,
                  ),
                )
              }
              className="w-full rounded border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
            <div className="flex items-center gap-3 text-[10px] text-zinc-500">
              <label className="flex items-center gap-1">
                X ({Math.round(bubble.x * 100)}%)
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={bubble.x}
                  onChange={(e) =>
                    setDialogue((prev) =>
                      prev.map((b, i) =>
                        i === idx ? { ...b, x: Number(e.target.value) } : b,
                      ),
                    )
                  }
                />
              </label>
              <label className="flex items-center gap-1">
                Y ({Math.round(bubble.y * 100)}%)
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={bubble.y}
                  onChange={(e) =>
                    setDialogue((prev) =>
                      prev.map((b, i) =>
                        i === idx ? { ...b, y: Number(e.target.value) } : b,
                      ),
                    )
                  }
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? "저장 중..." : "컷 저장"}
        </button>
      </div>

      {inpaintOpen && activeMediaId ? (
        <PanelInpaintModal
          projectId={projectId}
          pageId={pageId}
          panelId={panel.id}
          panelIndex={panel.panelIndex}
          baseMediaId={activeMediaId}
          onClose={() => setInpaintOpen(false)}
        />
      ) : null}
    </div>
  );
}
