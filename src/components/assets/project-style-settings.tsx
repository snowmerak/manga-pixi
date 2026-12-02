"use client";

import Image from "next/image";
import { useState } from "react";

import { useJobs } from "@/components/jobs/jobs-provider";
import type { BackgroundRecord } from "@/lib/db/repositories/backgrounds";
import type { CharacterRecord } from "@/lib/db/repositories/characters";
import type { IllustrationRecord } from "@/lib/db/repositories/illustrations";
import type { ProjectRecord } from "@/lib/db/repositories/projects";
import {
  extractPixaiLoraIdFromInput,
  formatPixaiStyleLabel,
  MAX_PROJECT_LORAS,
  PIXAI_STYLE_PRESETS,
  type ProjectPixaiLora,
} from "@/lib/pixai/style-presets";
import type {
  ModelListItem,
  ModelVersion,
  PixaiStyle,
  PixaiStylePresetKey,
} from "@/lib/pixai/types";
import { uploadLocalMediaFile } from "./pixai-job-runner";

interface ProjectStyleSettingsProps {
  project: ProjectRecord;
  characters: CharacterRecord[];
  backgrounds: BackgroundRecord[];
  illustrations: IllustrationRecord[];
  onRefresh: () => Promise<void>;
}

const LORA_QUICK_KEYWORDS = [
  "anime",
  "manga",
  "watercolor",
  "sketch",
  "lighting",
  "pastel",
] as const;

type StyleMode = "none" | "preset" | "custom";

export function ProjectStyleSettings(props: ProjectStyleSettingsProps) {
  return (
    <ProjectStyleSettingsForm
      key={`${props.project.id}:${props.project.updatedAt}`}
      {...props}
    />
  );
}

