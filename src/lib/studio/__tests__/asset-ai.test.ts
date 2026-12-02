import { describe, expect, it, vi } from "vitest";

import { openDatabase } from "@/lib/db";
import { LlmService } from "@/lib/llm";
import {
  buildBackgroundReferencePrompt,
  buildCharacterSheetPrompt,
  buildCharacterVariationSheetPrompt,
  buildElementReferencePrompt,
  expandBackgroundDescription,
  expandCharacterDescription,
  expandCharacterVariation,
  extractBackgroundElements,
  parseJsonFromLlmText,
} from "@/lib/studio";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_PROJECT = {
  id: "proj-1",
  title: "노을빛 옥상",
  mode: "manga" as const,
  synopsis: "방과 후 옥상에서 마주치는 두 학생",
  styleNotes: "clean manga ink lineart, soft cel shading",
  pixaiModelVersionId: "2024383379556065549",
  pixaiStyle: null,
  pixaiLoras: [],
  styleReferenceMediaId: null,
  createdAt: "2026-12-02T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
};

describe("Studio Asset AI & prompt builders", () => {
  it("parses raw and fenced JSON from LLM text", () => {
    expect(parseJsonFromLlmText<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(
      parseJsonFromLlmText<{ a: number }>("Here is JSON:\n```json\n{\"a\": 2}\n```"),
    ).toEqual({ a: 2 });
    expect(() => parseJsonFromLlmText("not json at all")).toThrow();
  });

  it("builds category-aware reference prompts for backgrounds, elements, and character sheets", () => {
    const bgPrompt = buildBackgroundReferencePrompt({
      project: SAMPLE_PROJECT,
      background: {
        name: "학교 옥상",
        brief: "철망 울타리가 있는 옥상",
        detailedDescription: "",
        promptFragments: "school rooftop, chain-link fence, concrete floor, water tank",
        lightingMood: "golden sunset sky",
      },
    });
    expect(bgPrompt).toContain("no humans, empty environment");
    expect(bgPrompt).toContain("chain-link fence");
    expect(bgPrompt).toContain("golden sunset sky");

    const wallpaperPrompt = buildElementReferencePrompt({
      project: SAMPLE_PROJECT,
      element: {
        category: "wallpaper",
        name: "꽃무늬 벽지",
        detailedDescription: "",
        promptFragments: "vintage sage green floral wallpaper",
      },
    });
    expect(wallpaperPrompt).toContain("seamless pattern and material swatch reference");

    const propPrompt = buildElementReferencePrompt({
      project: SAMPLE_PROJECT,
      element: {
        category: "prop",
        name: "황동 램프",
        detailedDescription: "",
        promptFragments: "antique brass desk lamp",
      },
    });
    expect(propPrompt).toContain("isolated object design reference sheet");

    const sheetPrompt = buildCharacterSheetPrompt({
      project: SAMPLE_PROJECT,
      character: {
        name: "하린",
        role: "주인공",
        brief: "은발 단발",
        detailedDescription: "",
        promptFragments: "1girl, silver bob hair, amber eyes, navy blazer",
      },
    });
    expect(sheetPrompt).toContain("character design reference sheet");
    expect(sheetPrompt).toContain("1girl, silver bob hair");
  });

  it("expands backgrounds, extracts elements, and expands characters via LlmService", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-gem-key");
    const db = openDatabase(":memory:");
    try {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        detailedDescription: "고풍스러운 벽지와 참나무 책상이 있는 서재",
                        promptFragments: "antique study room, oak desk, green floral wallpaper",
                        lightingMood: "warm desk lamp light",
                        suggestedElements: [
                          {
                            category: "wallpaper",
                            name: "초록 꽃무늬 벽지",
                            detailedDescription: "짙은 초록 바탕의 꽃무늬 벽지",
                            promptFragments: "dark green vintage floral wallpaper",
                          },
                          {
                            category: "invalid_cat",
                            name: "장식 액자",
                            detailedDescription: "금테 액자",
                            promptFragments: "ornate gold picture frame",
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        elements: [
                          {
                            category: "prop",
                            name: "황동 촛대",
                            detailedDescription: "세 갈래 촛대",
                            promptFragments: "three-branch brass candlestick",
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        detailedDescription: "은발 단발과 검은 가디건을 입은 소녀",
                        promptFragments: "1girl, silver bob cut, amber eyes, black cardigan",
                        sheetPrompt: "turnaround sheet, 1girl, silver bob cut",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        );

      const service = new LlmService(db, fetchMock);

      const bgRes = await expandBackgroundDescription(service, {
        project: SAMPLE_PROJECT,
        name: "서재",
        brief: "고풍스러운 서재",
      });
      expect(bgRes.lightingMood).toBe("warm desk lamp light");
      expect(bgRes.suggestedElements).toHaveLength(2);
      expect(bgRes.suggestedElements[1].category).toBe("other");

      const extracted = await extractBackgroundElements(service, {
        project: SAMPLE_PROJECT,
        background: {
          ...SAMPLE_PROJECT,
          projectId: SAMPLE_PROJECT.id,
          name: "서재",
          brief: "고풍스러운 서재",
          detailedDescription: bgRes.detailedDescription,
          promptFragments: bgRes.promptFragments,
          lightingMood: bgRes.lightingMood,
          colorPaletteJson: null,
          referenceMediaId: null,
          elementsCount: 0,
        },
        referenceImage: { mimeType: "image/png", base64Data: "AAAA" },
      });
      expect(extracted.elements[0].name).toBe("황동 촛대");

      const charRes = await expandCharacterDescription(service, {
        project: SAMPLE_PROJECT,
        name: "하린",
        role: "주인공",
        brief: "은발 단발",
      });
      expect(charRes.sheetPrompt).toContain("silver bob cut");
    } finally {
      db.close();
      vi.unstubAllEnvs();
    }
  });

  it("builds variation sheet prompts and expands outfit variations via LlmService", async () => {
    const baseChar = {
      id: "char-1",
      projectId: SAMPLE_PROJECT.id,
      name: "하린",
      role: "주인공",
      brief: "단발 교복",
      detailedDescription: "검은 단발머리에 교복 가디건을 입은 여학생",
      promptFragments: "1girl, black bob hair, brown eyes, school uniform",
      sheetMediaId: "media-base-sheet",
      extraMediaIds: [],
      variations: [],
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    };

    const withRefPrompt = buildCharacterVariationSheetPrompt({
      project: SAMPLE_PROJECT,
      character: baseChar,
      variation: {
        name: "사복 코트",
        category: "outfit",
        brief: "트렌치 코트와 목도리",
        detailedDescription: "",
        promptFragments: "1girl, black bob hair, brown eyes, beige trench coat, plaid scarf",
      },
      hasBaseSheetReference: true,
    });
    expect(withRefPrompt).toContain("Image 1");
    expect(withRefPrompt).toContain("beige trench coat");

    const withoutRefPrompt = buildCharacterVariationSheetPrompt({
      project: SAMPLE_PROJECT,
      character: baseChar,
      variation: {
        name: "사복 코트",
        category: "outfit",
        brief: "트렌치 코트",
        detailedDescription: "",
        promptFragments: "",
      },
      hasBaseSheetReference: false,
    });
    expect(withoutRefPrompt).not.toContain("Image 1");
    expect(withoutRefPrompt).toContain("school uniform");

    vi.stubEnv("GEMINI_API_KEY", "test-gem-key");
    const db = openDatabase(":memory:");
    try {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detailedDescription: "베이지 트렌치코트를 걸친 하린",
                      promptFragments: "1girl, black bob hair, brown eyes, beige trench coat",
                      sheetPrompt: "Keep identity from Image 1, turnaround sheet, beige trench coat",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );

      const service = new LlmService(db, fetchMock);
      const expanded = await expandCharacterVariation(service, {
        project: SAMPLE_PROJECT,
        character: baseChar,
        name: "겨울 코트",
        category: "outfit",
        brief: "베이지 트렌치코트와 체크 목도리",
        baseSheetImage: { mimeType: "image/png", base64Data: "AAAA" },
      });

      expect(expanded.detailedDescription).toContain("트렌치코트");
      expect(expanded.promptFragments).toContain("beige trench coat");
      expect(expanded.sheetPrompt).toContain("turnaround sheet");
    } finally {
      db.close();
      vi.unstubAllEnvs();
    }
  });
});
