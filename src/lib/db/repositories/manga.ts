import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { normalizeStringRecord, parseStringRecord } from "../character-variations";
import {
  MANGA_LAYOUT_TEMPLATES,
  type MangaLayoutTemplateId,
  type MangaPageLayout,
  type SpeechBubble,
} from "../manga-layouts";

export const PANEL_STATUSES = [
  "draft",
  "generating",
  "completed",
  "failed",
] as const;

export type MangaPanelStatus = (typeof PANEL_STATUSES)[number];

export interface MangaPageRow {
  id: string;
  project_id: string;
  page_number: number;
  title: string;
  layout_template: MangaLayoutTemplateId;
  layout_json: string;
  exported_media_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface MangaPanelRow {
  id: string;
  page_id: string;
  panel_index: number;
  background_id: string | null;
  character_ids_json: string;
  character_variations_json: string;
  element_ids_json: string;
  scene_description: string;
  camera_angle: string;
  dialogue_json: string;
  context_media_ids_json: string;
  compiled_prompt: string;
  negative_prompt: string;
  aspect_ratio: string;
  result_media_id: string | null;
  edited_media_id: string | null;
  pixai_task_id: string | null;
  status: MangaPanelStatus;
  created_at: string;
  updated_at: string;
}

export interface MangaPanelRecord {
  id: string;
  pageId: string;
  panelIndex: number;
  backgroundId: string | null;
  characterIds: string[];
  characterVariations: Record<string, string>;
  elementIds: string[];
  sceneDescription: string;
  cameraAngle: string;
  dialogue: SpeechBubble[];
  contextMediaIds: string[];
  compiledPrompt: string;
  negativePrompt: string;
  aspectRatio: string;
  resultMediaId: string | null;
  editedMediaId: string | null;
  pixaiTaskId: string | null;
  status: MangaPanelStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MangaPageRecord {
  id: string;
  projectId: string;
  pageNumber: number;
  title: string;
  layoutTemplate: MangaLayoutTemplateId;
  layout: MangaPageLayout;
  exportedMediaId: string | null;
  panels: MangaPanelRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateMangaPageInput {
  id?: string;
  projectId: string;
  pageNumber?: number;
  title?: string;
  layoutTemplate?: MangaLayoutTemplateId;
}

export interface UpdateMangaPageInput {
  pageNumber?: number;
  title?: string;
  layoutTemplate?: MangaLayoutTemplateId;
  layout?: MangaPageLayout;
  exportedMediaId?: string | null;
}

export interface CreateMangaPanelInput {
  id?: string;
  pageId: string;
  panelIndex?: number;
  backgroundId?: string | null;
  characterIds?: string[];
  characterVariations?: Record<string, string>;
  elementIds?: string[];
  sceneDescription?: string;
  cameraAngle?: string;
  dialogue?: SpeechBubble[];
  contextMediaIds?: string[];
  compiledPrompt?: string;
  negativePrompt?: string;
  aspectRatio?: string;
}

export interface UpdateMangaPanelInput {
  panelIndex?: number;
  backgroundId?: string | null;
  characterIds?: string[];
  characterVariations?: Record<string, string>;
  elementIds?: string[];
  sceneDescription?: string;
  cameraAngle?: string;
  dialogue?: SpeechBubble[];
  contextMediaIds?: string[];
  compiledPrompt?: string;
  negativePrompt?: string;
  aspectRatio?: string;
  resultMediaId?: string | null;
  editedMediaId?: string | null;
  pixaiTaskId?: string | null;
  status?: MangaPanelStatus;
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function parseDialogueJson(raw: string): SpeechBubble[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
      .map((item) => ({
        id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
        speaker: typeof item.speaker === "string" ? item.speaker : "",
        text: typeof item.text === "string" ? item.text : "",
        x: typeof item.x === "number" ? Math.max(0.05, Math.min(0.95, item.x)) : 0.25,
        y: typeof item.y === "number" ? Math.max(0.05, Math.min(0.95, item.y)) : 0.2,
        style:
          item.style === "thought" ||
          item.style === "shout" ||
          item.style === "narration"
            ? item.style
            : "speech",
      }));
  } catch {
    return [];
  }
}

function parseLayoutJson(
  raw: string,
  templateId: MangaLayoutTemplateId,
): MangaPageLayout {
  const fallbackDef =
    MANGA_LAYOUT_TEMPLATES[templateId] ??
    MANGA_LAYOUT_TEMPLATES["4-koma-vertical"];
  try {
    const parsed = JSON.parse(raw) as Partial<MangaPageLayout>;
    if (parsed && Array.isArray(parsed.slots) && parsed.slots.length > 0) {
      return {
        templateId: parsed.templateId ?? templateId,
        slots: parsed.slots,
      };
    }
  } catch {
    // fallback below
  }
  return { templateId: fallbackDef.id, slots: fallbackDef.slots };
}

function mapPanelRow(row: MangaPanelRow): MangaPanelRecord {
  return {
    id: row.id,
    pageId: row.page_id,
    panelIndex: row.panel_index,
    backgroundId: row.background_id,
    characterIds: parseStringArray(row.character_ids_json),
    characterVariations: parseStringRecord(row.character_variations_json),
    elementIds: parseStringArray(row.element_ids_json),
    sceneDescription: row.scene_description,
    cameraAngle: row.camera_angle,
    dialogue: parseDialogueJson(row.dialogue_json),
    contextMediaIds: parseStringArray(row.context_media_ids_json),
    compiledPrompt: row.compiled_prompt,
    negativePrompt: row.negative_prompt,
    aspectRatio: row.aspect_ratio,
    resultMediaId: row.result_media_id,
    editedMediaId: row.edited_media_id,
    pixaiTaskId: row.pixai_task_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function listPanelsByPage(
  db: DatabaseSync,
  pageId: string,
): MangaPanelRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM manga_panels WHERE page_id = ? ORDER BY panel_index ASC",
    )
    .all(pageId) as unknown as MangaPanelRow[];
  return rows.map(mapPanelRow);
}

function mapPageRow(
  db: DatabaseSync,
  row: MangaPageRow,
): MangaPageRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    pageNumber: row.page_number,
    title: row.title,
    layoutTemplate: row.layout_template,
    layout: parseLayoutJson(row.layout_json, row.layout_template),
    exportedMediaId: row.exported_media_id,
    panels: listPanelsByPage(db, row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listMangaPagesByProject(
  db: DatabaseSync,
  projectId: string,
): MangaPageRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM manga_pages WHERE project_id = ? ORDER BY page_number ASC, created_at ASC",
    )
    .all(projectId) as unknown as MangaPageRow[];
  return rows.map((row) => mapPageRow(db, row));
}

export function getMangaPageById(
  db: DatabaseSync,
  pageId: string,
): MangaPageRecord | null {
  const row = db
    .prepare("SELECT * FROM manga_pages WHERE id = ?")
    .get(pageId) as unknown as MangaPageRow | undefined;
  return row ? mapPageRow(db, row) : null;
}

export function createMangaPage(
  db: DatabaseSync,
  input: CreateMangaPageInput,
): MangaPageRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const templateId: MangaLayoutTemplateId =
    input.layoutTemplate && input.layoutTemplate in MANGA_LAYOUT_TEMPLATES
      ? input.layoutTemplate
      : "4-koma-vertical";
  const template = MANGA_LAYOUT_TEMPLATES[templateId];
  const layout: MangaPageLayout = {
    templateId,
    slots: template.slots,
  };

