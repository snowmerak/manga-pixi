import { describe, expect, it } from "vitest";

import {
  addCharacterExtraMedia,
  createBackground,
  createCharacter,
  createElement,
  createProject,
  deleteBackground,
  deleteCharacter,
  deleteElement,
  getBackgroundById,
  getCharacterById,
  getElementById,
  getMediaAssetByPixaiTaskId,
  insertMediaAsset,
  listBackgroundsByProject,
  listCharactersByProject,
  listElementsByProject,
  openDatabase,
  removeCharacterExtraMedia,
  updateBackground,
  updateCharacter,
  updateElement,
} from "@/lib/db";

describe("Asset repositories (backgrounds, elements, characters)", () => {
  it("supports backgrounds and background elements CRUD, filtering, and ON DELETE SET NULL", () => {
    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, { title: "만화 테스트", mode: "manga" });
      const bg = createBackground(db, {
        projectId: project.id,
        name: "주인공 방",
        brief: "오래된 다다미 방",
      });

      expect(bg.elementsCount).toBe(0);

      const updatedBg = updateBackground(db, bg.id, {
        detailedDescription: "나무 책상과 빈티지 벽지가 있는 다다미 방",
        promptFragments: "tatami room, wooden desk, vintage floral wallpaper",
        lightingMood: "warm afternoon sunbeams",
      });
      expect(updatedBg?.lightingMood).toBe("warm afternoon sunbeams");

      const wallpaper = createElement(db, {
        projectId: project.id,
        backgroundId: bg.id,
        category: "wallpaper",
        name: "꽃무늬 벽지",
        promptFragments: "faded vintage floral wallpaper pattern",
      });
      const prop = createElement(db, {
        projectId: project.id,
        category: "prop",
        name: "독립 회중시계",
      });

      expect(getBackgroundById(db, bg.id)?.elementsCount).toBe(1);
      expect(listBackgroundsByProject(db, project.id)).toHaveLength(1);
      expect(listElementsByProject(db, project.id)).toHaveLength(2);
      expect(listElementsByProject(db, project.id, { backgroundId: bg.id })).toHaveLength(1);

      const updatedEl = updateElement(db, wallpaper.id, { category: "texture" });
      expect(updatedEl?.category).toBe("texture");

      // Deleting background sets element.backgroundId to null rather than deleting the element
      expect(deleteBackground(db, bg.id)).toBe(true);
      expect(getElementById(db, wallpaper.id)?.backgroundId).toBeNull();

      expect(deleteElement(db, prop.id)).toBe(true);
      expect(listElementsByProject(db, project.id)).toHaveLength(1);
    } finally {
      db.close();
    }
  });

  it("supports characters CRUD, extraMediaIds helpers, and task idempotency lookup", () => {
    const db = openDatabase(":memory:");
    try {
      const project = createProject(db, { title: "캐릭터 테스트", mode: "illustration" });

      insertMediaAsset(db, {
        id: "media-sheet-1",
        filePath: "media-sheet-1.png",
        mimeType: "image/png",
        byteSize: 100,
        source: "pixai",
        pixaiTaskId: "pixai-task-abc",
      });

      expect(getMediaAssetByPixaiTaskId(db, "pixai-task-abc")?.id).toBe("media-sheet-1");
      expect(getMediaAssetByPixaiTaskId(db, "missing")).toBeNull();

      const ch = createCharacter(db, {
        projectId: project.id,
        name: "하린",
        role: "주인공",
        brief: "은발 단발, 교복",
      });

      const updated = updateCharacter(db, ch.id, {
        sheetMediaId: "media-sheet-1",
        promptFragments: "1girl, silver bob hair, amber eyes, navy blazer",
      });
      expect(updated?.sheetMediaId).toBe("media-sheet-1");

      addCharacterExtraMedia(db, ch.id, "extra-1");
      addCharacterExtraMedia(db, ch.id, "extra-1"); // idempotent
      addCharacterExtraMedia(db, ch.id, "extra-2");
      expect(getCharacterById(db, ch.id)?.extraMediaIds).toEqual(["extra-1", "extra-2"]);

      removeCharacterExtraMedia(db, ch.id, "extra-1");
      expect(getCharacterById(db, ch.id)?.extraMediaIds).toEqual(["extra-2"]);
      expect(listCharactersByProject(db, project.id)).toHaveLength(1);

      expect(deleteCharacter(db, ch.id)).toBe(true);
      expect(listCharactersByProject(db, project.id)).toHaveLength(0);
    } finally {
      db.close();
    }
  });
});
