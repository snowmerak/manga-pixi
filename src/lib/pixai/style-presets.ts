import {
  PIXAI_STYLE_PRESET_KEYS,
  type PixaiStyle,
  type PixaiStylePresetKey,
} from "./types";

export interface PixaiStylePresetMeta {
  key: PixaiStylePresetKey;
  officialName: string;
  koreanLabel: string;
  description: string;
}

export const PIXAI_STYLE_PRESETS: readonly PixaiStylePresetMeta[] = [
  {
    key: "moe-pastel",
    officialName: "Moe Pastel",
    koreanLabel: "모에 파스텔",
    description: "둥근 눈매와 부드러운 파스텔 톤의 밝은 일상·미소녀 애니 화풍",
  },
  {
    key: "korean-style",
    officialName: "Polished Manhwa",
    koreanLabel: "세련된 웹툰·만화",
    description: "또렷한 선화와 입체적인 셀 셰이딩이 조화된 웹툰/일러스트 스타일",
  },
  {
    key: "clean-flat-illustration",
    officialName: "Clean Flat-Illustration",
    koreanLabel: "깔끔한 플랫 일러스트",
    description: "정돈된 선과 과하지 않은 단색 명암 중심의 모던 일러스트",
  },
  {
    key: "lineart-watercolor-airy",
    officialName: "Luminous Wash",
    koreanLabel: "가벼운 수채 선화",
    description: "가는 펜선과 공기감 있는 투명 수채 번짐을 살린 화풍",
  },
  {
    key: "paper-watercolor",
    officialName: "Soft Aqueous",
    koreanLabel: "종이 수채화",
    description: "종이 질감 위에 스며드는 듯한 부드러운 수채화 채색",
  },
  {
    key: "anime-watercolor-impasto",
    officialName: "Watercolor Glow",
    koreanLabel: "수채 글로우",
    description: "빛 번짐이 풍부한 수채·임파스토 혼합 애니 화풍",
  },
  {
    key: "bold-line-soft-color",
    officialName: "Glint & Gloom",
    koreanLabel: "굵은 선 + 소프트 컬러",
    description: "존재감 있는 외곽선과 차분하고 부드러운 색채 대비",
  },
  {
    key: "flat-anime-pastel",
    officialName: "Pastel Flat",
    koreanLabel: "파스텔 플랫 애니",
    description: "옅고 균일한 파스텔 톤의 미니멀 애니메 스타일",
  },
  {
    key: "glossy-glass-anime",
    officialName: "Glassy Anime",
    koreanLabel: "유리광택 애니",
    description: "반짝이는 하이라이트와 투명한 질감이 강조된 화사한 화풍",
  },
  {
    key: "classic-japanese",
    officialName: "Classic Anime",
    koreanLabel: "클래식 일본 애니",
    description: "전통적인 일본 애니메이션 감성의 균형 잡힌 인체와 색감",
  },
  {
    key: "retro-tv-anime",
    officialName: "90s Retro-Cell",
    koreanLabel: "90년대 셀 애니메이션",
    description: "레트로 TV 애니메이션 셀화 특유의 색감과 선 맛",
  },
  {
    key: "low-saturation-expressive-eyes",
    officialName: "Muted & Transparent",
    koreanLabel: "저채도·투명한 눈빛",
    description: "전체 채도를 낮추고 눈동자 표현에 시선을 집중시키는 감성 화풍",
  },
  {
    key: "cool-warm-oil-contrast",
    officialName: "Seasonal Glow",
    koreanLabel: "온·냉색 유화 대비",
    description: "따뜻한 빛과 차가운 그림자의 대비가 뚜렷한 페인터리 스타일",
  },
  {
    key: "desaturated-cool",
    officialName: "Cool Softlight",
    koreanLabel: "차가운 소프트라이트",
    description: "차분한 쿨톤 위주의 몽환적이고 서늘한 분위기",
  },
  {
    key: "hard-line-monochrome-accent",
    officialName: "Sharp Ink",
    koreanLabel: "날카로운 잉크·모노크롬",
    description: "강렬한 흑백 잉크 대비에 포인트 컬러를 얹은 만화적 화풍",
  },
  {
    key: "tinted-sketch",
    officialName: "Tinted Sketch",
    koreanLabel: "틴티드 스케치",
    description: "연필/펜 러프 스케치 위에 은은한 단색 틴트를 얹은 느낌",
  },
  {
    key: "pencil-sketch",
    officialName: "Pencil Sketch",
    koreanLabel: "연필 스케치",
    description: "연필 해칭과 손그림 질감이 살아있는 스케치 스타일",
  },
  {
    key: "colored-pencil-grain",
    officialName: "Chromatic Pencil",
    koreanLabel: "색연필 질감",
    description: "종이 결이 느껴지는 따뜻한 색연필 드로잉 화풍",
  },
  {
    key: "art-crayon",
    officialName: "Art Crayon",
    koreanLabel: "아트 크레용",
    description: "질감이 풍부한 크레용·오일파스텔 터치의 회화적 화풍",
  },
  {
    key: "oil-watercolor-blend",
    officialName: "Water-Infused Oil",
    koreanLabel: "유화·수채 블렌드",
    description: "유화의 깊이감과 수채의 투명함을 섞은 일러스트 스타일",
  },
  {
    key: "painterly-doodle",
    officialName: "Tender Brushstroke",
    koreanLabel: "부드러운 붓터치",
    description: "자유로운 붓 자국이 남는 따뜻하고 감성적인 손그림 느낌",
  },
  {
    key: "minimal-flat-color",
    officialName: "Minimal Flat",
    koreanLabel: "미니멀 플랫",
    description: "명암을 최소화하고 면 분할과 색 배합에 집중한 스타일",
  },
  {
    key: "grey-blocks-lineless",
    officialName: "Grey Wash",
    koreanLabel: "무외곽선 그레이 워시",
    description: "선화 없이 명도 덩어리로 형태를 잡는 차분한 회색조 워시",
  },
  {
    key: "chibi",
    officialName: "Chibi",
    koreanLabel: "SD·치비",
    description: "2~3등신 귀여운 데포르메 비율의 미니 캐릭터 스타일",
  },
  {
    key: "lucid-dreamy",
    officialName: "Lucid Dreamy",
    koreanLabel: "루시드 드리미",
    description: "몽환적인 빛 입자와 부드러운 글로우가 감도는 판타지 화풍",
  },
  {
    key: "luminous-retro-impasto",
    officialName: "Luminous Impasto",
    koreanLabel: "발광 레트로 두터운 붓질",
    description: "두터운 물감 질감과 강한 역광 하이라이트가 어우러진 스타일",
  },
  {
    key: "modern-oil-glamour",
    officialName: "Modern Glam Anime",
    koreanLabel: "모던 글램 애니",
    description: "화려하고 매끈한 유화풍 명암이 들어간 세련된 인물화",
  },
  {
    key: "retro-oil-glamour",
    officialName: "Retro Glam Anime",
    koreanLabel: "레트로 글램 애니",
    description: "고전 일러스트·회화 감성의 우아한 유화풍 애니 화풍",
  },
  {
    key: "semi-realistic",
    officialName: "Semi-Real",
    koreanLabel: "반실사",
    description: "실사 인체 비례와 애니메 표현을 결합한 세미리얼 스타일",
  },
  {
    key: "high-contrast-retro-vivid",
    officialName: "Neon Vivid",
    koreanLabel: "네온 비비드",
    description: "강한 명암 대비와 선명한 원색을 쓰는 팝 레트로 화풍",
  },
  {
    key: "holographic",
    officialName: "Hyper Pop",
    koreanLabel: "하이퍼 팝·홀로그램",
    description: "무지갯빛 홀로그램 광택과 강렬한 팝 컬러감",
  },
  {
    key: "poster-graffiti",
    officialName: "Neon Poster",
    koreanLabel: "네온 포스터·그래피티",
    description: "그래픽 포스터 및 스트릿 그래피티 감각의 대담한 스타일",
  },
  {
    key: "retro-comic-fusion",
    officialName: "Retro Fusion",
    koreanLabel: "레트로 코믹 퓨전",
    description: "아메리칸/레트로 만화 톤과 하프톤 질감이 섞인 화풍",
  },
  {
    key: "stable-vaporwave",
    officialName: "Neon Vaporwave",
    koreanLabel: "네온 베이퍼웨이브",
    description: "보라·시안 네온과 80~90년대 신스웨이브 미학",
  },
  {
    key: "vintage-collage",
    officialName: "Vintage Collage",
    koreanLabel: "빈티지 콜라주",
    description: "바랜 종이와 인쇄물 질감의 고전 아날로그 콜라주 감성",
  },
];