  const countRow = db
    .prepare("SELECT COALESCE(MAX(page_number), 0) AS max_num FROM manga_pages WHERE project_id = ?")
    .get(input.projectId) as { max_num: number };
  const pageNumber = input.pageNumber ?? Number(countRow.max_num) + 1;
  const title = input.title?.trim() || `${pageNumber}페이지`;
  const now = new Date().toISOString();

  db.exec("BEGIN;");
  try {
    db.prepare(
      `INSERT INTO manga_pages (
        id, project_id, page_number, title, layout_template, layout_json,
        exported_media_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.projectId,
      pageNumber,
      title,
      templateId,
      JSON.stringify(layout),
      null,
      now,
      now,
    );

    const insertPanelStmt = db.prepare(
      `INSERT INTO manga_panels (
        id, page_id, panel_index, background_id, character_ids_json, element_ids_json,
        scene_description, camera_angle, dialogue_json, context_media_ids_json,
        compiled_prompt, negative_prompt, aspect_ratio, result_media_id, edited_media_id,
        pixai_task_id, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    template.slots.forEach((slot, index) => {
      insertPanelStmt.run(
        crypto.randomUUID(),
        id,
        index,
        null,
        "[]",
        "[]",
        "",
        "",
        "[]",
        "[]",
        "",
        "lowres, worst quality, low quality, bad anatomy, watermark, signature",
        slot.defaultAspectRatio,
        null,
        null,
        null,
        "draft",
        now,
        now,
      );
    });

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }

  return getMangaPageById(db, id)!;
}

export function updateMangaPage(
  db: DatabaseSync,
  pageId: string,
  patch: UpdateMangaPageInput,
): MangaPageRecord | null {
  const existing = getMangaPageById(db, pageId);
  if (!existing) {
    return null;
  }

  const nextTemplate = patch.layoutTemplate ?? existing.layoutTemplate;
  const nextLayout =
    patch.layout ??
    (patch.layoutTemplate
      ? {
          templateId: nextTemplate,
          slots: MANGA_LAYOUT_TEMPLATES[nextTemplate].slots,
        }
      : existing.layout);

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE manga_pages
     SET page_number = ?, title = ?, layout_template = ?, layout_json = ?,
         exported_media_id = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.pageNumber ?? existing.pageNumber,
    patch.title !== undefined ? patch.title.trim() : existing.title,
    nextTemplate,
    JSON.stringify(nextLayout),
    patch.exportedMediaId !== undefined
      ? patch.exportedMediaId
      : existing.exportedMediaId,
    now,
    pageId,
  );

  return getMangaPageById(db, pageId);
}

export function deleteMangaPage(db: DatabaseSync, pageId: string): boolean {
  const res = db.prepare("DELETE FROM manga_pages WHERE id = ?").run(pageId);
  return Number(res.changes) > 0;
}

export function getMangaPanelById(
  db: DatabaseSync,
  panelId: string,
): MangaPanelRecord | null {
  const row = db
    .prepare("SELECT * FROM manga_panels WHERE id = ?")
    .get(panelId) as unknown as MangaPanelRow | undefined;
  return row ? mapPanelRow(row) : null;
}

export function createMangaPanel(
  db: DatabaseSync,
  input: CreateMangaPanelInput,
): MangaPanelRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const maxRow = db
    .prepare("SELECT COALESCE(MAX(panel_index), -1) AS max_idx FROM manga_panels WHERE page_id = ?")
    .get(input.pageId) as { max_idx: number };
  const panelIndex = input.panelIndex ?? Number(maxRow.max_idx) + 1;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO manga_panels (
      id, page_id, panel_index, background_id, character_ids_json, character_variations_json,
      element_ids_json, scene_description, camera_angle, dialogue_json, context_media_ids_json,
      compiled_prompt, negative_prompt, aspect_ratio, result_media_id, edited_media_id,
      pixai_task_id, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.pageId,
    panelIndex,
    input.backgroundId ?? null,
    JSON.stringify(input.characterIds ?? []),
    JSON.stringify(normalizeStringRecord(input.characterVariations)),
    JSON.stringify(input.elementIds ?? []),
    input.sceneDescription?.trim() ?? "",
    input.cameraAngle?.trim() ?? "",
    JSON.stringify(input.dialogue ?? []),
    JSON.stringify((input.contextMediaIds ?? []).slice(0, 3)),
    input.compiledPrompt?.trim() ?? "",
    input.negativePrompt?.trim() ??
      "lowres, worst quality, low quality, bad anatomy, watermark, signature",
    input.aspectRatio?.trim() || "3:4",
    null,
    null,
    null,
    "draft",
    now,
    now,
  );

