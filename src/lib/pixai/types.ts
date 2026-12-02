/**
 * PixAI API v2 types and constants aligned with https://platform.pixai.art/openapi.json
 */

export const PIXAI_DEFAULT_BASE_URL = "https://api.pixai.art/v2";

/** PixAI recommends polling GET /v2/task/{id} no faster than once every 1.5s. */
export const PIXAI_MIN_POLL_INTERVAL_MS = 1500;

export const PIXAI_MODELS = {
  TSUBAKI_3: "2024383379556065549",
  TSUBAKI_2: "1983308862240288769",
} as const;

export const PIXAI_ASPECT_RATIOS = [
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "3:5",
  "5:3",
  "9:16",
  "16:9",
  "1:3",
  "3:1",
] as const;

export type PixaiAspectRatio = (typeof PIXAI_ASPECT_RATIOS)[number];

export type PixaiSizeTier = "1k" | "1.5k";

export const PIXAI_INFERENCE_MODES = [
  "lite",
  "standard",
  "pro",
  "ultra",
] as const;

export type PixaiInferenceMode = (typeof PIXAI_INFERENCE_MODES)[number];

export type PixaiPromptHelper = "enable" | "disable" | "low" | "medium";

export const PIXAI_STYLE_PRESET_KEYS = [
  "anime-watercolor-impasto",
  "art-crayon",
  "bold-line-soft-color",
  "chibi",
  "classic-japanese",
  "clean-flat-illustration",
  "colored-pencil-grain",
  "cool-warm-oil-contrast",
  "desaturated-cool",
  "flat-anime-pastel",
  "glossy-glass-anime",
  "grey-blocks-lineless",
  "hard-line-monochrome-accent",
  "high-contrast-retro-vivid",
  "holographic",
  "korean-style",
  "lineart-watercolor-airy",
  "low-saturation-expressive-eyes",
  "lucid-dreamy",
  "luminous-retro-impasto",
  "minimal-flat-color",
  "modern-oil-glamour",
  "moe-pastel",
  "oil-watercolor-blend",
  "painterly-doodle",
  "paper-watercolor",
  "pencil-sketch",
  "poster-graffiti",
  "retro-comic-fusion",
  "retro-oil-glamour",
  "retro-tv-anime",
  "semi-realistic",
  "stable-vaporwave",
  "tinted-sketch",
  "vintage-collage",
] as const;

export type PixaiStylePresetKey = (typeof PIXAI_STYLE_PRESET_KEYS)[number];

export type PixaiStyle =
  | { type: "preset"; key: PixaiStylePresetKey }
  | { type: "custom"; custom: string };

export interface PixaiLoraItem {
  /** LoRA model version ID (PixAI API v2 uses `modelId` inside `loras[]`). */
  modelId: string;
  weight?: number;
  triggerWords?: string;
}

export interface PixaiSampling {
  method?: string;
  steps?: number;
  cfgScale?: number;
}

export interface PixaiPaletteColor {
  hex: string;
  ratio: number;
}

export interface PixaiPaletteColors {
  colors: PixaiPaletteColor[];
}