function ProjectStyleSettingsForm({
  project,
  characters,
  backgrounds,
  illustrations,
  onRefresh,
}: ProjectStyleSettingsProps) {
  const { pushToast } = useJobs();

  const [styleNotes, setStyleNotes] = useState(project.styleNotes);
  const [styleMode, setStyleMode] = useState<StyleMode>(
    project.pixaiStyle?.type === "preset"
      ? "preset"
      : project.pixaiStyle?.type === "custom"
        ? "custom"
        : "none",
  );
  const [presetKey, setPresetKey] = useState<PixaiStylePresetKey>(
    project.pixaiStyle?.type === "preset"
      ? project.pixaiStyle.key
      : "moe-pastel",
  );
  const [customStyle, setCustomStyle] = useState(
    project.pixaiStyle?.type === "custom" ? project.pixaiStyle.custom : "",
  );
  const [presetSearch, setPresetSearch] = useState("");

  const [loras, setLoras] = useState<ProjectPixaiLora[]>(project.pixaiLoras);
  const [styleReferenceMediaId, setStyleReferenceMediaId] = useState<
    string | null
  >(project.styleReferenceMediaId);

  // LoRA browser state
  const [loraKeyword, setLoraKeyword] = useState("");
  const [loraItems, setLoraItems] = useState<ModelListItem[]>([]);
  const [loraBaseType, setLoraBaseType] = useState("MMDIT26B_MODEL");
  const [loraHasMore, setLoraHasMore] = useState(false);
  const [loraOffset, setLoraOffset] = useState(0);
  const [loraSearching, setLoraSearching] = useState(false);
  const [loraSearchedOnce, setLoraSearchedOnce] = useState(false);
  const [addingLoraId, setAddingLoraId] = useState<string | null>(null);

  // Manual LoRA input
  const [manualLoraInput, setManualLoraInput] = useState("");
  const [manualLoraTitle, setManualLoraTitle] = useState("");
  const [manualLoraWeight, setManualLoraWeight] = useState(0.8);

  const [uploadingAnchor, setUploadingAnchor] = useState(false);
  const [saving, setSaving] = useState(false);

  const currentPixaiStyle: PixaiStyle | null =
    styleMode === "preset"
      ? { type: "preset", key: presetKey }
      : styleMode === "custom" && customStyle.trim()
        ? { type: "custom", custom: customStyle.trim() }
        : null;

  const filteredPresets = PIXAI_STYLE_PRESETS.filter((preset) => {
    const q = presetSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      preset.officialName.toLowerCase().includes(q) ||
      preset.key.toLowerCase().includes(q) ||
      preset.koreanLabel.toLowerCase().includes(q) ||
      preset.description.toLowerCase().includes(q)
    );
  });

  // Collect candidate images already inside the project for 1-click style anchor selection
  const quickPickAssets: Array<{
    mediaId: string;
    label: string;
    category: string;
  }> = [];
  const seenQuickIds = new Set<string>();
  for (const ch of characters) {
    if (ch.sheetMediaId && !seenQuickIds.has(ch.sheetMediaId)) {
      seenQuickIds.add(ch.sheetMediaId);
      quickPickAssets.push({
        mediaId: ch.sheetMediaId,
        label: ch.name,
        category: "캐릭터시트",
      });
    }
    for (const v of ch.variations ?? []) {
      if (v.sheetMediaId && !seenQuickIds.has(v.sheetMediaId)) {
        seenQuickIds.add(v.sheetMediaId);
        quickPickAssets.push({
          mediaId: v.sheetMediaId,
          label: `${ch.name} (${v.name})`,
          category: "변주 시트",
        });
      }
    }
  }
  for (const bg of backgrounds) {
    if (bg.referenceMediaId && !seenQuickIds.has(bg.referenceMediaId)) {
      seenQuickIds.add(bg.referenceMediaId);
      quickPickAssets.push({
        mediaId: bg.referenceMediaId,
        label: bg.name,
        category: "배경",
      });
    }
  }
  for (const ill of illustrations) {
    if (ill.resultMediaId && !seenQuickIds.has(ill.resultMediaId)) {
      seenQuickIds.add(ill.resultMediaId);
      quickPickAssets.push({
        mediaId: ill.resultMediaId,
        label: ill.title,
        category: "일러스트",
      });
    }
  }

  async function searchLoras(keywordOverride?: string, nextOffset = 0) {
    const kw = (keywordOverride ?? loraKeyword).trim();
    if (keywordOverride !== undefined) {
      setLoraKeyword(keywordOverride);
    }
    setLoraSearching(true);
    try {
      const qs = new URLSearchParams({
        size: "18",
        offset: String(nextOffset),
        modelVersionId: project.pixaiModelVersionId,
      });
      if (kw) {
        qs.set("keyword", kw);
      }
      const res = await fetch(`/api/pixai/loras?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        ok: boolean;
        baseModelType?: string;
        items?: ModelListItem[];
        hasMore?: boolean;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        pushToast({
          variant: "error",
          title: "PixAI LoRA 검색 실패",
          message: data.message,
        });
        return;
      }
      if (data.baseModelType) {
        setLoraBaseType(data.baseModelType);
      }
      const incoming = data.items ?? [];
      setLoraItems((prev) =>
        nextOffset === 0 ? incoming : [...prev, ...incoming],
      );
      setLoraOffset(nextOffset);
      setLoraHasMore(Boolean(data.hasMore));
      setLoraSearchedOnce(true);
    } finally {
      setLoraSearching(false);
    }
  }

  async function handleAddSearchedLora(item: ModelListItem) {
    if (loras.length >= MAX_PROJECT_LORAS) {
      pushToast({
        variant: "error",
        title: `LoRA는 최대 ${MAX_PROJECT_LORAS}개까지 추가할 수 있습니다`,
      });
      return;
    }

    setAddingLoraId(item.id);
    try {
      let versionId = item.latestAvailableVersionId?.trim() || "";
      let versionName = item.latestAvailableVersion?.name || "";
      let triggerWords =
        item.latestAvailableVersion?.extra?.triggerWords?.trim() || "";

      // Resolve exact version matching the project's baseModelType (e.g. MMDIT26B_MODEL for Tsubaki.3)
      try {
        const verRes = await fetch(
          `/api/pixai/loras/${encodeURIComponent(item.id)}/versions?baseModelType=${encodeURIComponent(loraBaseType)}`,
          { cache: "no-store" },
        );
        const verData = (await verRes.json()) as {
          ok: boolean;
          versions?: ModelVersion[];
        };
        if (verRes.ok && verData.ok && verData.versions?.length) {
          const picked =
            verData.versions.find(
              (v) => v.loraBaseModelType === loraBaseType,
            ) ?? verData.versions[0];
          if (picked?.id) {
            versionId = picked.id;
            versionName = picked.name || versionName;
            triggerWords =
              picked.extra?.triggerWords?.trim() || triggerWords;
          }
        }
      } catch {
        // Fall back to latestAvailableVersionId from search response
      }

      if (!versionId) {
        pushToast({
          variant: "error",
          title: "LoRA 버전 ID를 찾을 수 없습니다",
          message: item.title,
        });
        return;
      }

      if (loras.some((existing) => existing.modelId === versionId)) {
        pushToast({
          variant: "info",
          title: "이미 추가된 LoRA입니다",
          message: item.title,
        });
        return;
      }

      setLoras((prev) => [
        ...prev,
        {
          modelId: versionId,
          parentModelId: item.id,
          title: item.title,
          ...(versionName ? { versionName } : {}),
          weight: 0.75,
          ...(triggerWords ? { triggerWords } : {}),
          thumbnailUrl:
            item.media?.thumbnailUrl ?? item.media?.publicUrl ?? null,
        },
      ]);
      pushToast({
        variant: "success",
        title: "LoRA 목록에 추가됨",
        message: `${item.title} (저장 버튼을 눌러 확정하세요)`,
      });
    } finally {
      setAddingLoraId(null);
    }
  }

  function handleAddManualLora() {
    const versionId = extractPixaiLoraIdFromInput(manualLoraInput);
    if (!versionId) {
      pushToast({
        variant: "error",
        title: "올바른 PixAI LoRA 버전 ID 또는 URL을 입력하세요",
      });
      return;
    }
    if (loras.length >= MAX_PROJECT_LORAS) {
      pushToast({
        variant: "error",
        title: `LoRA는 최대 ${MAX_PROJECT_LORAS}개까지 추가할 수 있습니다`,
      });
      return;
    }
    if (loras.some((existing) => existing.modelId === versionId)) {
      pushToast({
        variant: "info",
        title: "이미 목록에 있는 LoRA 버전 ID입니다",
      });
      return;
    }

    setLoras((prev) => [
      ...prev,
      {
        modelId: versionId,
        title: manualLoraTitle.trim() || `Custom LoRA (${versionId})`,
        weight: Math.round(manualLoraWeight * 100) / 100,
      },
    ]);
    setManualLoraInput("");
    setManualLoraTitle("");
  }

  async function handleUploadStyleAnchor(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadingAnchor(true);
    try {
      const { asset } = await uploadLocalMediaFile(file);
      setStyleReferenceMediaId(asset.id);
      pushToast({
        variant: "success",
        title: "화풍 참고 이미지 업로드됨",
        message: "저장 버튼을 누르면 프로젝트에 반영됩니다.",
      });
    } catch (err) {
      pushToast({
        variant: "error",
        title: "이미지 업로드 실패",
        message: err instanceof Error ? err.message : "업로드 오류",
      });
    } finally {
      setUploadingAnchor(false);
    }
  }

  async function handleSaveProjectStyle() {
    if (styleMode === "custom" && !customStyle.trim()) {
      pushToast({
        variant: "error",
        title: "커스텀 스타일 문구를 입력하거나 미사용으로 전환하세요",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            styleNotes,
            pixaiStyle: currentPixaiStyle,
            pixaiLoras: loras,
            styleReferenceMediaId,
          }),
        },
      );
      const data = (await res.json()) as { ok: boolean; message?: string };
      if (!res.ok || !data.ok) {
        pushToast({
          variant: "error",
          title: "프로젝트 화풍 설정 저장 실패",
          message: data.message,
        });
        return;
      }
      await onRefresh();
      pushToast({
        variant: "success",
        title: "프로젝트 화풍 · LoRA 설정 저장됨",
        message: `${formatPixaiStyleLabel(currentPixaiStyle)} · LoRA ${loras.length}개`,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Save Bar & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <div>
          <h2 className="text-base font-semibold">
            프로젝트 공통 화풍 · PixAI 스타일 · LoRA · 참고 이미지
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            여기서 지정한 PixAI 스타일 프리셋과 LoRA는 이 프로젝트의 배경, 벽지·소품,
            캐릭터 시트, 일러스트, 만화 컷 생성 요청 전체에 자동 적용됩니다.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveProjectStyle()}
          className="rounded-lg bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {saving ? "저장 중..." : "프로젝트 화풍 설정 저장"}
        </button>
      </div>

      {/* 1. Style Notes */}
      <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <h3 className="text-sm font-semibold">1. 화풍 메모 (LLM 프롬프트 공통 지시)</h3>
        <textarea
          rows={2}
          placeholder="예: clean anime lineart, soft cel shading, 5.5-6 head proportions, warm pastel palette"
          value={styleNotes}
          onChange={(e) => setStyleNotes(e.target.value)}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      </section>

      {/* 2. PixAI Style Preset / Custom */}
      <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">
              2. PixAI 공식 스타일 프리셋 (Tsubaki.2 / Tsubaki.3)
            </h3>
            <p className="text-xs text-zinc-500">
              현재 선택: <span className="font-medium text-indigo-600 dark:text-indigo-400">{formatPixaiStyleLabel(currentPixaiStyle)}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                ["none", "미사용"],
                ["preset", "공식 프리셋 (35종)"],
                ["custom", "커스텀 스타일"],
              ] as const
            ).map(([modeVal, label]) => (
              <button
                key={modeVal}
                type="button"
                onClick={() => setStyleMode(modeVal)}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  styleMode === modeVal
                    ? "bg-indigo-600 text-white"
                    : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {styleMode === "preset" ? (
          <div className="space-y-3">
            <input
              type="text"
              placeholder="프리셋 필터 (예: moe, watercolor, manhwa, 수채, 파스텔...)"
              value={presetSearch}
              onChange={(e) => setPresetSearch(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
            <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {filteredPresets.map((preset) => {
                const selected = presetKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => setPresetKey(preset.key)}
                    className={`rounded-lg border p-3 text-left transition ${
                      selected
                        ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500 dark:bg-indigo-950/40"
                        : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        {preset.officialName}
                      </span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {preset.koreanLabel}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-zinc-500">
                      {preset.description}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-zinc-400">
                      {preset.key}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {styleMode === "custom" ? (
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              커스텀 PixAI 스타일 문자열 (`style.custom` — 프롬프트 앞쪽에 스타일 지정으로 주입됨)
            </label>
            <input
              type="text"
              placeholder="예: soft moe anime cel shading, warm pastel daylight, round expressive eyes"
              value={customStyle}
              onChange={(e) => setCustomStyle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
        ) : null}
      </section>

      {/* 3. PixAI LoRA Browser & Active List */}
      <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              3. PixAI LoRA 어댑터 ({loras.length} / {MAX_PROJECT_LORAS})
            </h3>
            <p className="text-xs text-zinc-500">
              현재 프로젝트 베이스 모델({loraBaseType})과 호환되는 LoRA를 검색하고 썸네일을 보며 추가할 수 있습니다.
            </p>
          </div>
          {loras.length > 3 ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              참고: PixAI 무료 플랜은 LoRA 최대 3개, 멤버십은 최대 15개까지 동시 적용됩니다.
            </span>
          ) : null}
        </div>

        {/* Active LoRAs */}
        {loras.length > 0 ? (
          <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/20">
            <h4 className="text-xs font-semibold text-indigo-800 dark:text-indigo-200">
              적용 중인 LoRA
            </h4>
            <div className="space-y-2">
              {loras.map((lora, idx) => (
                <div
                  key={lora.modelId}
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 bg-white p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                >
                  {lora.thumbnailUrl ? (
                    <Image
                      src={lora.thumbnailUrl}
                      alt={lora.title}
                      width={48}
                      height={48}
                      unoptimized
                      className="h-12 w-12 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-zinc-100 text-[10px] text-zinc-400 dark:bg-zinc-900">
                      LoRA
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{lora.title}</span>
                      {lora.versionName ? (
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] dark:bg-zinc-800">
                          {lora.versionName}
                        </span>
                      ) : null}
                      <span className="font-mono text-[10px] text-zinc-400">
                        v:{lora.modelId}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-[11px]">
                        <span>강도 {lora.weight.toFixed(2)}</span>
                        <input
                          type="range"
                          min={0.05}
                          max={1.5}
                          step={0.05}
                          value={lora.weight}
                          onChange={(e) => {
                            const nextWeight = Number(e.target.value);
                            setLoras((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, weight: nextWeight }
                                  : item,
                              ),
                            );
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="트리거 워드 (선택)"
                        value={lora.triggerWords ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLoras((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, triggerWords: val } : item,
                            ),
                          );
                        }}
                        className="min-w-48 flex-1 rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLoras((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded border border-rose-200 px-2.5 py-1 text-[11px] text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                  >
                    제거
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-400">
            아직 적용된 LoRA가 없습니다. 아래에서 검색하거나 버전 ID로 직접 추가하세요.
          </p>
        )}

        {/* LoRA Search Bar */}
        <div className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="LoRA 키워드 검색 (예: anime, watercolor, sketch, eyes...)"
              value={loraKeyword}
              onChange={(e) => setLoraKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void searchLoras(undefined, 0);
                }
              }}
              className="min-w-52 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="button"
              disabled={loraSearching}
              onClick={() => void searchLoras(undefined, 0)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {loraSearching ? "검색 중..." : "PixAI LoRA 검색"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-zinc-500">빠른 검색:</span>
            {LORA_QUICK_KEYWORDS.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => void searchLoras(kw, 0)}
                className="rounded-full border border-zinc-300 px-2.5 py-0.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              >
                {kw}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void searchLoras("", 0)}
              className="rounded-full border border-zinc-300 px-2.5 py-0.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              인기/전체
            </button>
          </div>

          {/* Search results */}
          {loraSearchedOnce && loraItems.length === 0 && !loraSearching ? (
            <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-xs text-zinc-500 dark:border-zinc-700">
              검색 결과가 없습니다. 다른 키워드로 시도해 보세요.
            </p>
          ) : null}

          {loraItems.length > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {loraItems.map((item) => {
                  const thumb =
                    item.media?.thumbnailUrl ?? item.media?.publicUrl ?? null;
                  const triggers =
                    item.latestAvailableVersion?.extra?.triggerWords ?? "";
                  const alreadyAdded = loras.some(
                    (l) =>
                      l.parentModelId === item.id ||
                      l.modelId === item.latestAvailableVersionId,
                  );
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      <div>
                        {thumb ? (
                          <Image
                            src={thumb}
                            alt={item.title}
                            width={320}
                            height={220}
                            unoptimized
                            className="h-40 w-full bg-zinc-200 object-cover dark:bg-zinc-800"
                          />
                        ) : (
                          <div className="flex h-40 w-full items-center justify-center bg-zinc-200 text-xs text-zinc-400 dark:bg-zinc-800">
                            썸네일 없음
                          </div>
                        )}
                        <div className="space-y-1 p-3">
                          <p className="line-clamp-2 text-xs font-semibold">
                            {item.title}
                          </p>
                          {triggers ? (
                            <p className="line-clamp-2 font-mono text-[10px] text-zinc-500">
                              Triggers: {triggers}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center justify-between border-t border-zinc-200 px-3 py-2 dark:border-zinc-800">
                        <span className="font-mono text-[10px] text-zinc-400">
                          {item.permittedUse ?? "LORA"}
                        </span>
                        <button
                          type="button"
                          disabled={
                            addingLoraId === item.id || alreadyAdded
                          }
                          onClick={() => void handleAddSearchedLora(item)}
                          className="rounded bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                        >
                          {alreadyAdded
                            ? "추가됨"
                            : addingLoraId === item.id
                              ? "버전 조회 중..."
                              : "+ 추가"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {loraHasMore ? (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loraSearching}
                    onClick={() => void searchLoras(undefined, loraOffset + 18)}
                    className="rounded-lg border border-zinc-300 px-4 py-1.5 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  >
                    {loraSearching ? "불러오는 중..." : "검색 결과 더 보기"}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Manual version ID / URL add */}
          <div className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-900">
            <input
              type="text"
              placeholder="직접 추가: PixAI LoRA 버전 ID 또는 https://pixai.art/model/.../... URL"
              value={manualLoraInput}
              onChange={(e) => setManualLoraInput(e.target.value)}
              className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-6 dark:border-zinc-700 dark:bg-zinc-950"
            />
            <input
              type="text"
              placeholder="표시 이름 (선택)"
              value={manualLoraTitle}
              onChange={(e) => setManualLoraTitle(e.target.value)}
              className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3 dark:border-zinc-700 dark:bg-zinc-950"
            />
            <div className="flex items-center gap-2 sm:col-span-3">
              <input
                type="number"
                min={0.05}
                max={2}
                step={0.05}
                value={manualLoraWeight}
                onChange={(e) => setManualLoraWeight(Number(e.target.value))}
                className="w-20 rounded border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
              <button
                type="button"
                onClick={handleAddManualLora}
                className="flex-1 rounded bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
              >
                직접 추가
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Project Style Reference Image */}
      <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">
              4. 화풍 참고 이미지 (선택 — 먼저 만든 캐릭터 시트 등의 그림체만 참조)
            </h3>
            <p className="text-xs text-zinc-500">
              지정해 두면 새 캐릭터 시트·배경·소품 생성 시 `Image 1`로 첨부하고 &ldquo;외형/인물은 복사하지 말고 그림체·선화·등신 비율만 참고&rdquo; 지시를 자동으로 앞에 붙입니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
              {uploadingAnchor ? "업로드 중..." : "새 이미지 업로드"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                disabled={uploadingAnchor}
                onChange={(e) => void handleUploadStyleAnchor(e)}
              />
            </label>
            {styleReferenceMediaId ? (
              <button
                type="button"
                onClick={() => setStyleReferenceMediaId(null)}
                className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
              >
                참고 이미지 해제
              </button>
            ) : null}
          </div>
        </div>

        {styleReferenceMediaId ? (
          <div className="overflow-hidden rounded-lg border border-indigo-300 bg-zinc-100 p-2 dark:border-indigo-800 dark:bg-zinc-900">
            <Image
              src={`/api/media/${styleReferenceMediaId}`}
              alt="Project style reference anchor"
              width={640}
              height={360}
              unoptimized
              className="mx-auto max-h-64 w-auto object-contain"
            />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-400 dark:border-zinc-700">
            화풍 참고 이미지가 설정되지 않았습니다. 아래에서 기존 에셋 중 하나를 고르거나 직접 업로드하세요.
          </p>
        )}

        {quickPickAssets.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              프로젝트 내 기존 이미지에서 원클릭 선택:
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {quickPickAssets.map((asset) => {
                const selected = styleReferenceMediaId === asset.mediaId;
                return (
                  <button
                    key={asset.mediaId}
                    type="button"
                    onClick={() => setStyleReferenceMediaId(asset.mediaId)}
                    className={`overflow-hidden rounded-lg border text-left transition ${
                      selected
                        ? "border-indigo-500 ring-2 ring-indigo-500"
                        : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-800"
                    }`}
                  >
                    <Image
                      src={`/api/media/${asset.mediaId}`}
                      alt={asset.label}
                      width={160}
                      height={100}
                      unoptimized
                      className="h-20 w-full bg-zinc-100 object-cover dark:bg-zinc-900"
                    />
                    <div className="p-1.5">
                      <p className="truncate text-[11px] font-medium">
                        {asset.label}
                      </p>
                      <p className="text-[10px] text-zinc-400">
                        {asset.category}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