  return getMangaPanelById(db, id)!;
}

export function updateMangaPanel(
  db: DatabaseSync,
  panelId: string,
  patch: UpdateMangaPanelInput,
): MangaPanelRecord | null {
  const existing = getMangaPanelById(db, panelId);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE manga_panels
     SET panel_index = ?, background_id = ?, character_ids_json = ?, character_variations_json = ?,
         element_ids_json = ?, scene_description = ?, camera_angle = ?, dialogue_json = ?,
         context_media_ids_json = ?, compiled_prompt = ?, negative_prompt = ?, aspect_ratio = ?,
         result_media_id = ?, edited_media_id = ?, pixai_task_id = ?, status = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    patch.panelIndex ?? existing.panelIndex,
    patch.backgroundId !== undefined ? patch.backgroundId : existing.backgroundId,
    JSON.stringify(
      patch.characterIds !== undefined ? patch.characterIds : existing.characterIds,
    ),
    JSON.stringify(
      patch.characterVariations !== undefined
        ? normalizeStringRecord(patch.characterVariations)
        : existing.characterVariations,
    ),
    JSON.stringify(
      patch.elementIds !== undefined ? patch.elementIds : existing.elementIds,
    ),
    patch.sceneDescription !== undefined
      ? patch.sceneDescription.trim()
      : existing.sceneDescription,
    patch.cameraAngle !== undefined ? patch.cameraAngle.trim() : existing.cameraAngle,
    JSON.stringify(patch.dialogue !== undefined ? patch.dialogue : existing.dialogue),
    JSON.stringify(
      (patch.contextMediaIds !== undefined
        ? patch.contextMediaIds
        : existing.contextMediaIds
      ).slice(0, 3),
    ),
    patch.compiledPrompt !== undefined
      ? patch.compiledPrompt.trim()
      : existing.compiledPrompt,
    patch.negativePrompt !== undefined
      ? patch.negativePrompt.trim()
      : existing.negativePrompt,
    patch.aspectRatio !== undefined ? patch.aspectRatio : existing.aspectRatio,
    patch.resultMediaId !== undefined ? patch.resultMediaId : existing.resultMediaId,
    patch.editedMediaId !== undefined ? patch.editedMediaId : existing.editedMediaId,
    patch.pixaiTaskId !== undefined ? patch.pixaiTaskId : existing.pixaiTaskId,
    patch.status ?? existing.status,
    now,
    panelId,
  );

  return getMangaPanelById(db, panelId);
}

export function deleteMangaPanel(db: DatabaseSync, panelId: string): boolean {
  const res = db.prepare("DELETE FROM manga_panels WHERE id = ?").run(panelId);
  return Number(res.changes) > 0;
}
