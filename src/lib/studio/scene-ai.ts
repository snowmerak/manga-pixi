import type {
  BackgroundElementRecord,
  BackgroundRecord,
  CharacterRecord,
  MangaPanelRecord,
  ProjectRecord,
  SpeechBubbleStyle,
} from "@/lib/db";
import type { LlmService } from "@/lib/llm";
import { parseJsonFromLlmText } from "./asset-ai";

const DEFAULT_SCENE_MAX_TOKENS = 8192;
const MAX_PIXAI_PROMPT_CHARS = 9500;

export interface ContextSelectionResult {
  mediaIds: string[];
  descriptions: string[];
}

export interface CompiledIllustrationResult {
  compiledPrompt: string;
  negativePrompt: string;
  compositionSummary: string;
}

export interface PlannedDialogueItem {
  speaker: string;
  text: string;
  style: SpeechBubbleStyle;
}

export interface PlannedMangaPanel {
  panelIndex: number;
  sceneDescription: string;
  cameraAngle: string;
  characterIds: string[];
  elementIds: string[];
  dialogue: PlannedDialogueItem[];
  compiledPrompt: string;
  negativePrompt: string;
}

export interface PlannedMangaPageResult {
  panels: PlannedMangaPanel[];
}

export interface CompiledPanelResult {
  compiledPrompt: string;
  negativePrompt: string;
}

function clampPrompt(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.length > MAX_PIXAI_PROMPT_CHARS
    ? trimmed.slice(0, MAX_PIXAI_PROMPT_CHARS)
    : trimmed;
}

/**
 * Resolves selected character outfit/style variations onto character records for scene prompts and reference images.
 */
export function applyCharacterVariations(
  characters: CharacterRecord[],
  variationMap?: Record<string, string>,
): CharacterRecord[] {
  if (!variationMap || Object.keys(variationMap).length === 0) {
    return characters;
  }

  return characters.map((ch) => {
    const varId = variationMap[ch.id]?.trim();
    if (!varId || !ch.variations?.length) {
      return ch;
    }
    const matched = ch.variations.find((v) => v.id === varId);
    if (!matched) {
      return ch;
    }

    const varDetails = matched.detailedDescription.trim() || matched.brief.trim();
    const mergedDescription = [
      ch.detailedDescription.trim() || ch.brief.trim(),
      varDetails
        ? `[Variation: ${matched.name} (${matched.category})] ${varDetails}`
        : `[Variation: ${matched.name} (${matched.category})]`,
    ]
      .filter(Boolean)
      .join("\n");

    const mergedPromptFragments =
      matched.promptFragments.trim() ||
      [ch.promptFragments.trim(), matched.brief.trim()].filter(Boolean).join(", ");

    return {
      ...ch,
      detailedDescription: mergedDescription,
      promptFragments: mergedPromptFragments,
      sheetMediaId: matched.sheetMediaId ?? ch.sheetMediaId,
    };
  });
}

/**
 * Deterministically picks up to 3 local reference media IDs (character sheets first,
 * then background, then props/wallpapers) and labels them for Tsubaki.3 `contextImages`.
 */
export function selectDefaultContextMediaIds(params: {
  characters?: CharacterRecord[];
  background?: BackgroundRecord | null;
  elements?: BackgroundElementRecord[];
  maxCount?: number;
}): ContextSelectionResult {
  const limit = Math.max(1, Math.min(params.maxCount ?? 3, 3));
  const mediaIds: string[] = [];
  const descriptions: string[] = [];
  const seen = new Set<string>();

  const pushIfNew = (mediaId: string | null | undefined, label: string) => {
    if (!mediaId || seen.has(mediaId) || mediaIds.length >= limit) {
      return;
    }
    seen.add(mediaId);
    mediaIds.push(mediaId);
    descriptions.push(`Image ${mediaIds.length}: ${label}`);
  };

  for (const ch of params.characters ?? []) {
    const matchedVar = ch.sheetMediaId
      ? ch.variations?.find((v) => v.sheetMediaId === ch.sheetMediaId)
      : undefined;
    const label = matchedVar
      ? `Character sheet of ${ch.name} (${matchedVar.name})`
      : `Character sheet of ${ch.name}`;
    pushIfNew(ch.sheetMediaId, label);
  }
  if (params.background) {
    pushIfNew(
      params.background.referenceMediaId,
      `Background environment reference of ${params.background.name}`,
    );
  }
  for (const el of params.elements ?? []) {
    pushIfNew(
      el.referenceMediaId,
      `${el.category} reference of ${el.name}`,
    );
  }

  return { mediaIds, descriptions };
}

