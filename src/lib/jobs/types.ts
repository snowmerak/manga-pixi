import type { PixaiAspectRatio, PixaiInferenceMode } from "@/lib/pixai/types";

export type AssetJobTargetType =
  | "background"
  | "element"
  | "character-sheet"
  | "character-extra";

export type EnqueueJobInput =
  | {
      kind: "llm-expand-background";
      projectId: string;
      backgroundId: string;
      providerId?: string;
      model?: string;
      brief?: string;
      useReferenceImage?: boolean;
      saveSuggestedElements?: boolean;
    }
  | {
      kind: "llm-extract-elements";
      projectId: string;
      backgroundId: string;
      focusHint?: string;
      useReferenceImage?: boolean;
      providerId?: string;
      model?: string;
    }
  | {
      kind: "llm-expand-character";
      projectId: string;
      characterId: string;
      providerId?: string;
      model?: string;
      brief?: string;
      useSheetImage?: boolean;
    }
  | {
      kind: "llm-expand-character-variation";
      projectId: string;
      characterId: string;
      variationId: string;
      brief?: string;
      useBaseSheetImage?: boolean;
      providerId?: string;
      model?: string;
    }
  | {
      kind: "pixai-generate-character-variation";
      projectId: string;
      characterId: string;
      variationId: string;
      promptOverride?: string;
      negativePrompt?: string;
      aspectRatio?: PixaiAspectRatio;
      useBaseSheetReference?: boolean;
      useProjectStyleReference?: boolean;
      mode?: PixaiInferenceMode;
    }
  | {
      kind: "pixai-generate-asset";
      projectId: string;
      targetType: AssetJobTargetType;
      targetId: string;
      promptOverride?: string;
      negativePrompt?: string;
      aspectRatio?: PixaiAspectRatio;
      contextMediaIds?: string[];
      useProjectStyleReference?: boolean;
      mode?: PixaiInferenceMode;
    }
  | {
      kind: "pixai-quick-image";
      prompt: string;
      negativePrompt?: string;
      modelVersionId?: string;
      aspectRatio?: PixaiAspectRatio;
      mode?: PixaiInferenceMode;
    }
  | {
      kind: "llm-compile-illustration";
      projectId: string;
      illustrationId: string;
      providerId?: string;
      model?: string;
    }
  | {
      kind: "pixai-generate-illustration";
      projectId: string;
      illustrationId: string;
      mode?: PixaiInferenceMode;
    }
  | {
      kind: "llm-plan-manga-page";
      projectId: string;
      pageId: string;
      plotBrief: string;
      backgroundId?: string;
      characterIds?: string[];
      characterVariations?: Record<string, string>;
      elementIds?: string[];
      providerId?: string;
      model?: string;
    }
  | {
      kind: "llm-compile-panel";
      projectId: string;
      pageId: string;
      panelId: string;
      providerId?: string;
      model?: string;
    }
  | {
      kind: "pixai-generate-panel";
      projectId: string;
      pageId: string;
      panelId: string;
      mode?: PixaiInferenceMode;
    }
  | {
      kind: "pixai-inpaint-panel";
      projectId: string;
      pageId: string;
      panelId: string;
      baseMediaId: string;
      fillType: "inpaint" | "outpaint";
      prompt: string;
      strength?: number;
      maskMediaId?: string;
      maskedImageMediaId?: string;
    };
