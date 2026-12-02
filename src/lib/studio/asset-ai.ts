import {
  BACKGROUND_ELEMENT_CATEGORIES,
  type BackgroundElementCategory,
  type BackgroundElementRecord,
  type BackgroundRecord,
  type CharacterRecord,
  type CharacterVariationCategory,
  type CharacterVariationRecord,
  type ProjectRecord,
} from "@/lib/db";
import type { LlmImagePart, LlmService } from "@/lib/llm";

const DEFAULT_LLM_MAX_TOKENS = 8192;

export interface SuggestedBackgroundElement {
  category: BackgroundElementCategory;
  name: string;
  detailedDescription: string;
  promptFragments: string;
}

export interface ExpandedBackgroundResult {
  detailedDescription: string;
  promptFragments: string;
  lightingMood: string;
  suggestedElements: SuggestedBackgroundElement[];
}

export interface ExtractedElementsResult {
  elements: SuggestedBackgroundElement[];
}

export interface ExpandedCharacterResult {
  detailedDescription: string;
  promptFragments: string;
  sheetPrompt: string;
}

export function parseJsonFromLlmText<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const candidates: string[] = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // Try next candidate
    }
  }

  throw new Error(
    `Failed to parse structured JSON from LLM response: ${trimmed.slice(0, 180)}`,
  );
}

function normalizeElementCategory(raw: unknown): BackgroundElementCategory {
  if (
    typeof raw === "string" &&
    (BACKGROUND_ELEMENT_CATEGORIES as readonly string[]).includes(raw)
  ) {
    return raw as BackgroundElementCategory;
  }
  return "other";
}

function sanitizeSuggestedElements(raw: unknown): SuggestedBackgroundElement[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      category: normalizeElementCategory(item.category),
      name: typeof item.name === "string" ? item.name.trim() : "",
      detailedDescription:
        typeof item.detailedDescription === "string"
          ? item.detailedDescription.trim()
          : "",
      promptFragments:
        typeof item.promptFragments === "string" ? item.promptFragments.trim() : "",
    }))
    .filter((item) => item.name.length > 0 && item.promptFragments.length > 0);
}