export const PIXAI_STYLE_PRESET_MAP: Record<
  PixaiStylePresetKey,
  PixaiStylePresetMeta
> = Object.fromEntries(
  PIXAI_STYLE_PRESETS.map((preset) => [preset.key, preset]),
) as Record<PixaiStylePresetKey, PixaiStylePresetMeta>;

export interface ProjectPixaiLora {
  /** PixAI LoRA version ID passed to `CreateImageRequest.loras[].modelId`. */
  modelId: string;
  parentModelId?: string;
  title: string;
  versionName?: string;
  weight: number;
  triggerWords?: string;
  thumbnailUrl?: string | null;
}

export const MAX_PROJECT_LORAS = 15;
export const MAX_CUSTOM_STYLE_CHARS = 500;

export function isPixaiStylePresetKey(
  value: unknown,
): value is PixaiStylePresetKey {
  return (
    typeof value === "string" &&
    (PIXAI_STYLE_PRESET_KEYS as readonly string[]).includes(value)
  );
}

/**
 * Permissively parses persisted `pixaiStyle` JSON; returns `null` if empty or invalid.
 */
export function parsePixaiStyle(raw: unknown): PixaiStyle | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type === "preset" && isPixaiStylePresetKey(obj.key)) {
    return { type: "preset", key: obj.key };
  }
  if (obj.type === "custom" && typeof obj.custom === "string") {
    const trimmed = obj.custom.trim();
    if (trimmed) {
      return {
        type: "custom",
        custom: trimmed.slice(0, MAX_CUSTOM_STYLE_CHARS),
      };
    }
  }
  return null;
}

