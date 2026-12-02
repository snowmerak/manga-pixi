"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { ProjectMode, ProjectRecord } from "@/lib/db/repositories/projects";

export function ProjectsPanel() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<ProjectMode>("manga");
  const [synopsis, setSynopsis] = useState("");
  const [styleNotes, setStyleNotes] = useState("");

  const loadProjects = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch("/api/projects", { cache: "no-store", signal });
    const data = (await res.json()) as {
      ok: boolean;
      projects?: ProjectRecord[];
      message?: string;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.message ?? "프로젝트 목록을 불러오지 못했습니다.");
    }
    return data.projects ?? [];
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadProjects(controller.signal)
      .then((list) => {
        setProjects(list);
        setSelectedId((prev) => prev ?? list[0]?.id ?? null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "불러오기 실패");
        setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [loadProjects]);

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          mode,
          synopsis,
          styleNotes,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        project?: ProjectRecord;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.project) {
        setError(data.message ?? "프로젝트 생성 실패");
        return;
      }

      setTitle("");
      setSynopsis("");
      setStyleNotes("");
      const list = await loadProjects();
      setProjects(list);
      setSelectedId(data.project.id);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const list = await loadProjects();
      setProjects(list);
      setSelectedId((prev) => (prev === id ? (list[0]?.id ?? null) : prev));
    }
  }

  const selectedProject = projects.find((p) => p.id === selectedId) ?? null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-5">
        <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            새 프로젝트 만들기
          </h2>
          <form onSubmit={handleCreate} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="project-title"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                제목
              </label>
              <input
                id="project-title"
                type="text"
                placeholder="예: 낡은 도서관의 오후"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="project-mode"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                작업 모드
              </label>
              <select
                id="project-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as ProjectMode)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="manga">만화 (멀티컷 · 대사 · 편집)</option>
                <option value="illustration">일러스트 삽화 (고밀도 단일 씬)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="project-synopsis"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                시놉시스 / 세계관 메모
              </label>
              <textarea
                id="project-synopsis"
                rows={2}
                placeholder="줄거리나 주요 분위기"
                value={synopsis}
                onChange={(e) => setSynopsis(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="project-style"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                화풍 / 작화 톤 메모
              </label>
              <input
                id="project-style"
                type="text"
                placeholder="예: 깔끔한 흑백 만화 잉킹 + 톤, 또는 수채화풍 컬러"
                value={styleNotes}
                onChange={(e) => setStyleNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>

            {error ? (
              <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
            ) : null}

            <button
              type="submit"
              disabled={creating || !title.trim()}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {creating ? "생성 중..." : "프로젝트 생성"}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            저장된 프로젝트 ({projects.length})
          </h2>
          {loading ? (
            <p className="mt-3 text-sm text-zinc-500">불러오는 중...</p>
          ) : projects.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">
              아직 프로젝트가 없습니다. 위에서 새 프로젝트를 만들어 보세요.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {projects.map((project) => {
                const isSelected = project.id === selectedId;
                return (
                  <li
                    key={project.id}
                    className={`rounded-lg border p-3 transition ${
                      isSelected
                        ? "border-indigo-500 bg-indigo-50/50 dark:border-indigo-500 dark:bg-indigo-950/30"
                        : "border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(project.id)}
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {project.title}
                          </span>
                          <span className="rounded bg-zinc-200 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            {project.mode}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-zinc-500">
                          배경 {project.counts?.backgrounds ?? 0} · 소품{" "}
                          {project.counts?.backgroundElements ?? 0} · 인물{" "}
                          {project.counts?.characters ?? 0} · 삽화{" "}
                          {project.counts?.illustrations ?? 0} · 페이지{" "}
                          {project.counts?.mangaPages ?? 0}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <Link
                          href={`/projects/${project.id}`}
                          className="rounded px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                        >
                          열기
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDelete(project.id)}
                          className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          삭제
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="lg:col-span-7">
        <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          {selectedProject ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                      {selectedProject.title}
                    </h2>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-mono text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {selectedProject.mode === "manga" ? "만화 모드" : "일러스트 모드"}
                    </span>
                  </div>
                  {selectedProject.synopsis ? (
                    <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                      {selectedProject.synopsis}
                    </p>
                  ) : null}
                  {selectedProject.styleNotes ? (
                    <p className="mt-1 text-xs text-zinc-500">
                      화풍 메모: {selectedProject.styleNotes}
                    </p>
                  ) : null}
                </div>

                <Link
                  href={`/projects/${selectedProject.id}`}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
                >
                  에셋 워크스페이스 열기 →
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">배경 마스터</div>
                  <div className="mt-1 text-lg font-semibold">
                    {selectedProject.counts?.backgrounds ?? 0}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">벽지 · 소품 레퍼런스</div>
                  <div className="mt-1 text-lg font-semibold">
                    {selectedProject.counts?.backgroundElements ?? 0}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">등장인물 / 시트</div>
                  <div className="mt-1 text-lg font-semibold">
                    {selectedProject.counts?.characters ?? 0}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                  제작 파이프라인 준비 상태
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                  <li>✓ Phase 1: 로컬 SQLite DB · 영구 미디어 저장소 · Gemini 다중 LLM 연동 완료</li>
                  <li>✓ Phase 2: 배경 마스터 서술 + 벽지/소품 레퍼런스 추출 + 캐릭터 시트 생성 완료</li>
                  <li>✓ Phase 3: 배치·조명 기반 초상세 일러스트 삽화 생성기 완료</li>
                  <li>✓ Phase 4: 만화 컷씬 구조화 · 인페인트 편집 · 말풍선/대사 조판 및 PNG 내보내기 완료</li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-zinc-500">
              왼쪽에서 프로젝트를 선택하거나 새 프로젝트를 만들어 시작하세요.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
