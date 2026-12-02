"use client";

import Image from "next/image";
import { useState } from "react";

import { uploadLocalMediaFile } from "@/components/assets/pixai-job-runner";
import { useJobs } from "@/components/jobs/jobs-provider";
import type { SpeechBubble } from "@/lib/db/manga-layouts";
import type { MangaPageRecord } from "@/lib/db/repositories/manga";

interface MangaPageComposerProps {
  projectId: string;
  page: MangaPageRecord;
  onRefresh: () => Promise<void>;
}

const PAGE_WIDTH = 1200;
const PAGE_HEIGHT = 1700;

function wrapKoreanLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split("\n")) {
    let current = "";
    for (const ch of rawLine) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch;
      } else {
        current = next;
      }
    }
    if (current) {
      lines.push(current);
    }
  }
  return lines.length > 0 ? lines : [""];
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function drawBubbleOnCanvas(
  ctx: CanvasRenderingContext2D,
  bubble: SpeechBubble,
  px: number,
  py: number,
  pw: number,
  ph: number,
) {
  const cx = px + bubble.x * pw;
  const cy = py + bubble.y * ph;
  const maxTextWidth = Math.max(120, Math.min(260, pw * 0.45));
  ctx.font = "600 22px sans-serif";

  const displayText = bubble.speaker
    ? `${bubble.speaker}: ${bubble.text}`
    : bubble.text;
  const lines = wrapKoreanLines(ctx, displayText, maxTextWidth);
  const lineHeight = 28;
  const padX = 20;
  const padY = 14;
  const textWidth = Math.max(
    ...lines.map((line) => ctx.measureText(line).width),
    60,
  );
  const boxW = textWidth + padX * 2;
  const boxH = lines.length * lineHeight + padY * 2;

  const left = Math.max(px + 8, Math.min(px + pw - boxW - 8, cx - boxW / 2));
  const top = Math.max(py + 8, Math.min(py + ph - boxH - 8, cy - boxH / 2));

  ctx.save();
  if (bubble.style === "narration") {
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = 3;
    ctx.fillRect(left, top, boxW, boxH);
    ctx.strokeRect(left, top, boxW, boxH);
  } else {
    const radius = bubble.style === "shout" ? 12 : 24;
    ctx.beginPath();
    ctx.roundRect(left, top, boxW, boxH, radius);
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.fill();
    ctx.lineWidth = bubble.style === "shout" ? 4.5 : 3;
    ctx.strokeStyle = "#18181b";
    if (bubble.style === "thought") {
      ctx.setLineDash([6, 4]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = "#111827";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, idx) => {
    const ly = top + padY + lineHeight * (idx + 0.5);
    ctx.fillText(line, left + boxW / 2, ly);
  });
  ctx.restore();
}

export function MangaPageComposer({
  projectId,
  page,
  onRefresh,
}: MangaPageComposerProps) {
  const { pushToast } = useJobs();
  const [exporting, setExporting] = useState(false);

  async function handleExportPng() {
    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = PAGE_WIDTH;
      canvas.height = PAGE_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas 2D context unavailable.");
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);

      for (let i = 0; i < page.panels.length; i += 1) {
        const panel = page.panels[i];
        const slot = page.layout.slots[i] ?? {
          x: 0.05,
          y: 0.05,
          w: 0.9,
          h: 0.25,
        };
        const px = Math.round(slot.x * PAGE_WIDTH);
        const py = Math.round(slot.y * PAGE_HEIGHT);
        const pw = Math.round(slot.w * PAGE_WIDTH);
        const ph = Math.round(slot.h * PAGE_HEIGHT);

        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py, pw, ph);
        ctx.clip();

        ctx.fillStyle = "#f4f4f5";
        ctx.fillRect(px, py, pw, ph);

        const mediaId = panel.editedMediaId ?? panel.resultMediaId;
        if (mediaId) {
          const img = await loadHtmlImage(`/api/media/${mediaId}`);
          const scale = Math.max(pw / img.width, ph / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          const dx = px + (pw - dw) / 2;
          const dy = py + (ph - dh) / 2;
          ctx.drawImage(img, dx, dy, dw, dh);
        }

        for (const bubble of panel.dialogue) {
          drawBubbleOnCanvas(ctx, bubble, px, py, pw, ph);
        }
        ctx.restore();

        ctx.strokeStyle = "#18181b";
        ctx.lineWidth = 6;
        ctx.strokeRect(px, py, pw, ph);
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) {
        throw new Error("페이지 PNG 생성 실패");
      }

      // Download locally
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `${page.title || `page-${page.pageNumber}`}.png`;
      a.click();
      URL.revokeObjectURL(downloadUrl);

      // Persist exported page to server media store
      const file = new File([blob], `page-${page.pageNumber}.png`, {
        type: "image/png",
      });
      const uploaded = await uploadLocalMediaFile(file);
      await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/manga-pages/${encodeURIComponent(page.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ exportedMediaId: uploaded.asset.id }),
        },
      );
      await onRefresh();

      pushToast({
        variant: "success",
        title: "만화 페이지 PNG 내보내기 완료",
        message: "다운로드 및 프로젝트 내보내기 기록에 저장했습니다.",
        mediaUrl: uploaded.url,
      });
    } catch (err) {
      pushToast({
        variant: "error",
        title: "PNG 내보내기 실패",
        message: err instanceof Error ? err.message : "내보내기 오류",
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
        <div>
          <h3 className="text-sm font-semibold">
            페이지 조판 미리보기 ({page.title})
          </h3>
          <p className="text-xs text-zinc-500">
            1200×1700 고해상도 PNG로 내보내고 말풍선을 포함한 완성본을 저장합니다.
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportPng()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {exporting ? "내보내는 중..." : "고해상도 PNG 내보내기 & 저장"}
        </button>
      </div>

      <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-zinc-300 bg-white p-2 shadow-lg dark:border-zinc-700">
        <div className="relative aspect-[12/17] w-full bg-white">
          {page.panels.map((panel, idx) => {
            const slot = page.layout.slots[idx] ?? {
              x: 0.05,
              y: 0.05 + idx * 0.22,
              w: 0.9,
              h: 0.2,
            };
            const mediaId = panel.editedMediaId ?? panel.resultMediaId;

            return (
              <div
                key={panel.id}
                style={{
                  left: `${slot.x * 100}%`,
                  top: `${slot.y * 100}%`,
                  width: `${slot.w * 100}%`,
                  height: `${slot.h * 100}%`,
                }}
                className="absolute overflow-hidden border-[3px] border-zinc-900 bg-zinc-100"
              >
                {mediaId ? (
                  <Image
                    src={`/api/media/${mediaId}`}
                    alt={`Panel ${idx + 1}`}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center p-2 text-center text-xs text-zinc-500">
                    컷 #{idx + 1}: {panel.sceneDescription || "미생성"}
                  </div>
                )}

                {panel.dialogue.map((bubble) => {
                  const styleClass =
                    bubble.style === "narration"
                      ? "rounded-none border-2 border-zinc-900 bg-white/95"
                      : bubble.style === "thought"
                        ? "rounded-2xl border-2 border-dashed border-zinc-900 bg-white/95"
                        : bubble.style === "shout"
                          ? "rounded-lg border-[3px] border-zinc-900 bg-white font-bold"
                          : "rounded-2xl border-2 border-zinc-900 bg-white/95";

                  return (
                    <div
                      key={bubble.id}
                      style={{
                        left: `${bubble.x * 100}%`,
                        top: `${bubble.y * 100}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                      className={`absolute max-w-[75%] px-2.5 py-1 text-center text-[11px] leading-snug text-zinc-900 shadow-sm ${styleClass}`}
                    >
                      {bubble.speaker ? (
                        <span className="mr-1 font-semibold text-indigo-700">
                          {bubble.speaker}:
                        </span>
                      ) : null}
                      <span>{bubble.text}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
