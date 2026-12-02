import type { DatabaseSync } from "node:sqlite";

import {
  getBackgroundById,
  getCharacterById,
  getCharacterVariationById,
  getElementById,
  getIllustrationById,
  getMangaPageById,
  getMangaPanelById,
  getProjectById,
  type BackgroundElementRecord,
  type BackgroundRecord,
  type CharacterRecord,
  type CharacterVariationRecord,
  type IllustrationRecord,
  type MangaPageRecord,
  type MangaPanelRecord,
  type ProjectRecord,
} from "@/lib/db";
import type { LlmImagePart } from "@/lib/llm";
import { getMediaStore } from "@/lib/storage/server";
import { HttpValidationError } from "../../../_lib/http";

export function requireProject(db: DatabaseSync, projectId: string): ProjectRecord {
  const project = getProjectById(db, projectId);
  if (!project) {
    throw new HttpValidationError(`Project "${projectId}" not found.`, "NOT_FOUND", 404);
  }
  return project;
}

export function requireBackground(
  db: DatabaseSync,
  projectId: string,
  bgId: string,
): BackgroundRecord {
  const bg = getBackgroundById(db, bgId);
  if (!bg || bg.projectId !== projectId) {
    throw new HttpValidationError(`Background "${bgId}" not found.`, "NOT_FOUND", 404);
  }
  return bg;
}

export function requireElement(
  db: DatabaseSync,
  projectId: string,
  elementId: string,
): BackgroundElementRecord {
  const el = getElementById(db, elementId);
  if (!el || el.projectId !== projectId) {
    throw new HttpValidationError(
      `Background element "${elementId}" not found.`,
      "NOT_FOUND",
      404,
    );
  }
  return el;
}

export function requireCharacter(
  db: DatabaseSync,
  projectId: string,
  charId: string,
): CharacterRecord {
  const ch = getCharacterById(db, charId);
  if (!ch || ch.projectId !== projectId) {
    throw new HttpValidationError(`Character "${charId}" not found.`, "NOT_FOUND", 404);
  }
  return ch;
}

export function requireCharacterVariation(
  db: DatabaseSync,
  projectId: string,
  charId: string,
  varId: string,
): CharacterVariationRecord {
  requireCharacter(db, projectId, charId);
  const v = getCharacterVariationById(db, varId);
  if (!v || v.projectId !== projectId || v.characterId !== charId) {
    throw new HttpValidationError(
      `Character variation "${varId}" not found.`,
      "NOT_FOUND",
      404,
    );
  }
  return v;
}

export function requireIllustration(
  db: DatabaseSync,
  projectId: string,
  illId: string,
): IllustrationRecord {
  const ill = getIllustrationById(db, illId);
  if (!ill || ill.projectId !== projectId) {
    throw new HttpValidationError(
      `Illustration "${illId}" not found.`,
      "NOT_FOUND",
      404,
    );
  }
  return ill;
}

export function requireMangaPage(
  db: DatabaseSync,
  projectId: string,
  pageId: string,
): MangaPageRecord {
  const page = getMangaPageById(db, pageId);
  if (!page || page.projectId !== projectId) {
    throw new HttpValidationError(
      `Manga page "${pageId}" not found.`,
      "NOT_FOUND",
      404,
    );
  }
  return page;
}

export function requireMangaPanel(
  db: DatabaseSync,
  projectId: string,
  pageId: string,
  panelId: string,
): MangaPanelRecord {
  requireMangaPage(db, projectId, pageId);
  const panel = getMangaPanelById(db, panelId);
  if (!panel || panel.pageId !== pageId) {
    throw new HttpValidationError(
      `Manga panel "${panelId}" not found.`,
      "NOT_FOUND",
      404,
    );
  }
  return panel;
}

export function readLocalMediaAsLlmPart(mediaId: string | null): LlmImagePart | undefined {
  if (!mediaId) {
    return undefined;
  }
  const found = getMediaStore().readFile(mediaId);
  if (!found) {
    return undefined;
  }
  return {
    mimeType: found.asset.mimeType,
    base64Data: found.buffer.toString("base64"),
  };
}
