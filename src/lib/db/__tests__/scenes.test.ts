import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  MANGA_LAYOUT_TEMPLATE_IDS,
  MANGA_LAYOUT_TEMPLATES,
  createBackground,
  createCharacter,
  createElement,
  createIllustration,
  createMangaPage,
  createMangaPanel,
  createProject,
  deleteIllustration,
  deleteMangaPage,
  deleteMangaPanel,
  deleteProject,
  getIllustrationById,
  getMangaPageById,
  getMangaPanelById,
  listIllustrationsByProject,
  listMangaPagesByProject,
  openDatabase,
  updateIllustration,
  updateMangaPage,
  updateMangaPanel,
} from "@/lib/db";

describe("Illustrations and Manga SQLite repositories", () => {
  let tmpDir: string;
  let db: DatabaseSync;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "manga-pixi-scenes-"));
    db = openDatabase(path.join(tmpDir, "test.sqlite"));
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("supports full CRUD for illustrations with JSON arrays", () => {
    const project = createProject(db, { title: "삽화 테스트", mode: "illustration" });
    const bg = createBackground(db, { projectId: project.id, name: "도서관" });
    const char = createCharacter(db, { projectId: project.id, name: "유나" });
    const el = createElement(db, {
      projectId: project.id,
      backgroundId: bg.id,
      category: "prop",
      name: "고서적",
    });

    const created = createIllustration(db, {
      projectId: project.id,
      title: "달빛 서재",
      backgroundId: bg.id,
      characterIds: [char.id],
      elementIds: [el.id],
      placementNotes: "유나가 창가에서 책을 들고 서 있음",
      aspectRatio: "16:9",
    });

    expect(created.status).toBe("draft");
    expect(created.characterIds).toEqual([char.id]);
    expect(created.elementIds).toEqual([el.id]);
    expect(created.aspectRatio).toBe("16:9");

    const updated = updateIllustration(db, created.id, {
      compiledPrompt: "1girl, moonlight library, antique book",
      negativePrompt: "lowres",
      status: "completed",
    });
    expect(updated?.compiledPrompt).toContain("moonlight library");
    expect(updated?.status).toBe("completed");

    expect(listIllustrationsByProject(db, project.id)).toHaveLength(1);
    expect(getIllustrationById(db, created.id)?.title).toBe("달빛 서재");

    expect(deleteIllustration(db, created.id)).toBe(true);
    expect(getIllustrationById(db, created.id)).toBeNull();
  });

  it("auto-creates template panels for every layout template and cascades deletes", () => {
    const project = createProject(db, { title: "만화 테스트", mode: "manga" });

    for (const [idx, templateId] of MANGA_LAYOUT_TEMPLATE_IDS.entries()) {
      const page = createMangaPage(db, {
        projectId: project.id,
        pageNumber: idx + 1,
        title: `페이지 ${idx + 1}`,
        layoutTemplate: templateId,
      });
      const def = MANGA_LAYOUT_TEMPLATES[templateId];
      expect(page.panels).toHaveLength(def.slots.length);
      expect(page.panels.map((p) => p.panelIndex)).toEqual(
        def.slots.map((_, i) => i),
      );
      expect(page.panels[0]?.aspectRatio).toBe(def.slots[0]?.defaultAspectRatio);
    }

    const pages = listMangaPagesByProject(db, project.id);
    expect(pages).toHaveLength(MANGA_LAYOUT_TEMPLATE_IDS.length);

    const firstPage = pages[0]!;
    const firstPanel = firstPage.panels[0]!;

    const updatedPanel = updateMangaPanel(db, firstPanel.id, {
      sceneDescription: "주인공이 하늘을 올려다본다",
      cameraAngle: "low angle",
      dialogue: [
        {
          id: "b1",
          speaker: "민수",
          text: "오늘 밤이야.",
          x: 0.25,
          y: 0.2,
          style: "speech",
        },
        {
          id: "b2",
          speaker: "",
          text: "바람이 거세진다",
          x: 0.7,
          y: 0.8,
          style: "narration",
        },
      ],
      status: "completed",
    });
    expect(updatedPanel?.dialogue).toHaveLength(2);
    expect(updatedPanel?.dialogue[1]?.style).toBe("narration");

    const extraPanel = createMangaPanel(db, {
      pageId: firstPage.id,
      sceneDescription: "추가 컷",
    });
    expect(extraPanel.panelIndex).toBe(firstPage.panels.length);

    const updatedPage = updateMangaPage(db, firstPage.id, {
      title: "수정된 1화",
    });
    expect(updatedPage?.title).toBe("수정된 1화");

    // Deleting a single panel works
    expect(deleteMangaPanel(db, extraPanel.id)).toBe(true);
    expect(getMangaPanelById(db, extraPanel.id)).toBeNull();

    // Deleting page cascades panels
    expect(deleteMangaPage(db, firstPage.id)).toBe(true);
    expect(getMangaPageById(db, firstPage.id)).toBeNull();
    expect(getMangaPanelById(db, firstPanel.id)).toBeNull();

    // Deleting project cascades remaining pages & panels
    const remainingPanelId = pages[1]!.panels[0]!.id;
    expect(deleteProject(db, project.id)).toBe(true);
    expect(getMangaPanelById(db, remainingPanelId)).toBeNull();
  });
});
