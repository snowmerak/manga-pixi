"use client";

import { useEffect, useRef, useState } from "react";

import { uploadLocalMediaFile } from "@/components/assets/pixai-job-runner";
import { useJobs } from "@/components/jobs/jobs-provider";

interface PanelInpaintModalProps {
  projectId: string;
  pageId: string;
  panelId: string;
  panelIndex: number;
  baseMediaId: string;
  onClose: () => void;
}

export function PanelInpaintModal({
  projectId,
  pageId,
  panelId,
  panelIndex,
  baseMediaId,
  onClose,
}: PanelInpaintModalProps) {
  const { enqueueJob, pushToast } = useJobs();

  const [mode, setMode] = useState<"masked" | "redraw">("masked");
  const [prompt, setPrompt] = useState("");
  const [strength, setStrength] = useState(0.65);
  const [brushSize, setBrushSize] = useState(28);
  const [submitting, setSubmitting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return;

    function syncSize() {
      if (!img || !canvas) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
      }
    }

    if (img.complete) {
      syncSize();
    } else {
      img.addEventListener("load", syncSize, { once: true });
      return () => img.removeEventListener("load", syncSize);
    }
  }, [baseMediaId, mode]);

  function getCanvasCoords(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function paintAt(x: number, y: number) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scale = rect.width > 0 ? canvas.width / rect.width : 1;

    ctx.fillStyle = "rgba(239, 68, 68, 0.72)";
    ctx.beginPath();
    ctx.arc(x, y, (brushSize / 2) * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  function clearMask() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  async function canvasToFile(
    canvas: HTMLCanvasElement,
    filename: string,
  ): Promise<File> {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) {
      throw new Error("PNG 마스크 생성 실패");
    }
    return new File([blob], filename, { type: "image/png" });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);

    try {
      let maskMediaId: string | undefined;
      let maskedImageMediaId: string | undefined;

      if (mode === "masked") {
        const img = imgRef.current;
        const overlay = canvasRef.current;
        if (!img || !overlay || overlay.width === 0 || overlay.height === 0) {
          throw new Error("이미지를 아직 불러오지 못했습니다.");
        }

        const w = overlay.width;
        const h = overlay.height;
        const overlayCtx = overlay.getContext("2d")!;
        const overlayPixels = overlayCtx.getImageData(0, 0, w, h).data;

        let paintedCount = 0;
        const maskCanvas = document.createElement("canvas");
        maskCanvas.width = w;
        maskCanvas.height = h;
        const maskCtx = maskCanvas.getContext("2d")!;
        const maskImgData = maskCtx.createImageData(w, h);

        const maskedCanvas = document.createElement("canvas");
        maskedCanvas.width = w;
        maskedCanvas.height = h;
        const maskedCtx = maskedCanvas.getContext("2d")!;
        maskedCtx.drawImage(img, 0, 0, w, h);
        const maskedImgData = maskedCtx.getImageData(0, 0, w, h);

        for (let i = 0; i < overlayPixels.length; i += 4) {
          const isPainted = overlayPixels[i + 3] > 20;
          if (isPainted) {
            paintedCount += 1;
            // Pure white in mask, #808080 in maskedImage
            maskImgData.data[i] = 255;
            maskImgData.data[i + 1] = 255;
            maskImgData.data[i + 2] = 255;
            maskImgData.data[i + 3] = 255;

            maskedImgData.data[i] = 128;
            maskedImgData.data[i + 1] = 128;
            maskedImgData.data[i + 2] = 128;
            maskedImgData.data[i + 3] = 255;
          } else {
            maskImgData.data[i] = 0;
            maskImgData.data[i + 1] = 0;
            maskImgData.data[i + 2] = 0;
            maskImgData.data[i + 3] = 255;
          }
        }

        if (paintedCount === 0) {
          pushToast({
            variant: "error",
            title: "영역 지정 필요",
            message: "수정할 영역을 브러시로 칠하거나 [전체 리드로우] 모드를 선택하세요.",
          });
          setSubmitting(false);
          return;
        }

        maskCtx.putImageData(maskImgData, 0, 0);
        maskedCtx.putImageData(maskedImgData, 0, 0);

        const [maskFile, maskedFile] = await Promise.all([
          canvasToFile(maskCanvas, "mask.png"),
          canvasToFile(maskedCanvas, "masked.png"),
        ]);

        const [upMask, upMasked] = await Promise.all([
          uploadLocalMediaFile(maskFile),
          uploadLocalMediaFile(maskedFile),
        ]);
        maskMediaId = upMask.asset.id;
        maskedImageMediaId = upMasked.asset.id;
      }

      await enqueueJob({
        kind: "pixai-inpaint-panel",
        projectId,
        pageId,
        panelId,
        baseMediaId,
        fillType: "inpaint",
        prompt: prompt.trim(),
        strength,
        maskMediaId,
        maskedImageMediaId,
      });

      onClose();
    } catch (err) {
      pushToast({
        variant: "error",
        title: "AI 편집 요청 실패",
        message: err instanceof Error ? err.message : "편집 요청 오류",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center justify-between gap-4 border-b border-zinc-200 pb-3 dark:border-zinc-800">
          <h3 className="text-base font-bold">
            컷 #{panelIndex + 1} AI 이미지 편집 (PixAI Inpaint / Redraw)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            닫기 ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setMode("masked")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                mode === "masked"
                  ? "bg-indigo-600 text-white"
                  : "border border-zinc-300 dark:border-zinc-700"
              }`}
            >
              브러시 부분 수정 (Inpaint)
            </button>
            <button
              type="button"
              onClick={() => setMode("redraw")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                mode === "redraw"
                  ? "bg-indigo-600 text-white"
                  : "border border-zinc-300 dark:border-zinc-700"
              }`}
            >
              전체 리드로우 (Redraw)
            </button>

            {mode === "masked" ? (
              <div className="ml-auto flex items-center gap-3 text-xs">
                <label className="flex items-center gap-2">
                  <span>브러시 크기 ({brushSize}px)</span>
                  <input
                    type="range"
                    min={8}
                    max={80}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                  />
                </label>
                <button
                  type="button"
                  onClick={clearMask}
                  className="rounded border border-zinc-300 px-2.5 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                >
                  마스크 지우기
                </button>
              </div>
            ) : null}
          </div>

          <div className="relative mx-auto w-fit overflow-hidden rounded-lg border border-zinc-300 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={`/api/media/${baseMediaId}`}
              alt={`Panel ${panelIndex + 1}`}
              className="block max-h-[48vh] w-auto select-none"
            />
            {mode === "masked" ? (
              <canvas
                ref={canvasRef}
                onPointerDown={(e) => {
                  drawingRef.current = true;
                  const pt = getCanvasCoords(e);
                  paintAt(pt.x, pt.y);
                }}
                onPointerMove={(e) => {
                  if (!drawingRef.current) return;
                  const pt = getCanvasCoords(e);
                  paintAt(pt.x, pt.y);
                }}
                onPointerUp={() => {
                  drawingRef.current = false;
                }}
                onPointerLeave={() => {
                  drawingRef.current = false;
                }}
                className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
              />
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                수정 내용 프롬프트 (영문 권장)
              </label>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="예: surprised expression, blushing, or red scarf"
                required
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                변화 강도 (Strength: {strength.toFixed(2)})
              </label>
              <input
                type="range"
                min={0.1}
                max={0.95}
                step={0.05}
                value={strength}
                onChange={(e) => setStrength(Number(e.target.value))}
                className="mt-3 w-full"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium dark:border-zinc-700"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting || !prompt.trim()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? "업로드 및 요청 중..." : "비동기 AI 편집 실행"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