function joinPromptParts(parts: Array<string | null | undefined>, maxLength = 9500): string {
  const text = parts
    .map((part) => part?.trim() ?? "")
    .filter((part) => part.length > 0)
    .join(", ");
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

/**
 * Builds a clean empty-environment concept art prompt for PixAI image generation.
 */
export function buildBackgroundReferencePrompt(params: {
  project: Pick<ProjectRecord, "styleNotes" | "mode">;
  background: Pick<
    BackgroundRecord,
    "name" | "brief" | "detailedDescription" | "promptFragments" | "lightingMood"
  >;
}): string {
  const { project, background } = params;
  const core =
    background.promptFragments.trim() ||
    background.brief.trim() ||
    background.detailedDescription.trim() ||
    background.name.trim();

  return joinPromptParts([
    "no humans, empty environment, architectural background concept art",
    core,
    background.lightingMood,
    project.styleNotes,
    "high detail, clean composition, consistent perspective",
  ]);
}

/**
 * Builds a category-specific reference sheet prompt for a wallpaper, prop, furniture, or texture asset.
 */
export function buildElementReferencePrompt(params: {
  project: Pick<ProjectRecord, "styleNotes">;
  element: Pick<
    BackgroundElementRecord,
    "category" | "name" | "detailedDescription" | "promptFragments"
  >;
  background?: Pick<BackgroundRecord, "name" | "lightingMood"> | null;
}): string {
  const { project, element, background } = params;
  const core =
    element.promptFragments.trim() ||
    element.detailedDescription.trim() ||
    element.name.trim();

  let framingDirective: string;
  switch (element.category) {
    case "wallpaper":
    case "texture":
      framingDirective =
        "no humans, orthographic front-facing flat seamless pattern and material swatch reference, even studio lighting, clear surface texture";
      break;
    case "prop":
    case "furniture":
      framingDirective =
        "no humans, isolated object design reference sheet on clean neutral light background, clear silhouette, multiple detail angles, crisp materials";
      break;
    case "architecture":
      framingDirective =
        "no humans, architectural detail study, clean perspective, clear structural materials";
      break;
    default:
      framingDirective =
        "no humans, environmental detail reference study on clean neutral background";
      break;
  }

  return joinPromptParts([
    framingDirective,
    core,
    background?.lightingMood,
    project.styleNotes,
    "high detail",
  ]);
}

/**
 * Builds a multi-view character sheet prompt for PixAI image generation.
 */
export function buildCharacterSheetPrompt(params: {
  project: Pick<ProjectRecord, "styleNotes">;
  character: Pick<
    CharacterRecord,
    "name" | "role" | "brief" | "detailedDescription" | "promptFragments"
  >;
}): string {
  const { project, character } = params;
  const core =
    character.promptFragments.trim() ||
    character.brief.trim() ||
    character.detailedDescription.trim() ||
    character.name.trim();

  return joinPromptParts([
    "character design reference sheet, turnaround sheet, front view, three-quarter view, back view, facial expression close-ups, clean white background, consistent outfit and proportions, flat even lighting",
    core,
    project.styleNotes,
    "sharp lineart, anime illustration",
  ]);
}

/**
 * Builds a multi-view turnaround sheet prompt for an outfit/style variation of an existing character.
 */
export function buildCharacterVariationSheetPrompt(params: {
  project: Pick<ProjectRecord, "styleNotes">;
  character: Pick<
    CharacterRecord,
    "name" | "role" | "brief" | "detailedDescription" | "promptFragments"
  >;
  variation: Pick<
    CharacterVariationRecord,
    "name" | "category" | "brief" | "detailedDescription" | "promptFragments"
  >;
  hasBaseSheetReference?: boolean;
}): string {
  const { project, character, variation, hasBaseSheetReference } = params;
  const variationCore =
    variation.promptFragments.trim() ||
    joinPromptParts([
      character.promptFragments.trim(),
      variation.brief.trim() || variation.detailedDescription.trim() || variation.name.trim(),
    ]);

  const baseSheetPrefix = hasBaseSheetReference
    ? "Keep the exact same character identity, face, eyes, hair identity (unless explicitly altered below), art style, lineart weight, and head-to-body proportions from Image 1, changing ONLY the outfit and styling as specified below."
    : undefined;

  return joinPromptParts([
    baseSheetPrefix,
    "character design reference sheet, turnaround sheet, front view, three-quarter view, back view, facial expression close-ups, clean white background, consistent proportions, flat even lighting",
    variationCore,
    project.styleNotes,
    "sharp lineart, anime illustration",
  ]);
}

export async function expandBackgroundDescription(
  llmService: LlmService,
  params: {
    project: ProjectRecord;
    name: string;
    brief: string;
    existingDescription?: string;
    referenceImage?: LlmImagePart;
    providerId?: string;
    model?: string;
  },
  signal?: AbortSignal,
): Promise<ExpandedBackgroundResult> {
  const systemInstruction = [
    "You are an expert anime/manga background art director and PixAI prompt engineer.",
    "Expand the user's background idea into a rich, concrete spatial description and detailed English image-generation prompt fragments.",
    "Also suggest 3 to 6 reusable sub-elements (wallpapers, wall textures, floor materials, signature furniture, or props) that belong to this space.",
    "Return strictly valid JSON with keys:",
    '- "detailedDescription": rich Korean description covering spatial layout, architecture, materials, wallpaper/floor, key props, lighting, and atmosphere.',
    '- "promptFragments": detailed comma-separated English visual tags/phrases suitable for PixAI Tsubaki.3 (no humans, concrete architectural/material/lighting details).',
    '- "lightingMood": concise English lighting & color mood phrase.',
    '- "suggestedElements": array of { "category": "wallpaper"|"prop"|"furniture"|"texture"|"architecture"|"other", "name": string (Korean), "detailedDescription": string (Korean), "promptFragments": string (English tags) }.',
  ].join("\n");

  const userLines = [
    `Project Title: ${params.project.title}`,
    `Project Mode: ${params.project.mode}`,
    params.project.synopsis ? `Synopsis: ${params.project.synopsis}` : null,
    params.project.styleNotes ? `Style Notes: ${params.project.styleNotes}` : null,
    `Background Name: ${params.name}`,
    `User Brief: ${params.brief || params.name}`,
    params.existingDescription
      ? `Existing Description to Refine: ${params.existingDescription}`
      : null,
    params.referenceImage
      ? "Analyze the attached reference image as well and preserve its visual details."
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const response = await llmService.generate({
    providerId: params.providerId,
    model: params.model,
    signal,
    request: {
      systemInstruction,
      responseFormat: "json",
      temperature: 0.6,
      maxOutputTokens: DEFAULT_LLM_MAX_TOKENS,
      messages: [
        {
          role: "user",
          text: userLines,
          ...(params.referenceImage ? { images: [params.referenceImage] } : {}),
        },
      ],
    },
  });

  const parsed = parseJsonFromLlmText<Record<string, unknown>>(response.text);
  return {
    detailedDescription:
      typeof parsed.detailedDescription === "string"
        ? parsed.detailedDescription.trim()
        : "",
    promptFragments:
      typeof parsed.promptFragments === "string"
        ? parsed.promptFragments.trim()
        : "",
    lightingMood:
      typeof parsed.lightingMood === "string" ? parsed.lightingMood.trim() : "",
    suggestedElements: sanitizeSuggestedElements(parsed.suggestedElements),
  };
}

export async function extractBackgroundElements(
  llmService: LlmService,
  params: {
    project: ProjectRecord;
    background: BackgroundRecord;
    referenceImage?: LlmImagePart;
    focusHint?: string;
    providerId?: string;
    model?: string;
  },
  signal?: AbortSignal,
): Promise<ExtractedElementsResult> {
  const systemInstruction = [
    "You are an expert manga environment prop & surface designer.",
    "From the given background description (and optional reference image), extract 3 to 6 distinct reusable visual sub-assets such as wallpapers, floor/wall textures, architectural fixtures, furniture pieces, and signature props.",
    "Each element must be self-contained so a dedicated PixAI reference image can be generated for it independently.",
    "Return strictly valid JSON with key:",
    '- "elements": array of { "category": "wallpaper"|"prop"|"furniture"|"texture"|"architecture"|"other", "name": string (Korean), "detailedDescription": string (Korean), "promptFragments": string (English visual prompt tags) }.',
  ].join("\n");

  const userLines = [
    `Project Style Notes: ${params.project.styleNotes || "anime / manga style"}`,
    `Background Name: ${params.background.name}`,
    `Background Brief: ${params.background.brief}`,
    `Background Detailed Description: ${params.background.detailedDescription}`,
    `Background Prompt Fragments: ${params.background.promptFragments}`,
    params.focusHint ? `Specific Focus Requested: ${params.focusHint}` : null,
    params.referenceImage
      ? "Inspect the attached background image carefully and extract visible wallpapers, textures, furniture, and props accurately."
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const response = await llmService.generate({
    providerId: params.providerId,
    model: params.model,
    signal,
    request: {
      systemInstruction,
      responseFormat: "json",
      temperature: 0.5,
      maxOutputTokens: DEFAULT_LLM_MAX_TOKENS,
      messages: [
        {
          role: "user",
          text: userLines,
          ...(params.referenceImage ? { images: [params.referenceImage] } : {}),
        },
      ],
    },
  });

  const parsed = parseJsonFromLlmText<Record<string, unknown>>(response.text);
  return {
    elements: sanitizeSuggestedElements(parsed.elements),
  };
}

export async function expandCharacterDescription(
  llmService: LlmService,
  params: {
    project: ProjectRecord;
    name: string;
    role?: string;
    brief: string;
    existingDescription?: string;
    referenceImage?: LlmImagePart;
    providerId?: string;
    model?: string;
  },
  signal?: AbortSignal,
): Promise<ExpandedCharacterResult> {
  const systemInstruction = [
    "You are an expert anime/manga character designer and PixAI prompt engineer.",
    "Create a thorough, consistent character visual specification so the character looks identical across panels and illustrations.",
    "Cover face, eyes, hair color/style, body build/height impression, signature outfit (layers, colors, materials, accessories, footwear), and recurring expression/posture traits.",
    "Return strictly valid JSON with keys:",
    '- "detailedDescription": rich Korean character design sheet specification.',
    '- "promptFragments": concise, reusable comma-separated English visual tags describing this character alone (hair, eyes, face, outfit, accessories — NO scene/background tags).',
    '- "sheetPrompt": ready-to-use English prompt for generating a multi-view character turnaround reference sheet on a clean white background.',
  ].join("\n");

  const userLines = [
    `Project Title: ${params.project.title}`,
    params.project.synopsis ? `Synopsis: ${params.project.synopsis}` : null,
    params.project.styleNotes ? `Style Notes: ${params.project.styleNotes}` : null,
    `Character Name: ${params.name}`,
    params.role ? `Role: ${params.role}` : null,
    `User Brief: ${params.brief || params.name}`,
    params.existingDescription
      ? `Existing Description to Refine: ${params.existingDescription}`
      : null,
    params.referenceImage
      ? "Analyze the attached character image/sheet closely and extract exact hair, eye, outfit, and accessory details for reuse."
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const response = await llmService.generate({
    providerId: params.providerId,
    model: params.model,
    signal,
    request: {
      systemInstruction,
      responseFormat: "json",
      temperature: 0.6,
      maxOutputTokens: DEFAULT_LLM_MAX_TOKENS,
      messages: [
        {
          role: "user",
          text: userLines,
          ...(params.referenceImage ? { images: [params.referenceImage] } : {}),
        },
      ],
    },
  });

  const parsed = parseJsonFromLlmText<Record<string, unknown>>(response.text);
  const promptFragments =
    typeof parsed.promptFragments === "string" ? parsed.promptFragments.trim() : "";

  return {
    detailedDescription:
      typeof parsed.detailedDescription === "string"
        ? parsed.detailedDescription.trim()
        : "",
    promptFragments,
    sheetPrompt:
      typeof parsed.sheetPrompt === "string" && parsed.sheetPrompt.trim()
        ? parsed.sheetPrompt.trim()
        : buildCharacterSheetPrompt({
            project: params.project,
            character: {
              name: params.name,
              role: params.role ?? "",
              brief: params.brief,
              detailedDescription: "",
              promptFragments,
            },
          }),
  };
}

/**
 * Expands an outfit/hairstyle/accessory/mood variation for an existing character while preserving identity.
 */
export async function expandCharacterVariation(
  llmService: LlmService,
  params: {
    project: ProjectRecord;
    character: CharacterRecord;
    name: string;
    category: CharacterVariationCategory;
    brief: string;
    existingDescription?: string;
    baseSheetImage?: LlmImagePart;
    variationImage?: LlmImagePart;
    providerId?: string;
    model?: string;
  },
  signal?: AbortSignal,
): Promise<ExpandedCharacterResult> {
  const systemInstruction = [
    "You are an expert anime/manga character costume & style designer and PixAI prompt engineer.",
    "Given an established base character design, create a coherent variation (outfit, hairstyle, accessory, or mood) while strictly preserving the character's core facial features, eyes, body proportions, and identity.",
    "Return strictly valid JSON with keys:",
    '- "detailedDescription": rich Korean specification describing how the base character looks in this variation (focusing on the changed outfit/hairstyle/styling details while keeping identity).',
    '- "promptFragments": complete, standalone comma-separated English visual tags describing THIS character in THIS variation (include unchanging hair/eye/face identity traits PLUS the new outfit/hairstyle/accessory tags; NO background tags).',
    '- "sheetPrompt": ready-to-use English prompt for generating a turnaround character sheet of this variation on a clean white background.',
  ].join("\n");

  const userLines = [
    `Project Title: ${params.project.title}`,
    params.project.styleNotes ? `Style Notes: ${params.project.styleNotes}` : null,
    `Base Character Name: ${params.character.name}${params.character.role ? ` (${params.character.role})` : ""}`,
    params.character.detailedDescription
      ? `Base Character Description: ${params.character.detailedDescription}`
      : null,
    params.character.promptFragments
      ? `Base Character Visual Tags: ${params.character.promptFragments}`
      : null,
    `Variation Name: ${params.name}`,
    `Variation Category: ${params.category}`,
    `Variation Brief: ${params.brief || params.name}`,
    params.existingDescription
      ? `Existing Variation Description to Refine: ${params.existingDescription}`
      : null,
    params.baseSheetImage
      ? "Image 1 (or attached base character sheet) shows the base character's canonical appearance and art style; preserve their face, eyes, build, and identity."
      : null,
    params.variationImage
      ? "An existing variation reference image is also attached for visual inspection."
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const images: LlmImagePart[] = [];
  if (params.baseSheetImage) images.push(params.baseSheetImage);
  if (params.variationImage) images.push(params.variationImage);

  const response = await llmService.generate({
    providerId: params.providerId,
    model: params.model,
    signal,
    request: {
      systemInstruction,
      responseFormat: "json",
      temperature: 0.6,
      maxOutputTokens: DEFAULT_LLM_MAX_TOKENS,
      messages: [
        {
          role: "user",
          text: userLines,
          ...(images.length > 0 ? { images } : {}),
        },
      ],
    },
  });

  const parsed = parseJsonFromLlmText<Record<string, unknown>>(response.text);
  const promptFragments =
    typeof parsed.promptFragments === "string" ? parsed.promptFragments.trim() : "";

  return {
    detailedDescription:
      typeof parsed.detailedDescription === "string"
        ? parsed.detailedDescription.trim()
        : "",
    promptFragments,
    sheetPrompt:
      typeof parsed.sheetPrompt === "string" && parsed.sheetPrompt.trim()
        ? parsed.sheetPrompt.trim()
        : buildCharacterVariationSheetPrompt({
            project: params.project,
            character: params.character,
            variation: {
              name: params.name,
              category: params.category,
              brief: params.brief,
              detailedDescription: "",
              promptFragments,
            },
            hasBaseSheetReference: Boolean(params.character.sheetMediaId),
          }),
  };
}
