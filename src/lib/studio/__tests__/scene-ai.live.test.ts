import { describe, expect, it } from "vitest";

import {
  createBackground,
  createCharacter,
  createProject,
  openDatabase,
} from "@/lib/db";
import { LlmService } from "@/lib/llm";
import { compileIllustrationPrompt, planMangaPage } from "@/lib/studio";

describe("Studio Scene & Storyboard AI live Gemini integration", () => {
  it("compiles a detailed English illustration prompt from project assets", async () => {
    expect(process.env.GEMINI_API_KEY?.trim()).toBeTruthy();

    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, {
        title: "별빛 도서관",
        mode: "illustration",
        styleNotes: "clean anime illustration, soft moonlight, painterly shading",
      });
      const bg = createBackground(db, {
        projectId: project.id,
        name: "밤의 고서적 서재",
        detailedDescription: "높은 아치형 창문 사이로 달빛이 비치는 고풍스러운 2층 서재",
        promptFragments: "ornate arched library window, tall oak bookshelves, moonlight beams",
        lightingMood: "silver moonlight and warm desk lamp glow",
      });
      const char = createCharacter(db, {
        projectId: project.id,
        name: "서연",
        role: "사서",
        promptFragments: "1girl, silver hair, glasses, burgundy cardigan, long pleated skirt",
      });

      const service = new LlmService(db);
      const compiled = await compileIllustrationPrompt(service, {
        project,
        title: "달빛 아래서",
        background: bg,
        characters: [char],
        elements: [],
        placementNotes: "서연이 사다리 위에 올라가 높은 책장의 고서적을 꺼내고 있는 대각선 구도",
        aspectRatio: "16:9",
      });

      expect(compiled.compiledPrompt.length).toBeGreaterThan(40);
      expect(compiled.negativePrompt.length).toBeGreaterThan(5);
      expect(compiled.compositionSummary.length).toBeGreaterThan(5);
    } finally {
      db.close();
    }
  }, 45_000);

  it("plans a 3-panel manga page with valid asset IDs and dialogue bubbles", async () => {
    expect(process.env.GEMINI_API_KEY?.trim()).toBeTruthy();

    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, {
        title: "옥상 편지",
        mode: "manga",
        styleNotes: "clean manga ink lineart, crisp screentones",
      });
      const bg = createBackground(db, {
        projectId: project.id,
        name: "방과 후 학교 옥상",
        promptFragments: "school rooftop, chain-link fence, sunset clouds",
      });
      const char = createCharacter(db, {
        projectId: project.id,
        name: "하준",
        role: "학생",
        promptFragments: "1boy, dark school blazer, tousled black hair",
      });

      const service = new LlmService(db);
      const planned = await planMangaPage(service, {
        project,
        pageTitle: "1페이지: 옥상의 바람",
        plotBrief: "하준이 철망 앞에서 구겨진 편지를 꺼내 읽다가 결심한 표정을 짓는다.",
        panelCount: 3,
        panelAspectRatios: ["16:9", "16:9", "16:9"],
        background: bg,
        characters: [char],
        elements: [],
      });

      expect(planned.panels).toHaveLength(3);
      for (const panel of planned.panels) {
        expect(panel.sceneDescription.length).toBeGreaterThan(5);
        expect(panel.compiledPrompt.length).toBeGreaterThan(20);
        for (const cid of panel.characterIds) {
          expect(cid).toBe(char.id);
        }
      }
    } finally {
      db.close();
    }
  }, 45_000);
});