/**
 * Strictly validates API `pixaiStyle` payloads, returning `null` to clear or throwing an Error on bad shape.
 */
export function validatePixaiStyleInput(raw: unknown): PixaiStyle | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw !== "object") {
    throw new Error("`pixaiStyle` must be an object or null.");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type === "preset") {
    if (!isPixaiStylePresetKey(obj.key)) {
      throw new Error(
        `\`pixaiStyle.key\` must be a valid PixAI style preset key.`,
      );
    }
    return { type: "preset", key: obj.key };
  }
  if (obj.type === "custom") {
    const custom = typeof obj.custom === "string" ? obj.custom.trim() : "";
    if (!custom) {
      throw new Error("`pixaiStyle.custom` cannot be empty.");
    }
    if (custom.length > MAX_CUSTOM_STYLE_CHARS) {
      throw new Error(
        `\`pixaiStyle.custom\` must be ${MAX_CUSTOM_STYLE_CHARS} characters or fewer.`,
      );
    }
    return { type: "custom", custom };
  }
  throw new Error('`pixaiStyle.type` must be "preset" or "custom".');
}

function clampLoraWeight(rawWeight: unknown): number {
  const num =
    typeof rawWeight === "number" && Number.isFinite(rawWeight)
      ? rawWeight
      : 0.8;
  const clamped = Math.max(0.05, Math.min(2.0, num));
  return Math.round(clamped * 100) / 100;
}

/**
 * Permissively parses persisted `pixaiLoras` JSON arrays.
 */