function formatAssetsContext(params: {
  project: ProjectRecord;
  background?: BackgroundRecord | null;
  characters: CharacterRecord[];
  elements: BackgroundElementRecord[];
  contextDescriptions?: string[];
}): string {
  const sections: string[] = [
    `Project Title: ${params.project.title}`,
    `Project Mode: ${params.project.mode}`,
    params.project.synopsis ? `Synopsis: ${params.project.synopsis}` : "",
    params.project.styleNotes ? `Style Notes: ${params.project.styleNotes}` : "",
  ];

  if (params.background) {
    sections.push(
      [
        `[Background: ${params.background.name} (id=${params.background.id})]`,
        params.background.detailedDescription
          ? `Description: ${params.background.detailedDescription}`
          : "",
        params.background.promptFragments
          ? `Tags: ${params.background.promptFragments}`
          : "",
        params.background.lightingMood
          ? `Lighting/Mood: ${params.background.lightingMood}`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  if (params.elements.length > 0) {
    sections.push(
      "[Wallpapers & Props]\n" +
        params.elements
          .map(
            (el) =>
              `- (${el.id}) [${el.category}] ${el.name}: ${el.detailedDescription || ""} | tags: ${el.promptFragments || ""}`,
          )
          .join("\n"),
    );
  }

  if (params.characters.length > 0) {
    sections.push(
      "[Characters]\n" +
        params.characters
          .map(
            (ch) =>
              `- (${ch.id}) ${ch.name}${ch.role ? ` (${ch.role})` : ""}: ${ch.detailedDescription || ch.brief || ""} | tags: ${ch.promptFragments || ""}`,
          )
          .join("\n"),
    );
  }

  if (params.contextDescriptions?.length) {
    sections.push(
      "[Attached Reference Images (Tsubaki.3 contextImages)]\n" +
        params.contextDescriptions.join("\n"),
    );
  }

  return sections.filter(Boolean).join("\n\n");
}

export async function compileIllustrationPrompt(
  llmService: LlmService,
  params: {
    project: ProjectRecord;
    title: string;
    background?: BackgroundRecord | null;
    characters: CharacterRecord[];
    elements: BackgroundElementRecord[];
    placementNotes: string;
    aspectRatio?: string;
    contextDescriptions?: string[];
    providerId?: string;
    model?: string;
  },
  signal?: AbortSignal,
): Promise<CompiledIllustrationResult> {
  const systemInstruction = [
    "You are a master anime/manga illustrator and PixAI Tsubaki.3 prompt architect.",
    "Synthesize the selected background, architectural/wallpaper/prop details, character designs, and placement/camera notes into an ultra-detailed, cohesive English image-generation prompt (can be richly detailed up to ~4096 tokens, max 9500 characters).",
    "Structure the prompt clearly across:",
    "1. Medium, rendering style, and framing/camera angle",
    "2. Subject(s): exact appearance, hair, eyes, clothing layers, poses, expressions, spatial positions (left/center/right, foreground/midground/background), and interactions",
    "3. Environment: architecture, wallpaper/surface textures, furniture, props, depth layers",
    "4. Lighting, shadows, atmosphere, and color palette",
    "If Reference Images (Image 1..3) are listed, explicitly instruct what character/outfit or background/prop to preserve from Image 1, Image 2, Image 3.",
    "Return strictly valid JSON with keys:",
    '- "compiledPrompt": ultra-detailed English PixAI prompt string (<= 9500 chars).',
    '- "negativePrompt": English negative prompt string.',
    '- "compositionSummary": brief Korean summary of the foreground/midground/background layout.',
  ].join("\n");

  const assetContext = formatAssetsContext({
    project: params.project,
    background: params.background,
    characters: params.characters,
    elements: params.elements,
    contextDescriptions: params.contextDescriptions,
  });

  const userText = [
    `Illustration Title: ${params.title}`,
    params.aspectRatio ? `Aspect Ratio: ${params.aspectRatio}` : null,
    `Placement & Composition Notes: ${params.placementNotes || "Natural balanced composition matching the scene"}`,
    "",
    assetContext,
  ]
    .filter((x) => x !== null)
    .join("\n");

  const response = await llmService.generate({
    providerId: params.providerId,
    model: params.model,
    signal,
    request: {
      systemInstruction,
      responseFormat: "json",
      temperature: 0.65,
      maxOutputTokens: DEFAULT_SCENE_MAX_TOKENS,
      messages: [{ role: "user", text: userText }],
    },
  });

  const parsed = parseJsonFromLlmText<Record<string, unknown>>(response.text);
  return {
    compiledPrompt: clampPrompt(
      typeof parsed.compiledPrompt === "string" ? parsed.compiledPrompt : "",
    ),
    negativePrompt:
      typeof parsed.negativePrompt === "string" && parsed.negativePrompt.trim()
        ? parsed.negativePrompt.trim()
        : "lowres, worst quality, low quality, bad anatomy, watermark, signature",
    compositionSummary:
      typeof parsed.compositionSummary === "string"
        ? parsed.compositionSummary.trim()
        : "",
  };
}

function normalizeBubbleStyle(raw: unknown): SpeechBubbleStyle {
  if (raw === "thought" || raw === "shout" || raw === "narration") {
    return raw;
  }
  return "speech";
}

export async function planMangaPage(
  llmService: LlmService,
  params: {
    project: ProjectRecord;
    pageTitle: string;
    plotBrief: string;
    panelCount: number;
    panelAspectRatios: string[];
    background?: BackgroundRecord | null;
    characters: CharacterRecord[];
    elements: BackgroundElementRecord[];
    providerId?: string;
    model?: string;
  },
  signal?: AbortSignal,
): Promise<PlannedMangaPageResult> {
  const validCharIds = new Set(params.characters.map((c) => c.id));
  const validElIds = new Set(params.elements.map((e) => e.id));

  const systemInstruction = [
    "You are an experienced manga storyboard director and PixAI prompt engineer.",
    `Break the user's page plot into exactly ${params.panelCount} sequential manga panels with clear visual storytelling, varied camera angles, crisp continuity, and natural Korean dialogue.`,
    "For each panel, choose which characterIds and elementIds from the provided lists appear in that cut, write a Korean sceneDescription, specify cameraAngle, write concise Korean dialogue bubbles (0 to 3 per panel), and compile a detailed English PixAI prompt.",
    "Important: DO NOT include speech bubbles or text overlays inside compiledPrompt unless specifically diegetic — dialogue bubbles are composited separately.",
    "Return strictly valid JSON with key:",
    '- "panels": array of objects with { "panelIndex": number (0-based), "sceneDescription": string (Korean), "cameraAngle": string, "characterIds": string[], "elementIds": string[], "dialogue": [{ "speaker": string, "text": string, "style": "speech"|"thought"|"shout"|"narration" }], "compiledPrompt": string (English), "negativePrompt": string (English) }.',
  ].join("\n");

  const assetContext = formatAssetsContext({
    project: params.project,
    background: params.background,
    characters: params.characters,
    elements: params.elements,
  });

  const userText = [
    `Page Title: ${params.pageTitle}`,
    `Panel Count: ${params.panelCount}`,
    `Panel Aspect Ratios: ${params.panelAspectRatios.map((r, i) => `Panel ${i + 1}: ${r}`).join(", ")}`,
    `Plot / Cutscene Brief: ${params.plotBrief}`,
    "",
    assetContext,
  ].join("\n");

  const response = await llmService.generate({
    providerId: params.providerId,
    model: params.model,
    signal,
    request: {
      systemInstruction,
      responseFormat: "json",
      temperature: 0.7,
      maxOutputTokens: DEFAULT_SCENE_MAX_TOKENS,
      messages: [{ role: "user", text: userText }],
    },
  });

  const parsed = parseJsonFromLlmText<{ panels?: unknown[] }>(response.text);
  const rawPanels = Array.isArray(parsed.panels) ? parsed.panels : [];

  const panels: PlannedMangaPanel[] = rawPanels
    .slice(0, params.panelCount)
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === "object")
    .map((p, idx) => {
      const charIds = Array.isArray(p.characterIds)
        ? p.characterIds.filter(
            (id): id is string => typeof id === "string" && validCharIds.has(id),
          )
        : [];
      const elIds = Array.isArray(p.elementIds)
        ? p.elementIds.filter(
            (id): id is string => typeof id === "string" && validElIds.has(id),
          )
        : [];
      const dialogue = Array.isArray(p.dialogue)
        ? p.dialogue
            .filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === "object")
            .map((d) => ({
              speaker: typeof d.speaker === "string" ? d.speaker.trim() : "",
              text: typeof d.text === "string" ? d.text.trim() : "",
              style: normalizeBubbleStyle(d.style),
            }))
            .filter((d) => d.text.length > 0)
        : [];

      return {
        panelIndex:
          typeof p.panelIndex === "number" && Number.isInteger(p.panelIndex)
            ? p.panelIndex
            : idx,
        sceneDescription:
          typeof p.sceneDescription === "string" ? p.sceneDescription.trim() : "",
        cameraAngle:
          typeof p.cameraAngle === "string" ? p.cameraAngle.trim() : "",
        characterIds: charIds,
        elementIds: elIds,
        dialogue,
        compiledPrompt: clampPrompt(
          typeof p.compiledPrompt === "string" ? p.compiledPrompt : "",
        ),
        negativePrompt:
          typeof p.negativePrompt === "string" && p.negativePrompt.trim()
            ? p.negativePrompt.trim()
            : "lowres, worst quality, low quality, bad anatomy, speech bubble, text, watermark",
      };
    });

  return { panels };
}

export async function compileMangaPanelPrompt(
  llmService: LlmService,
  params: {
    project: ProjectRecord;
    panel: Pick<
      MangaPanelRecord,
      "panelIndex" | "sceneDescription" | "cameraAngle" | "aspectRatio" | "dialogue"
    >;
    background?: BackgroundRecord | null;
    characters: CharacterRecord[];
    elements: BackgroundElementRecord[];
    previousPanelSummary?: string;
    contextDescriptions?: string[];
    providerId?: string;
    model?: string;
  },
  signal?: AbortSignal,
): Promise<CompiledPanelResult> {
  const systemInstruction = [
    "You are a manga panel PixAI prompt engineer.",
    "Compile the given manga panel description, camera angle, character/background/prop references, and continuity context into a detailed English PixAI Tsubaki.3 prompt.",
    "Do NOT render speech bubbles or dialogue text inside the artwork; focus on character expressions, poses, staging, props, lighting, and manga style.",
    "Return strictly valid JSON with keys:",
    '- "compiledPrompt": detailed English PixAI prompt (<= 9500 chars).',
    '- "negativePrompt": English negative prompt.',
  ].join("\n");

  const assetContext = formatAssetsContext({
    project: params.project,
    background: params.background,
    characters: params.characters,
    elements: params.elements,
    contextDescriptions: params.contextDescriptions,
  });

  const dialogueSummary =
    params.panel.dialogue.length > 0
      ? params.panel.dialogue
          .map((d) => `${d.speaker || "화자"}: "${d.text}"`)
          .join(" / ")
      : "없음";

  const userText = [
    `Panel #${params.panel.panelIndex + 1} (aspect=${params.panel.aspectRatio})`,
    `Camera Angle: ${params.panel.cameraAngle || "medium shot"}`,
    `Scene Description: ${params.panel.sceneDescription}`,
    `Dialogue Context (for expression/acting only, do not draw text): ${dialogueSummary}`,
    params.previousPanelSummary
      ? `Previous Panel Continuity: ${params.previousPanelSummary}`
      : null,
    "",
    assetContext,
  ]
    .filter((x) => x !== null)
    .join("\n");

  const response = await llmService.generate({
    providerId: params.providerId,
    model: params.model,
    signal,
    request: {
      systemInstruction,
      responseFormat: "json",
      temperature: 0.6,
      maxOutputTokens: DEFAULT_SCENE_MAX_TOKENS,
      messages: [{ role: "user", text: userText }],
    },
  });

  const parsed = parseJsonFromLlmText<Record<string, unknown>>(response.text);
  return {
    compiledPrompt: clampPrompt(
      typeof parsed.compiledPrompt === "string" ? parsed.compiledPrompt : "",
    ),
    negativePrompt:
      typeof parsed.negativePrompt === "string" && parsed.negativePrompt.trim()
        ? parsed.negativePrompt.trim()
        : "lowres, worst quality, low quality, bad anatomy, speech bubble, text, watermark",
  };
}
