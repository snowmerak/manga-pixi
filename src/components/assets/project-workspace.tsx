"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import { IllustrationsManager } from "@/components/scenes/illustrations-manager";
import { MangaManager } from "@/components/scenes/manga-manager";
import type { BackgroundElementRecord } from "@/lib/db/repositories/background-elements";
import type { BackgroundRecord } from "@/lib/db/repositories/backgrounds";
import type { CharacterRecord } from "@/lib/db/repositories/characters";
import type { IllustrationRecord } from "@/lib/db/repositories/illustrations";
import type { MangaPageRecord } from "@/lib/db/repositories/manga";
import type { ProjectRecord } from "@/lib/db/repositories/projects";
import type { PublicLlmProvider } from "@/lib/db/repositories/providers";
import { formatPixaiStyleLabel } from "@/lib/pixai/style-presets";
import { BackgroundsManager } from "./backgrounds-manager";
import { CharactersManager } from "./characters-manager";
import { ElementsManager } from "./elements-manager";
import { ProjectStyleSettings } from "./project-style-settings";

type WorkspaceTab =
  | "style"
  | "backgrounds"
  | "elements"
  | "characters"
  | "illustrations"
  | "manga";

interface ProjectWorkspaceProps {
  initialProject: ProjectRecord;
  initialBackgrounds: BackgroundRecord[];
  initialElements: BackgroundElementRecord[];
  initialCharacters: CharacterRecord[];
  initialIllustrations: IllustrationRecord[];
  initialMangaPages: MangaPageRecord[];
}

