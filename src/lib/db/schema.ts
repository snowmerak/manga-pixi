import type { DatabaseSync } from "node:sqlite";

import type { LlmModelInfo } from "@/lib/llm/types";

export const SCHEMA_VERSION = 4;

export const DEFAULT_GEMINI_MODELS: LlmModelInfo[] = [
  { id: "gemini-3.8-flash", displayName: "Gemini 3.8 Flash" },
  { id: "gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen" },
  { id: "gemini-4-neon", displayName: "Gemini 4 Neon" },
  { id: "gemini-4-carbon", displayName: "Gemini 4 Carbon" },
  { id: "gemini-4-argon", displayName: "Gemini 4 Argon" },
  { id: "gemini-3.1-pro-preview", displayName: "Gemini 3.1 Pro Preview" },
  { id: "gemini-flash-latest", displayName: "Gemini Flash Latest" },
  { id: "gemini-pro-latest", displayName: "Gemini Pro Latest" },
];

const MIGRATION_V1_SQL = `
CREATE TABLE IF NOT EXISTS llm_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('gemini', 'openai-compatible', 'anthropic')),
  base_url TEXT NOT NULL,
  api_key_env TEXT,
  api_key TEXT,
  default_model TEXT NOT NULL,
  models_json TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  byte_size INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('pixai', 'upload', 'composite')),
  pixai_media_id TEXT,
  pixai_task_id TEXT,
  pixai_uploaded_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('illustration', 'manga')),
  synopsis TEXT NOT NULL DEFAULT '',
  style_notes TEXT NOT NULL DEFAULT '',
  pixai_model_version_id TEXT NOT NULL DEFAULT '2024383379556065549',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backgrounds (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brief TEXT NOT NULL DEFAULT '',
  detailed_description TEXT NOT NULL DEFAULT '',
  prompt_fragments TEXT NOT NULL DEFAULT '',
  lighting_mood TEXT NOT NULL DEFAULT '',
  color_palette_json TEXT,
  reference_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS background_elements (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  background_id TEXT REFERENCES backgrounds(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('wallpaper', 'prop', 'furniture', 'texture', 'architecture', 'other')),
  name TEXT NOT NULL,
  detailed_description TEXT NOT NULL DEFAULT '',
  prompt_fragments TEXT NOT NULL DEFAULT '',
  reference_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  brief TEXT NOT NULL DEFAULT '',
  detailed_description TEXT NOT NULL DEFAULT '',
  prompt_fragments TEXT NOT NULL DEFAULT '',
  sheet_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  extra_media_ids_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS illustrations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  background_id TEXT REFERENCES backgrounds(id) ON DELETE SET NULL,
  character_ids_json TEXT NOT NULL DEFAULT '[]',
  element_ids_json TEXT NOT NULL DEFAULT '[]',
  placement_notes TEXT NOT NULL DEFAULT '',
  context_media_ids_json TEXT NOT NULL DEFAULT '[]',
  compiled_prompt TEXT NOT NULL DEFAULT '',
  negative_prompt TEXT NOT NULL DEFAULT '',
  aspect_ratio TEXT NOT NULL DEFAULT '3:4',
  result_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  pixai_task_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS manga_pages (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  layout_template TEXT NOT NULL DEFAULT '4-koma-vertical',
  layout_json TEXT NOT NULL DEFAULT '{}',
  exported_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS manga_panels (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES manga_pages(id) ON DELETE CASCADE,
  panel_index INTEGER NOT NULL,
  background_id TEXT REFERENCES backgrounds(id) ON DELETE SET NULL,
  character_ids_json TEXT NOT NULL DEFAULT '[]',
  element_ids_json TEXT NOT NULL DEFAULT '[]',
  scene_description TEXT NOT NULL DEFAULT '',
  camera_angle TEXT NOT NULL DEFAULT '',
  dialogue_json TEXT NOT NULL DEFAULT '[]',
  context_media_ids_json TEXT NOT NULL DEFAULT '[]',
  compiled_prompt TEXT NOT NULL DEFAULT '',
  negative_prompt TEXT NOT NULL DEFAULT '',
  aspect_ratio TEXT NOT NULL DEFAULT '3:4',
  result_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  edited_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  pixai_task_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_backgrounds_project ON backgrounds(project_id);
CREATE INDEX IF NOT EXISTS idx_bg_elements_project ON background_elements(project_id);
CREATE INDEX IF NOT EXISTS idx_bg_elements_background ON background_elements(background_id);
CREATE INDEX IF NOT EXISTS idx_characters_project ON characters(project_id);
CREATE INDEX IF NOT EXISTS idx_illustrations_project ON illustrations(project_id);
CREATE INDEX IF NOT EXISTS idx_manga_pages_project ON manga_pages(project_id);
CREATE INDEX IF NOT EXISTS idx_manga_panels_page ON manga_panels(page_id);
`;

