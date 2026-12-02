"use client";

import { useCallback, useEffect, useState } from "react";

import type { PublicLlmProvider } from "@/lib/db/repositories/providers";
import {
  LLM_PROVIDER_KINDS,
  type LlmModelInfo,
  type LlmProviderKind,
} from "@/lib/llm/types";

const BASE_URL_DEFAULTS: Record<LlmProviderKind, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  "openai-compatible": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
};

const MODEL_DEFAULTS: Record<LlmProviderKind, string> = {
  gemini: "gemini-3.8-flash",
  "openai-compatible": "gpt-4.1",
  anthropic: "claude-sonnet-4-5",
};

interface ProviderActionStatus {
  kind: "success" | "error";
  message: string;
}

export function LlmSettingsPanel() {
  const [providers, setProviders] = useState<PublicLlmProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusById, setStatusById] = useState<Record<string, ProviderActionStatus>>({});

  // Add provider form state
  const [name, setName] = useState("");
  const [kind, setKind] = useState<LlmProviderKind>("openai-compatible");
  const [baseUrl, setBaseUrl] = useState(BASE_URL_DEFAULTS["openai-compatible"]);
  const [apiKeyEnv, setApiKeyEnv] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [defaultModel, setDefaultModel] = useState(MODEL_DEFAULTS["openai-compatible"]);
  const [isDefault, setIsDefault] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadProviders = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch("/api/llm/providers", { cache: "no-store", signal });
    const data = (await res.json()) as {
      ok: boolean;
      providers?: PublicLlmProvider[];
      message?: string;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.message ?? "프로바이더 목록을 불러오지 못했습니다.");
    }
    return data.providers ?? [];
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadProviders(controller.signal)
      .then((list) => {
        setProviders(list);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [loadProviders]);

  async function refreshList() {
    const list = await loadProviders();
    setProviders(list);
  }

  function setStatus(id: string, status: ProviderActionStatus) {
    setStatusById((prev) => ({ ...prev, [id]: status }));
  }

  async function handleRefreshModels(providerId: string) {
    setBusyId(providerId);
    try {
      const res = await fetch(
        `/api/llm/providers/${encodeURIComponent(providerId)}/models`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as {
        ok: boolean;
        models?: LlmModelInfo[];
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setStatus(providerId, {
          kind: "error",
          message: data.message ?? "모델 목록 조회 실패",
        });
        return;
      }
      await refreshList();
      setStatus(providerId, {
        kind: "success",
        message: `${data.models?.length ?? 0}개 모델을 불러왔습니다.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSelectModel(providerId: string, modelId: string) {
    setBusyId(providerId);
    try {
      const res = await fetch(`/api/llm/providers/${encodeURIComponent(providerId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultModel: modelId }),
      });
      const data = (await res.json()) as { ok: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setStatus(providerId, {
          kind: "error",
          message: data.message ?? "기본 모델 변경 실패",
        });
        return;
      }
      await refreshList();
      setStatus(providerId, {
        kind: "success",
        message: `기본 모델을 "${modelId}"(으)로 변경했습니다.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSetDefaultProvider(providerId: string) {
    setBusyId(providerId);
    try {
      const res = await fetch(`/api/llm/providers/${encodeURIComponent(providerId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      });
      const data = (await res.json()) as { ok: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setStatus(providerId, {
          kind: "error",
          message: data.message ?? "기본 프로바이더 변경 실패",
        });
        return;
      }
      await refreshList();
      setStatus(providerId, {
        kind: "success",
        message: "기본 LLM 프로바이더로 지정되었습니다.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestProvider(providerId: string, runPrompt: boolean) {
    setBusyId(providerId);
    try {
      const res = await fetch(
        `/api/llm/providers/${encodeURIComponent(providerId)}/test`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ runPrompt }),
        },
      );
      const data = (await res.json()) as {
        ok: boolean;
        modelCount?: number;
        sample?: { model: string; text: string };
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setStatus(providerId, {
          kind: "error",
          message: data.message ?? "연결 테스트 실패",
        });
        return;
      }
      setStatus(providerId, {
        kind: "success",
        message: runPrompt
          ? `생성 확인 성공 (${data.sample?.model}): "${data.sample?.text}"`
          : `인증 확인 성공 (사용 가능 모델 ${data.modelCount ?? 0}개)`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteProvider(providerId: string) {
    setBusyId(providerId);
    try {
      const res = await fetch(`/api/llm/providers/${encodeURIComponent(providerId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await refreshList();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateProvider(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/llm/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          kind,
          baseUrl,
          apiKeyEnv: apiKeyEnv.trim() || null,
          apiKey: apiKey.trim() || null,
          defaultModel,
          isDefault,
        }),
      });
      const data = (await res.json()) as { ok: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setFormError(data.message ?? "프로바이더 등록 실패");
        return;
      }

      setName("");
      setApiKeyEnv("");
      setApiKey("");
      setIsDefault(false);
      await refreshList();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "요청 실패");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          등록된 LLM 프로바이더
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          배경/인물 서술, 컷씬 구성, 상세 프롬프트 조립에 사용할 LLM 프로바이더와 모델을
          선택합니다. 기본으로 <code className="font-mono">GEMINI_API_KEY</code>를 사용하는
          Google Gemini가 등록되어 있습니다.
        </p>

        {loading ? (
          <p className="mt-4 text-sm text-zinc-500">불러오는 중...</p>
        ) : (
          <div className="mt-4 space-y-4">
            {providers.map((provider) => {
              const isBusy = busyId === provider.id;
              const status = statusById[provider.id];
              const modelOptions = provider.models.some(
                (m) => m.id === provider.defaultModel,
              )
                ? provider.models
                : [
                    { id: provider.defaultModel, displayName: provider.defaultModel },
                    ...provider.models,
                  ];

              return (
                <div
                  key={provider.id}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {provider.name}
                        </h3>
                        <span className="rounded bg-zinc-200 px-2 py-0.5 font-mono text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                          {provider.kind}
                        </span>
                        {provider.isDefault ? (
                          <span className="rounded bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            기본 프로바이더
                          </span>
                        ) : null}
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-xs ${
                            provider.hasApiKey
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}
                        >
                          {provider.hasApiKey
                            ? `Key: ${provider.apiKeyHint}`
                            : "Key 미설정"}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-xs text-zinc-500">
                        {provider.baseUrl}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!provider.isDefault ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetDefaultProvider(provider.id)}
                          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          기본으로 지정
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRefreshModels(provider.id)}
                        className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        모델 목록 새로고침
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTestProvider(provider.id, false)}
                        className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        연결 확인
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTestProvider(provider.id, true)}
                        className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        테스트 응답 확인
                      </button>
                      {providers.length > 1 ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteProvider(provider.id)}
                          className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          삭제
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <label
                      htmlFor={`model-${provider.id}`}
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
                    >
                      선택된 모델
                    </label>
                    <select
                      id={`model-${provider.id}`}
                      value={provider.defaultModel}
                      disabled={isBusy}
                      onChange={(e) => void handleSelectModel(provider.id, e.target.value)}
                      className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    >
                      {modelOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.displayName === m.id ? m.id : `${m.displayName} (${m.id})`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {status ? (
                    <p
                      className={`mt-2 text-xs ${
                        status.kind === "success"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {status.message}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          새 LLM 프로바이더 추가
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          OpenAI 호환(OpenAI, OpenRouter, Ollama 등), Anthropic, 또는 추가 Gemini 엔드포인트를
          등록할 수 있습니다.
        </p>

        <form onSubmit={handleCreateProvider} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="provider-name"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                이름
              </label>
              <input
                id="provider-name"
                type="text"
                placeholder="예: OpenAI / Local Ollama"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="provider-kind"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                종류
              </label>
              <select
                id="provider-kind"
                value={kind}
                onChange={(e) => {
                  const nextKind = e.target.value as LlmProviderKind;
                  setKind(nextKind);
                  setBaseUrl(BASE_URL_DEFAULTS[nextKind]);
                  setDefaultModel(MODEL_DEFAULTS[nextKind]);
                }}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              >
                {LLM_PROVIDER_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="provider-baseurl"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                Base URL
              </label>
              <input
                id="provider-baseurl"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="provider-model"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                기본 모델 ID
              </label>
              <input
                id="provider-model"
                type="text"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="provider-env"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                API Key 환경 변수명 (권장)
              </label>
              <input
                id="provider-env"
                type="text"
                placeholder="예: OPENAI_API_KEY"
                value={apiKeyEnv}
                onChange={(e) => setApiKeyEnv(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="provider-key"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                또는 직접 API Key 입력 (로컬 DB 저장)
              </label>
              <input
                id="provider-key"
                type="password"
                placeholder="환경 변수 대신 저장할 경우 입력"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="rounded border-zinc-300"
            />
            등록과 동시에 기본 프로바이더로 설정
          </label>

          {formError ? (
            <p className="text-sm text-red-600 dark:text-red-400">{formError}</p>
          ) : null}

          <button
            type="submit"
            disabled={submitting || !name.trim() || !defaultModel.trim()}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {submitting ? "등록 중..." : "프로바이더 등록"}
          </button>
        </form>
      </section>
    </div>
  );
}
