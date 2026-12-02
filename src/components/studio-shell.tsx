"use client";

import { useState } from "react";

import { LlmSettingsPanel } from "./llm-settings-panel";
import { PixaiTester } from "./pixai-tester";
import { ProjectsPanel } from "./projects-panel";

type StudioTab = "projects" | "llm" | "pixai";

const TABS: Array<{ id: StudioTab; label: string }> = [
  { id: "projects", label: "프로젝트" },
  { id: "llm", label: "LLM & API 설정" },
  { id: "pixai", label: "PixAI 빠른 테스트" },
];

export function StudioShell() {
  const [activeTab, setActiveTab] = useState<StudioTab>("projects");

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-8 font-sans text-zinc-900 dark:bg-black dark:text-zinc-100">
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Manga Pixi Studio
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              AI 만화 · 일러스트 제작 스튜디오
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              배경·소품·등장인물 에셋을 구축하고 LLM + PixAI v2로 삽화와 만화를 생성합니다.
            </p>
          </div>

          <nav className="flex flex-wrap gap-2" aria-label="Studio sections">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                    active
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </header>

        {activeTab === "projects" ? <ProjectsPanel /> : null}
        {activeTab === "llm" ? <LlmSettingsPanel /> : null}
        {activeTab === "pixai" ? <PixaiTester /> : null}
      </div>
    </div>
  );
}
