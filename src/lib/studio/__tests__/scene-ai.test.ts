import { describe, expect, it, vi } from "vitest";

import {
  type BackgroundElementRecord,
  type BackgroundRecord,
  type CharacterRecord,
  type MangaPanelRecord,
  type ProjectRecord,
  openDatabase,
} from "@/lib/db";
import { LlmService } from "@/lib/llm";
import {
  applyCharacterVariations,
  compileIllustrationPrompt,
  compileMangaPanelPrompt,
  planMangaPage,
  selectDefaultContextMediaIds,
} from "@/lib/studio";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_PROJECT: ProjectRecord = {
  id: "proj-1",
  title: "별빛 역전",
  mode: "manga",
  synopsis: "폐쇄된 기차역에서 재회하는 두 사람",
  styleNotes: "clean anime manga lineart, cinematic lighting",
  pixaiModelVersionId: "2024383379556065549",
  pixaiStyle: null,
  pixaiLoras: [],
  styleReferenceMediaId: null,
  createdAt: "2026-12-02T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
};

const SAMPLE_BG: BackgroundRecord = {
  id: "bg-1",
  projectId: "proj-1",
  name: "밤의 기차역 승강장",
  brief: "빗방울이 고인 플랫폼",
  detailedDescription: "어두운 밤 비가 내리는 한적한 기차역 승강장",
  promptFragments: "rainy train station platform at night, wet pavement, warm lantern light",
  lightingMood: "cool night blue with warm sodium lamps",
  colorPaletteJson: null,
  referenceMediaId: "media-bg-1",
  elementsCount: 2,
  createdAt: "2026-12-02T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
};

const SAMPLE_CHARS: CharacterRecord[] = [
  {
    id: "char-1",
    projectId: "proj-1",
    name: "하루",
    role: "주인공",
    brief: "남색 코트, 짧은 검은 머리",
    detailedDescription: "남색 롱코트를 입은 냉철한 청년",
    promptFragments: "1boy, short black hair, navy trench coat",
    sheetMediaId: "media-char-1",
    extraMediaIds: [],
    variations: [
      {
        id: "var-haru-casual",
        projectId: "proj-1",
        characterId: "char-1",
        name: "여름 반팔 티",
        category: "outfit",
        brief: "흰 반팔 티셔츠와 청바지",
        detailedDescription: "더운 여름에 흰 반팔 티셔츠를 입은 모습",
        promptFragments: "1boy, short black hair, white t-shirt, blue jeans",
        sheetMediaId: "media-var-haru-casual",
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
      },
    ],
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  },
  {
    id: "char-2",
    projectId: "proj-1",
    name: "유나",
    role: "히로인",
    brief: "노란 우산, 흰 원피스",
    detailedDescription: "노란 투명 우산을 든 소녀",
    promptFragments: "1girl, silver hair, white dress, yellow umbrella",
    sheetMediaId: "media-char-2",
    extraMediaIds: [],
    variations: [],
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  },
];

const SAMPLE_ELEMENTS: BackgroundElementRecord[] = [
  {
    id: "el-1",
    projectId: "proj-1",
    backgroundId: "bg-1",
    category: "prop",
    name: "낡은 벤치",
    detailedDescription: "페인트가 벗겨진 목재 벤치",
    promptFragments: "weathered wooden station bench",
    referenceMediaId: "media-el-1",
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  },
  {
    id: "el-2",
    projectId: "proj-1",
    backgroundId: "bg-1",
    category: "wallpaper",
    name: "타일 벽면",
    detailedDescription: "역사 내 오래된 백색 타일",
    promptFragments: "vintage white subway wall tiles",
    referenceMediaId: "media-char-1", // duplicate media ID on purpose to test deduplication
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  },
];

