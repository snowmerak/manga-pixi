export const CHARACTER_VARIATION_CATEGORIES = [
  "outfit",
  "hairstyle",
  "accessory",
  "mood",
  "other",
] as const;

export type CharacterVariationCategory =
  (typeof CHARACTER_VARIATION_CATEGORIES)[number];

export const CHARACTER_VARIATION_CATEGORY_LABELS: Record<
  CharacterVariationCategory,
  string
> = {
  outfit: "의상",
  hairstyle: "헤어스타일",
  accessory: "소품·악세서리",
  mood: "분위기·표정",
  other: "기타",
};

export interface CharacterVariationRecord {
  id: string;
  projectId: string;
  characterId: string;
  name: string;
  category: CharacterVariationCategory;
  brief: string;
  detailedDescription: string;
  promptFragments: string;
  sheetMediaId: string | null;
  createdAt: string;
  updatedAt: string;
}

export function isCharacterVariationCategory(
  value: unknown,
): value is CharacterVariationCategory {
  return (
    typeof value === "string" &&
    (CHARACTER_VARIATION_CATEGORIES as readonly string[]).includes(value)
  );
}

/**
 * Parses a JSON-encoded string->string lookup map safely, keeping only non-empty values.
 */
export function parseStringRecord(raw: string): Record<string, string> {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === "string" && k.trim() && typeof v === "string" && v.trim()) {
        out[k.trim()] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function normalizeStringRecord(
  input: Record<string, string> | undefined,
): Record<string, string> {
  if (!input || typeof input !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (typeof k === "string" && k.trim() && typeof v === "string" && v.trim()) {
      out[k.trim()] = v.trim();
    }
  }
  return out;
}