export interface PixaiColorPalette {
  id: string;
  name: string;
  palette: {
    overall?: PixaiPaletteColors;
    background?: PixaiPaletteColors;
    character?: PixaiPaletteColors;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PixaiColorPaletteInput extends PixaiColorPalette {
  source: "preset" | "user";
}

export interface PixaiColorPalettePreset extends PixaiColorPalette {
  coverUrl?: string | null;
}

export interface CreateImageRequest {
  modelVersionId: string;
  prompt: string;
  negativePrompt?: string;
  aspectRatio?: PixaiAspectRatio;
  size?: PixaiSizeTier;
  width?: number;
  height?: number;
  /** Only available on Tsubaki.2 and Tsubaki.3 model families. */
  mode?: PixaiInferenceMode;
  /** Only available on Tsubaki.2 and Tsubaki.3 model families. */
  style?: PixaiStyle;
  loras?: PixaiLoraItem[];
  /** Only available on Tsubaki.3 (max 3 media IDs). */
  contextImages?: string[];
  seed?: number;
  batchSize?: 1 | 4;
  /** Only available on SDXL and SD v1 model families. */
  sampling?: PixaiSampling;
  promptHelper?: PixaiPromptHelper;
  callbackUrl?: string;
  /** Only available on Tsubaki.3. */
  colorPalette?: PixaiColorPaletteInput;
}

export interface CreateInpaintRequest {
  modelPreset: string;
  fillType: "inpaint" | "outpaint";
  baseImageMediaId: string;
  maskMediaId?: string;
  maskedImageMediaId?: string;
  prompt?: string;
  strength?: number;
  seed?: number;
  promptHelper?: PixaiPromptHelper;
  sdeditPreset?: string;
  sdedit?: {
    spectralScale?: number;
    hfsBlurSigma?: number;
    hfsEnd?: number;
    colorCorrection?: boolean;
  };
}

export interface InpaintConstraintsResponse {
  modelPreset: string;
  constraints: {
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
    maxPixels: number;
    dimensionStep: number;
  } | null;
  sdeditPresets: Record<string, Record<string, unknown>> | null;
  defaultSdeditPreset: string | null;
}

export type PixaiTaskStatus =
  | "waiting"
  | "running"
  | "completed"
  | "cancelled"
  | "failed";

export interface PixaiTaskOutputs {
  videoMediaId?: string;
  seed?: string;
  mediaIds?: string[];
  mediaUrls?: Array<string | null>;
}

export interface PixaiTask {
  id: string;
  status: PixaiTaskStatus;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  endAt?: string;
  taskKind?: string;
  paidQuota?: number;
  taskStatusMsgI18n?: {
    key?: string;
    defaultMessage?: string;
  };
  outputs?: PixaiTaskOutputs;
  parameters?: Record<string, unknown>;
}

export interface UploadUrlRequest {
  isEphemeral?: boolean;
}

export interface UploadUrlResponse {
  uploadUrl: string;
  externalId: string;
}

export interface RegisterImageRequest {
  externalId: string;
  isEphemeral?: boolean;
}

export interface PixaiMediaVariant {
  variant: "PUBLIC" | "THUMBNAIL" | "STILL_THUMBNAIL";
  url: string;
}

export interface PixaiMedia {
  id: string;
  type: "IMAGE" | "VIDEO" | "AUDIO";
  urls?: PixaiMediaVariant[];
  width?: number | null;
  height?: number | null;
  fileUrl?: string | null;
  hlsUrl?: string | null;
  thumbnailUrl?: string | null;
  duration?: number | null;
}

export interface SearchModelsParams {
  usageType: "ALL" | "MODEL" | "LORA";
  keyword?: string;
  loraBaseModelTypes?: string;
  baseModelIds?: string;
  source?: "ANY" | "PIXAI" | "EXTERNAL";
  baseModelType?: string;
  permittedUse?: "COMMERCIAL" | "PERSONAL";
  postedWithin?: "today" | "this-week" | "this-month";
  authorId?: string;
  size?: number;
  offset?: number;
}

export interface ModelCoverMedia {
  width?: number | null;
  height?: number | null;
  thumbnailUrl?: string | null;
  publicUrl?: string | null;
}

export interface ModelVersion {
  id: string;
  modelId: string;
  modelTitle?: string;
  name?: string;
  modelType?: string | null;
  loraBaseModelType?: string | null;
  loraBaseModelId?: string | null;
  status?: string | null;
  extra?: {
    triggerWords?: string;
    [key: string]: unknown;
  };
  mediaId?: string | null;
  media?: ModelCoverMedia | null;
}

export interface ModelListItem {
  id: string;
  title: string;
  type: string;
  category?: string | null;
  loraBaseModelTypes?: string[];
  permittedUse?: "PERSONAL" | "COMMERCIAL";
  mediaId?: string | null;
  media?: ModelCoverMedia | null;
  latestAvailableVersionId?: string | null;
  latestAvailableVersion?: {
    id?: string;
    name?: string;
    modelType?: string | null;
    loraBaseModelType?: string | null;
    extra?: {
      triggerWords?: string;
      [key: string]: unknown;
    };
  } | null;
}

export interface SearchModelsResponse {
  data: ModelListItem[];
  hasMore: boolean;
}

export interface ModelDetail extends ModelListItem {
  triggerWords?: string | null;
}

export interface ModelSizePreset {
  id: string;
  width: number;
  height: number;
  ratioLabel: string;
  accessStatus: "available" | "membership_required";
  requiredMembershipTier?: number;
  displayMode?: string;
  sortOrder?: number;
}

export interface ModelSizeRange {
  name: string;
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
  step: number;
  accessStatus: "available" | "membership_required";
  requiredMembershipTier?: number;
  displayMode?: string;
  sortOrder?: number;
  defaultPresetId?: string;
  presets: ModelSizePreset[];
}

export interface ModelSizeConfig {
  ranges: ModelSizeRange[];
}

export interface PixaiErrorPayload {
  code: string | number;
  status?: number;
  message: string;
  data?: Record<string, unknown>;
  defined?: boolean;
}

export interface PixaiClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  defaultTimeoutMs?: number;
}

export interface WaitForTaskOptions {
  /** Poll interval in ms. Clamped to at least PIXAI_MIN_POLL_INTERVAL_MS (1500ms). */
  intervalMs?: number;
  timeoutMs?: number;
  onUpdate?: (task: PixaiTask) => void;
  signal?: AbortSignal;
}