describe("Studio Scene & Storyboard AI", () => {
  it("selects up to 3 deduplicated context media IDs in characters -> background -> elements order", () => {
    const picked = selectDefaultContextMediaIds({
      characters: SAMPLE_CHARS,
      background: SAMPLE_BG,
      elements: SAMPLE_ELEMENTS,
      maxCount: 3,
    });
    expect(picked.mediaIds).toEqual(["media-char-1", "media-char-2", "media-bg-1"]);
    expect(picked.descriptions).toHaveLength(3);
    expect(picked.descriptions[0]).toContain("Image 1: Character sheet of 하루");
    expect(picked.descriptions[2]).toContain(
      "Image 3: Background environment reference of 밤의 기차역 승강장",
    );

    // Without characters, background and unique element props fill slots
    const bgAndEl = selectDefaultContextMediaIds({
      characters: [],
      background: SAMPLE_BG,
      elements: SAMPLE_ELEMENTS,
      maxCount: 3,
    });
    expect(bgAndEl.mediaIds).toEqual(["media-bg-1", "media-el-1", "media-char-1"]);
  });

  it("compiles a detailed illustration prompt using LlmService", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-gem-key");
    const db = openDatabase(":memory:");
    try {
      const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      compiledPrompt:
                        "masterpiece, best quality, rainy train station platform at night, Image 1 boy in navy trench coat standing near the edge, Image 2 girl holding yellow umbrella under warm sodium lamp",
                      negativePrompt: "lowres, worst quality, bad anatomy",
                      compositionSummary: "좌측 전경의 하루와 우측 가로등 아래 유나가 마주보는 3분할 구도",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );

      const service = new LlmService(db, mockFetch);
      const compiled = await compileIllustrationPrompt(service, {
        project: SAMPLE_PROJECT,
        title: "비 오는 재회",
        background: SAMPLE_BG,
        characters: SAMPLE_CHARS,
        elements: [SAMPLE_ELEMENTS[0]!],
        placementNotes: "왼쪽 전경 하루, 오른쪽 가로등 아래 유나",
        aspectRatio: "16:9",
        contextDescriptions: [
          "Image 1: Character sheet of 하루",
          "Image 2: Character sheet of 유나",
          "Image 3: Background '밤의 기차역 승강장'",
        ],
      });

      expect(compiled.compiledPrompt).toContain("Image 1");
      expect(compiled.negativePrompt).toContain("lowres");
      expect(compiled.compositionSummary).toContain("구도");
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      db.close();
      vi.unstubAllEnvs();
    }
  });

  it("plans a manga page and filters out hallucinated character/element IDs", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-gem-key");
    const db = openDatabase(":memory:");
    try {
      const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      panels: [
                        {
                          panelIndex: 0,
                          sceneDescription: "승강장 전체가 보이는 롱 샷",
                          cameraAngle: "wide establishing shot",
                          characterIds: ["char-1", "unknown-char-id"],
                          elementIds: ["el-1", "bad-el"],
                          dialogue: [
                            { speaker: "나레이션", text: "밤비가 내린다.", style: "narration" },
                            { speaker: "하루", text: "늦었군.", style: "unknown-style" },
                          ],
                          compiledPrompt: "wide shot, rainy train station platform",
                          negativePrompt: "lowres",
                        },
                        {
                          panelIndex: 1,
                          sceneDescription: "우산을 내리는 유나 클로즈업",
                          cameraAngle: "close-up",
                          characterIds: ["char-2"],
                          elementIds: [],
                          dialogue: [{ speaker: "유나", text: "기다렸어!", style: "shout" }],
                          compiledPrompt: "close-up of 1girl lowering yellow umbrella, smiling",
                          negativePrompt: "lowres",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );

      const service = new LlmService(db, mockFetch);
      const planned = await planMangaPage(service, {
        project: SAMPLE_PROJECT,
        pageTitle: "1화: 플랫폼",
        plotBrief: "비 오는 날 승강장에서 두 사람이 재회한다",
        panelCount: 2,
        panelAspectRatios: ["16:9", "3:4"],
        background: SAMPLE_BG,
        characters: SAMPLE_CHARS,
        elements: SAMPLE_ELEMENTS,
      });

      expect(planned.panels).toHaveLength(2);
      expect(planned.panels[0]?.characterIds).toEqual(["char-1"]);
      expect(planned.panels[0]?.elementIds).toEqual(["el-1"]);
      expect(planned.panels[0]?.dialogue[0]?.style).toBe("narration");
      expect(planned.panels[0]?.dialogue[1]?.style).toBe("speech");
      expect(planned.panels[1]?.dialogue[0]?.style).toBe("shout");
    } finally {
      db.close();
      vi.unstubAllEnvs();
    }
  });

  it("compiles a single manga panel prompt with previous panel continuity", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-gem-key");
    const db = openDatabase(":memory:");
    try {
      const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      compiledPrompt:
                        "over-the-shoulder medium shot, Image 1 boy turning toward Image 2 girl on wet train platform",
                      negativePrompt: "lowres, speech bubble, text, watermark",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );

      const panel: MangaPanelRecord = {
        id: "panel-1",
        pageId: "page-1",
        panelIndex: 1,
        backgroundId: "bg-1",
        characterIds: ["char-1", "char-2"],
        characterVariations: {},
        elementIds: ["el-1"],
        sceneDescription: "하루가 뒤를 돌아 유나를 바라본다",
        cameraAngle: "over-the-shoulder medium shot",
        dialogue: [
          {
            id: "b1",
            speaker: "하루",
            text: "왔구나.",
            x: 0.2,
            y: 0.2,
            style: "speech",
          },
        ],
        contextMediaIds: ["media-char-1", "media-char-2"],
        compiledPrompt: "",
        negativePrompt: "",
        aspectRatio: "3:4",
        resultMediaId: null,
        editedMediaId: null,
        pixaiTaskId: null,
        status: "draft",
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
      };

      const service = new LlmService(db, mockFetch);
      const compiled = await compileMangaPanelPrompt(service, {
        project: SAMPLE_PROJECT,
        panel,
        background: SAMPLE_BG,
        characters: SAMPLE_CHARS,
        elements: [SAMPLE_ELEMENTS[0]!],
        previousPanelSummary: "앞 컷에서 유나가 플랫폼 계단을 올라왔다.",
      });

      expect(compiled.compiledPrompt).toContain("over-the-shoulder");
      expect(compiled.negativePrompt).toContain("speech bubble");
    } finally {
      db.close();
      vi.unstubAllEnvs();
    }
  });

  it("applies selected character outfit/style variations into prompts and context media IDs", () => {
    const varied = applyCharacterVariations(SAMPLE_CHARS, {
      "char-1": "var-haru-casual",
    });

    expect(varied[0]?.promptFragments).toContain("white t-shirt, blue jeans");
    expect(varied[0]?.detailedDescription).toContain("[Variation: 여름 반팔 티 (outfit)]");
    expect(varied[0]?.sheetMediaId).toBe("media-var-haru-casual");
    expect(varied[1]?.sheetMediaId).toBe("media-char-2");

    const context = selectDefaultContextMediaIds({
      characters: varied,
      background: SAMPLE_BG,
      maxCount: 3,
    });
    expect(context.mediaIds).toEqual([
      "media-var-haru-casual",
      "media-char-2",
      "media-bg-1",
    ]);
    expect(context.descriptions[0]).toContain(
      "Image 1: Character sheet of 하루 (여름 반팔 티)",
    );
  });
});