export function ProjectWorkspace({
  initialProject,
  initialBackgrounds,
  initialElements,
  initialCharacters,
  initialIllustrations,
  initialMangaPages,
}: ProjectWorkspaceProps) {
  const { subscribeProjectCompletion, pushToast } = useJobs();

  const [project, setProject] = useState<ProjectRecord>(initialProject);
  const [backgrounds, setBackgrounds] =
    useState<BackgroundRecord[]>(initialBackgrounds);
  const [elements, setElements] =
    useState<BackgroundElementRecord[]>(initialElements);
  const [characters, setCharacters] =
    useState<CharacterRecord[]>(initialCharacters);
  const [illustrations, setIllustrations] =
    useState<IllustrationRecord[]>(initialIllustrations);
  const [mangaPages, setMangaPages] =
    useState<MangaPageRecord[]>(initialMangaPages);

  const [tab, setTab] = useState<WorkspaceTab>("backgrounds");
  const [elementFilterBgId, setElementFilterBgId] = useState<string | undefined>(
    undefined,
  );

  const [providers, setProviders] = useState<PublicLlmProvider[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>("");
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [refreshingModels, setRefreshingModels] = useState(false);

  const applyProviderList = useCallback((list: PublicLlmProvider[]) => {
    if (!list.length) return;
    setProviders(list);
    setSelectedProviderId((prev) => {
      if (prev && list.some((p) => p.id === prev)) {
        return prev;
      }
      const def = list.find((p) => p.isDefault) ?? list[0];
      setSelectedModel(def.defaultModel);
      return def.id;
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/llm/providers", { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((data: { ok: boolean; providers?: PublicLlmProvider[] }) => {
        if (data.ok && data.providers) {
          applyProviderList(data.providers);
        }
      })
      .catch(() => {
        // Ignore abort / network errors on mount
      });
    return () => {
      controller.abort();
    };
  }, [applyProviderList]);

  const refreshAssets = useCallback(async () => {
    const [pRes, bgRes, elRes, chRes, illRes, pageRes] = await Promise.all([
      fetch(`/api/projects/${encodeURIComponent(project.id)}`, { cache: "no-store" }),
      fetch(`/api/projects/${encodeURIComponent(project.id)}/backgrounds`, {
        cache: "no-store",
      }),
      fetch(`/api/projects/${encodeURIComponent(project.id)}/elements`, {
        cache: "no-store",
      }),
      fetch(`/api/projects/${encodeURIComponent(project.id)}/characters`, {
        cache: "no-store",
      }),
      fetch(`/api/projects/${encodeURIComponent(project.id)}/illustrations`, {
        cache: "no-store",
      }),
      fetch(`/api/projects/${encodeURIComponent(project.id)}/manga-pages`, {
        cache: "no-store",
      }),
    ]);

    const [pData, bgData, elData, chData, illData, pageData] = await Promise.all([
      pRes.json() as Promise<{ ok: boolean; project?: ProjectRecord }>,
      bgRes.json() as Promise<{ ok: boolean; backgrounds?: BackgroundRecord[] }>,
      elRes.json() as Promise<{
        ok: boolean;
        elements?: BackgroundElementRecord[];
      }>,
      chRes.json() as Promise<{ ok: boolean; characters?: CharacterRecord[] }>,
      illRes.json() as Promise<{
        ok: boolean;
        illustrations?: IllustrationRecord[];
      }>,
      pageRes.json() as Promise<{ ok: boolean; pages?: MangaPageRecord[] }>,
    ]);

    if (pData.ok && pData.project) setProject(pData.project);
    if (bgData.ok && bgData.backgrounds) setBackgrounds(bgData.backgrounds);
    if (elData.ok && elData.elements) setElements(elData.elements);
    if (chData.ok && chData.characters) setCharacters(chData.characters);
    if (illData.ok && illData.illustrations)
      setIllustrations(illData.illustrations);
    if (pageData.ok && pageData.pages) setMangaPages(pageData.pages);
  }, [project.id]);

  useEffect(() => {
    return subscribeProjectCompletion(project.id, () => {
      void refreshAssets();
    });
  }, [project.id, refreshAssets, subscribeProjectCompletion]);

  async function handleRefreshModels() {
    if (!selectedProviderId) return;
    setRefreshingModels(true);
    try {
      const res = await fetch(
        `/api/llm/providers/${encodeURIComponent(selectedProviderId)}/models`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as {
        ok: boolean;
        models?: Array<{ id: string }>;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        pushToast({
          variant: "error",
          title: "모델 목록 새로고침 실패",
          message: data.message,
        });
        return;
      }
      const listRes = await fetch("/api/llm/providers", { cache: "no-store" });
      const listData = (await listRes.json()) as {
        ok: boolean;
        providers?: PublicLlmProvider[];
      };
      if (listData.ok && listData.providers) {
        applyProviderList(listData.providers);
      }
      pushToast({
        variant: "success",
        title: "모델 목록 업데이트됨",
        message: `${data.models?.length ?? 0}개 모델을 불러왔습니다.`,
      });
    } finally {
      setRefreshingModels(false);
    }
  }

  const activeProvider =
    providers.find((p) => p.id === selectedProviderId) ?? providers[0] ?? null;

  const modelChoices = activeProvider
    ? activeProvider.models.some((m) => m.id === selectedModel)
      ? activeProvider.models
      : [
          ...(selectedModel
            ? [{ id: selectedModel, displayName: selectedModel }]
            : []),
          ...activeProvider.models,
        ]
    : [];

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-8 font-sans text-zinc-900 dark:bg-black dark:text-zinc-100">
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <header className="space-y-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <Link
                href="/"
                className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                ← 프로젝트 목록으로
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">
                  {project.title}
                </h1>
                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-mono text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {project.mode === "manga" ? "만화" : "일러스트"}
                </span>
              </div>
              {project.styleNotes ? (
                <p className="mt-1 text-xs text-zinc-500">
                  화풍 메모: {project.styleNotes}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTab("style")}
                  className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  스타일: {formatPixaiStyleLabel(project.pixaiStyle)}
                </button>
                <button
                  type="button"
                  onClick={() => setTab("style")}
                  className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                >
                  LoRA {project.pixaiLoras.length}개
                </button>
                {project.styleReferenceMediaId ? (
                  <button
                    type="button"
                    onClick={() => setTab("style")}
                    className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                  >
                    화풍 참고 이미지 활성
                  </button>
                ) : null}
              </div>
            </div>

            {providers.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                <span className="font-medium text-zinc-500">AI 모델:</span>
                <select
                  value={selectedProviderId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedProviderId(nextId);
                    const found = providers.find((p) => p.id === nextId);
                    if (found) {
                      setSelectedModel(found.defaultModel);
                    }
                  }}
                  className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {modelChoices.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={refreshingModels}
                  onClick={() => void handleRefreshModels()}
                  className="rounded border border-zinc-300 px-2 py-1 text-[11px] hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                >
                  {refreshingModels ? "조회 중..." : "새로고침"}
                </button>
              </div>
            ) : null}
          </div>

          <nav className="flex flex-wrap gap-2" aria-label="Asset workspace tabs">
            <button
              type="button"
              onClick={() => setTab("style")}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                tab === "style"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              }`}
            >
              0. 화풍 · LoRA
            </button>
            <button
              type="button"
              onClick={() => setTab("backgrounds")}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                tab === "backgrounds"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              }`}
            >
              1. 배경 마스터 ({backgrounds.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("elements")}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                tab === "elements"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              }`}
            >
              2. 벽지 · 소품 ({elements.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("characters")}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                tab === "characters"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              }`}
            >
              3. 등장인물 ({characters.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("illustrations")}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                tab === "illustrations"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              }`}
            >
              4. 일러스트 삽화 ({illustrations.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("manga")}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                tab === "manga"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              }`}
            >
              5. 만화 컷씬 & 편집 ({mangaPages.length})
            </button>
          </nav>
        </header>

        {tab === "style" ? (
          <ProjectStyleSettings
            project={project}
            characters={characters}
            backgrounds={backgrounds}
            illustrations={illustrations}
            onRefresh={refreshAssets}
          />
        ) : null}

        {tab === "backgrounds" ? (
          <BackgroundsManager
            projectId={project.id}
            backgrounds={backgrounds}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={refreshAssets}
            onJumpToElements={(bgId) => {
              setElementFilterBgId(bgId);
              setTab("elements");
            }}
          />
        ) : null}

        {tab === "elements" ? (
          <ElementsManager
            key={elementFilterBgId ?? "all"}
            projectId={project.id}
            backgrounds={backgrounds}
            elements={elements}
            initialFilterBackgroundId={elementFilterBgId}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={refreshAssets}
          />
        ) : null}

        {tab === "characters" ? (
          <CharactersManager
            projectId={project.id}
            characters={characters}
            projectStyleReferenceMediaId={project.styleReferenceMediaId}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={refreshAssets}
          />
        ) : null}

        {tab === "illustrations" ? (
          <IllustrationsManager
            projectId={project.id}
            backgrounds={backgrounds}
            elements={elements}
            characters={characters}
            illustrations={illustrations}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={refreshAssets}
          />
        ) : null}

        {tab === "manga" ? (
          <MangaManager
            projectId={project.id}
            backgrounds={backgrounds}
            elements={elements}
            characters={characters}
            pages={mangaPages}
            selectedProviderId={selectedProviderId}
            selectedModel={selectedModel}
            onRefresh={refreshAssets}
          />
        ) : null}
      </div>
    </div>
  );
}