export function parseProjectPixaiLoras(raw: unknown): ProjectPixaiLora[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const out: ProjectPixaiLora[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const modelId = typeof obj.modelId === "string" ? obj.modelId.trim() : "";
    if (!modelId || seen.has(modelId)) continue;
    seen.add(modelId);
    const title =
      typeof obj.title === "string" && obj.title.trim()
        ? obj.title.trim()
        : `LoRA ${modelId}`;
    const item: ProjectPixaiLora = {
      modelId,
      title,
      weight: clampLoraWeight(obj.weight),
    };
    if (typeof obj.parentModelId === "string" && obj.parentModelId.trim()) {
      item.parentModelId = obj.parentModelId.trim();
    }
    if (typeof obj.versionName === "string" && obj.versionName.trim()) {
      item.versionName = obj.versionName.trim();
    }
    if (typeof obj.triggerWords === "string" && obj.triggerWords.trim()) {
      item.triggerWords = obj.triggerWords.trim();
    }
    if (typeof obj.thumbnailUrl === "string" && obj.thumbnailUrl.trim()) {
      item.thumbnailUrl = obj.thumbnailUrl.trim();
    } else if (obj.thumbnailUrl === null) {
      item.thumbnailUrl = null;
    }
    out.push(item);
    if (out.length >= MAX_PROJECT_LORAS) break;
  }
  return out;
}

/**
 * Strictly validates API `pixaiLoras` payloads.
 */
export function validateProjectPixaiLorasInput(
  raw: unknown,
): ProjectPixaiLora[] {
  if (!Array.isArray(raw)) {
    throw new Error("`pixaiLoras` must be an array.");
  }
  if (raw.length > MAX_PROJECT_LORAS) {
    throw new Error(`At most ${MAX_PROJECT_LORAS} LoRAs can be attached.`);
  }
  const seen = new Set<string>();
  const out: ProjectPixaiLora[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") {
      throw new Error("Each item in `pixaiLoras` must be an object.");
    }
    const obj = entry as Record<string, unknown>;
    const modelId = typeof obj.modelId === "string" ? obj.modelId.trim() : "";
    if (!modelId) {
      throw new Error("Each LoRA item requires a non-empty `modelId` (version ID).");
    }
    if (seen.has(modelId)) {
      continue;
    }
    seen.add(modelId);
    const title =
      typeof obj.title === "string" && obj.title.trim()
        ? obj.title.trim()
        : `LoRA ${modelId}`;
    const item: ProjectPixaiLora = {
      modelId,
      title,
      weight: clampLoraWeight(obj.weight),
    };
    if (typeof obj.parentModelId === "string" && obj.parentModelId.trim()) {
      item.parentModelId = obj.parentModelId.trim();
    }
    if (typeof obj.versionName === "string" && obj.versionName.trim()) {
      item.versionName = obj.versionName.trim();
    }
    if (typeof obj.triggerWords === "string" && obj.triggerWords.trim()) {
      item.triggerWords = obj.triggerWords.trim();
    }
    if (typeof obj.thumbnailUrl === "string" && obj.thumbnailUrl.trim()) {
      item.thumbnailUrl = obj.thumbnailUrl.trim();
    } else if (obj.thumbnailUrl === null) {
      item.thumbnailUrl = null;
    }
    out.push(item);
  }
  return out;
}

/**
 * Extracts a PixAI LoRA version ID from either a raw ID or a `https://pixai.art/model/<modelId>/<versionId>` URL.
 */
export function extractPixaiLoraIdFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^\d+$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const segments = url.pathname.split("/").filter(Boolean);
    const last = segments.at(-1) ?? "";
    return /^\d+$/.test(last) ? last : "";
  } catch {
    return "";
  }
}

export function formatPixaiStyleLabel(style: PixaiStyle | null | undefined): string {
  if (!style) return "미지정";
  if (style.type === "custom") {
    return `커스텀: ${style.custom}`;
  }
  const meta = PIXAI_STYLE_PRESET_MAP[style.key];
  return meta ? `${meta.officialName} (${meta.koreanLabel})` : style.key;
}
