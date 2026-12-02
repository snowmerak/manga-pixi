import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { LlmModelInfo, LlmProviderKind } from "@/lib/llm/types";

export interface LlmProviderRow {
  id: string;
  name: string;
  kind: LlmProviderKind;
  base_url: string;
  api_key_env: string | null;
  api_key: string | null;
  default_model: string;
  models_json: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

export interface LlmProviderRecord {
  id: string;
  name: string;
  kind: LlmProviderKind;
  baseUrl: string;
  apiKeyEnv: string | null;
  apiKey: string | null;
  defaultModel: string;
  models: LlmModelInfo[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicLlmProvider {
  id: string;
  name: string;
  kind: LlmProviderKind;
  baseUrl: string;
  apiKeyEnv: string | null;
  hasApiKey: boolean;
  apiKeySource: "env" | "stored" | "none";
  apiKeyHint: string | null;
  defaultModel: string;
  models: LlmModelInfo[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProviderInput {
  id?: string;
  name: string;
  kind: LlmProviderKind;
  baseUrl: string;
  apiKeyEnv?: string | null;
  apiKey?: string | null;
  defaultModel: string;
  models?: LlmModelInfo[];
  isDefault?: boolean;
}

export interface UpdateProviderInput {
  name?: string;
  kind?: LlmProviderKind;
  baseUrl?: string;
  apiKeyEnv?: string | null;
  apiKey?: string | null;
  defaultModel?: string;
  models?: LlmModelInfo[];
  isDefault?: boolean;
}

function parseModelsJson(raw: string): LlmModelInfo[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LlmModelInfo[]) : [];
  } catch {
    return [];
  }
}

function mapProviderRow(row: LlmProviderRow): LlmProviderRecord {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    baseUrl: row.base_url,
    apiKeyEnv: row.api_key_env,
    apiKey: row.api_key,
    defaultModel: row.default_model,
    models: parseModelsJson(row.models_json),
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 4) {
    return "****";
  }
  return `...${trimmed.slice(-4)}`;
}

/**
 * Strips raw secret values from a provider record before returning over HTTP.
 */
export function toPublicProvider(record: LlmProviderRecord): PublicLlmProvider {
  const envName = record.apiKeyEnv?.trim() || null;
  const envVal = envName ? process.env[envName]?.trim() : undefined;
  const storedVal = record.apiKey?.trim() || undefined;

  let apiKeySource: "env" | "stored" | "none" = "none";
  let hasApiKey = false;
  let apiKeyHint: string | null = null;

  if (envVal) {
    apiKeySource = "env";
    hasApiKey = true;
    apiKeyHint = `${envName} (env)`;
  } else if (storedVal) {
    apiKeySource = "stored";
    hasApiKey = true;
    apiKeyHint = maskSecret(storedVal);
  }

  return {
    id: record.id,
    name: record.name,
    kind: record.kind,
    baseUrl: record.baseUrl,
    apiKeyEnv: envName,
    hasApiKey,
    apiKeySource,
    apiKeyHint,
    defaultModel: record.defaultModel,
    models: record.models,
    isDefault: record.isDefault,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function listProviders(db: DatabaseSync): LlmProviderRecord[] {
  const rows = db
    .prepare("SELECT * FROM llm_providers ORDER BY is_default DESC, created_at ASC")
    .all() as unknown as LlmProviderRow[];
  return rows.map(mapProviderRow);
}

export function getProviderById(
  db: DatabaseSync,
  id: string,
): LlmProviderRecord | null {
  const row = db
    .prepare("SELECT * FROM llm_providers WHERE id = ?")
    .get(id) as unknown as LlmProviderRow | undefined;
  return row ? mapProviderRow(row) : null;
}

export function getDefaultProvider(db: DatabaseSync): LlmProviderRecord | null {
  const row = db
    .prepare("SELECT * FROM llm_providers ORDER BY is_default DESC, created_at ASC LIMIT 1")
    .get() as unknown as LlmProviderRow | undefined;
  return row ? mapProviderRow(row) : null;
}

export function createProvider(
  db: DatabaseSync,
  input: CreateProviderInput,
): LlmProviderRecord {
  const id = input.id?.trim() || crypto.randomUUID();
  const now = new Date().toISOString();
  const models = input.models?.length
    ? input.models
    : [{ id: input.defaultModel, displayName: input.defaultModel }];
  const makeDefault = Boolean(input.isDefault);

  db.exec("BEGIN;");
  try {
    if (makeDefault) {
      db.prepare("UPDATE llm_providers SET is_default = 0").run();
    }

    db.prepare(
      `INSERT INTO llm_providers (
        id, name, kind, base_url, api_key_env, api_key, default_model, models_json, is_default, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.name.trim(),
      input.kind,
      input.baseUrl.trim().replace(/\/+$/, ""),
      input.apiKeyEnv?.trim() || null,
      input.apiKey?.trim() || null,
      input.defaultModel.trim(),
      JSON.stringify(models),
      makeDefault ? 1 : 0,
      now,
      now,
    );

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }

  return getProviderById(db, id)!;
}

export function updateProvider(
  db: DatabaseSync,
  id: string,
  patch: UpdateProviderInput,
): LlmProviderRecord | null {
  const existing = getProviderById(db, id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  const nextKind = patch.kind ?? existing.kind;
  const nextBaseUrl =
    patch.baseUrl !== undefined
      ? patch.baseUrl.trim().replace(/\/+$/, "")
      : existing.baseUrl;
  const nextApiKeyEnv =
    patch.apiKeyEnv !== undefined
      ? patch.apiKeyEnv?.trim() || null
      : existing.apiKeyEnv;
  const nextApiKey =
    patch.apiKey !== undefined
      ? patch.apiKey?.trim() || null
      : existing.apiKey;
  const nextDefaultModel =
    patch.defaultModel !== undefined
      ? patch.defaultModel.trim()
      : existing.defaultModel;
  const nextModels = patch.models !== undefined ? patch.models : existing.models;
  const nextIsDefault =
    patch.isDefault !== undefined ? patch.isDefault : existing.isDefault;

  db.exec("BEGIN;");
  try {
    if (patch.isDefault === true) {
      db.prepare("UPDATE llm_providers SET is_default = 0 WHERE id != ?").run(id);
    }

    db.prepare(
      `UPDATE llm_providers
       SET name = ?, kind = ?, base_url = ?, api_key_env = ?, api_key = ?,
           default_model = ?, models_json = ?, is_default = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      nextName,
      nextKind,
      nextBaseUrl,
      nextApiKeyEnv,
      nextApiKey,
      nextDefaultModel,
      JSON.stringify(nextModels),
      nextIsDefault ? 1 : 0,
      now,
      id,
    );

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }

  return getProviderById(db, id);
}

export function updateProviderModels(
  db: DatabaseSync,
  id: string,
  models: LlmModelInfo[],
): LlmProviderRecord | null {
  return updateProvider(db, id, { models });
}

export function deleteProvider(db: DatabaseSync, id: string): boolean {
  const existing = getProviderById(db, id);
  if (!existing) {
    return false;
  }

  db.exec("BEGIN;");
  try {
    const res = db.prepare("DELETE FROM llm_providers WHERE id = ?").run(id);
    if (existing.isDefault) {
      const next = db
        .prepare("SELECT id FROM llm_providers ORDER BY created_at ASC LIMIT 1")
        .get() as { id: string } | undefined;
      if (next) {
        db.prepare("UPDATE llm_providers SET is_default = 1 WHERE id = ?").run(
          next.id,
        );
      }
    }
    db.exec("COMMIT;");
    return Number(res.changes) > 0;
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}