function seedDefaultProviders(db: DatabaseSync): void {
  const row = db.prepare("SELECT COUNT(*) AS count FROM llm_providers").get() as {
    count: number;
  };
  if (row.count > 0) {
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO llm_providers (
      id, name, kind, base_url, api_key_env, api_key, default_model, models_json, is_default, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "default-gemini",
    "Google Gemini",
    "gemini",
    "https://generativelanguage.googleapis.com/v1beta",
    "GEMINI_API_KEY",
    null,
    "gemini-3.8-flash",
    JSON.stringify(DEFAULT_GEMINI_MODELS),
    1,
    now,
    now,
  );
}

const MIGRATION_V2_SQL = `
CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  stage TEXT NOT NULL DEFAULT '',
  external_task_id TEXT,
  result_json TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_generation_jobs_created ON generation_jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_project ON generation_jobs(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_status ON generation_jobs(status);
`;

const MIGRATION_V3_SQL = `
ALTER TABLE projects ADD COLUMN pixai_style_json TEXT;
ALTER TABLE projects ADD COLUMN pixai_loras_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE projects ADD COLUMN style_reference_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL;
`;

const MIGRATION_V4_SQL = `
CREATE TABLE IF NOT EXISTS character_variations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'outfit' CHECK (category IN ('outfit', 'hairstyle', 'accessory', 'mood', 'other')),
  brief TEXT NOT NULL DEFAULT '',
  detailed_description TEXT NOT NULL DEFAULT '',
  prompt_fragments TEXT NOT NULL DEFAULT '',
  sheet_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_character_variations_character ON character_variations(character_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_character_variations_project ON character_variations(project_id);

ALTER TABLE illustrations ADD COLUMN character_variations_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE manga_panels ADD COLUMN character_variations_json TEXT NOT NULL DEFAULT '{}';
`;

function refreshDefaultGeminiSeedIfNeeded(db: DatabaseSync): void {
  const row = db
    .prepare("SELECT models_json FROM llm_providers WHERE id = ?")
    .get("default-gemini") as { models_json: string } | undefined;

  if (!row) {
    return;
  }

  try {
    const parsed = JSON.parse(row.models_json) as Array<{ id?: string }>;
    const hasHydrogen = Array.isArray(parsed) && parsed.some((m) => m?.id === "gemini-4-hydrogen");
    if (!hasHydrogen && parsed.length <= 4) {
      db.prepare("UPDATE llm_providers SET models_json = ?, updated_at = ? WHERE id = ?").run(
        JSON.stringify(DEFAULT_GEMINI_MODELS),
        new Date().toISOString(),
        "default-gemini",
      );
    }
  } catch {
    db.prepare("UPDATE llm_providers SET models_json = ?, updated_at = ? WHERE id = ?").run(
      JSON.stringify(DEFAULT_GEMINI_MODELS),
      new Date().toISOString(),
      "default-gemini",
    );
  }
}

/**
 * Applies pending SQLite schema migrations and seeds default rows idempotently.
 */
export function runMigrations(db: DatabaseSync): void {
  const versionRow = db.prepare("PRAGMA user_version").get() as {
    user_version: number;
  };
  let version = versionRow.user_version;

  if (version < 1) {
    db.exec("BEGIN;");
    try {
      db.exec(MIGRATION_V1_SQL);
      seedDefaultProviders(db);
      db.exec("PRAGMA user_version = 1;");
      db.exec("COMMIT;");
      version = 1;
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  }

  if (version < 2) {
    db.exec("BEGIN;");
    try {
      db.exec(MIGRATION_V2_SQL);
      refreshDefaultGeminiSeedIfNeeded(db);
      db.exec("PRAGMA user_version = 2;");
      db.exec("COMMIT;");
      version = 2;
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  }

  if (version < 3) {
    db.exec("BEGIN;");
    try {
      db.exec(MIGRATION_V3_SQL);
      db.exec("PRAGMA user_version = 3;");
      db.exec("COMMIT;");
      version = 3;
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  }

  if (version < 4) {
    db.exec("BEGIN;");
    try {
      db.exec(MIGRATION_V4_SQL);
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      db.exec("COMMIT;");
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  }
}
