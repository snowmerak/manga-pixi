import { describe, expect, it } from "vitest";

import { createProject, openDatabase } from "@/lib/db";
import { LlmService } from "@/lib/llm";
import {
  expandBackgroundDescription,
  expandCharacterDescription,
} from "@/lib/studio";

describe("Studio Asset AI live Gemini integration", () => {
  it("expands a background description with suggested wallpaper/prop elements", async () => {
    expect(process.env.GEMINI_API_KEY?.trim()).toBeTruthy();

    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, {
        title: "라이브 테스트 프로젝트",
        mode: "manga",
        styleNotes: "clean manga ink lineart, soft cel shading",
      });
      const service = new LlmService(db);

      const expanded = await expandBackgroundDescription(service, {
        project,
        name: "낡은 탐정 사무소",
        brief: "비 오는 저녁, 클래식한 벽지와 나무 책상, 스탠드 조명이 있는 작은 탐정 사무소",
      });

      expect(expanded.detailedDescription.length).toBeGreaterThan(20);
      expect(expanded.promptFragments.length).toBeGreaterThan(20);
      expect(expanded.lightingMood.length).toBeGreaterThan(3);
      expect(expanded.suggestedElements.length).toBeGreaterThanOrEqual(2);
    } finally {
      db.close();
    }
  }, 45_000);

  it("expands a character specification and produces a character sheet prompt", async () => {
    expect(process.env.GEMINI_API_KEY?.trim()).toBeTruthy();

    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, {
        title: "라이브 테스트 프로젝트",
        mode: "manga",
        styleNotes: "clean anime illustration",
      });
      const service = new LlmService(db);

      const expanded = await expandCharacterDescription(service, {
        project,
        name: "서연",
        role: "조수",
        brief: "검은 긴 생머리, 동그란 안경, 베이지 트렌치코트와 남색 니트",
      });

      expect(expanded.detailedDescription.length).toBeGreaterThan(20);
      expect(expanded.promptFragments.length).toBeGreaterThan(15);
      expect(expanded.sheetPrompt.length).toBeGreaterThan(20);
    } finally {
      db.close();
    }
  }, 45_000);
});
