"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type {
  GenerationJobRecord,
  GenerationJobStatus,
} from "@/lib/db/repositories/jobs";
import type { EnqueueJobInput } from "@/lib/jobs/types";

export interface JobToast {
  id: string;
  variant: "info" | "success" | "error";
  title: string;
  message?: string;
  mediaUrl?: string;
  href?: string;
  createdAt: number;
}

export type ProjectCompletionListener = (job: GenerationJobRecord) => void;

interface JobsContextValue {
  jobs: GenerationJobRecord[];
  activeJobs: GenerationJobRecord[];
  toasts: JobToast[];
  browserNotifPermission: NotificationPermission | "unsupported";
  enqueueJob: (input: EnqueueJobInput) => Promise<GenerationJobRecord>;
  pushToast: (toast: Omit<JobToast, "id" | "createdAt">) => void;
  dismissToast: (toastId: string) => void;
  dismissJob: (jobId: string) => Promise<void>;
  clearFinishedJobs: (projectId?: string) => Promise<void>;
  getActiveJobsForTarget: (targetId: string) => GenerationJobRecord[];
  getLatestJobForTarget: (
    targetId: string,
    kind?: GenerationJobRecord["kind"],
  ) => GenerationJobRecord | undefined;
  subscribeProjectCompletion: (
    projectId: string,
    listener: ProjectCompletionListener,
  ) => () => void;
  enableBrowserNotifications: () => Promise<void>;
}

const JobsContext = createContext<JobsContextValue | null>(null);

const POLL_INTERVAL_MS = 1500;

function readSummary(job: GenerationJobRecord): string | undefined {
  const s = job.result?.summary;
  return typeof s === "string" && s.trim() ? s : undefined;
}

function readMediaUrl(job: GenerationJobRecord): string | undefined {
  const url = job.result?.mediaUrl;
  return typeof url === "string" && url.trim() ? url : undefined;
}

export function JobsProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<GenerationJobRecord[]>([]);
  const [toasts, setToasts] = useState<JobToast[]>([]);
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");

  const statusMapRef = useRef<Map<string, GenerationJobStatus>>(new Map());
  const hasSeededRef = useRef(false);
  const projectListenersRef = useRef<
    Map<string, Set<ProjectCompletionListener>>
  >(new Map());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const browserPermRef = useRef<NotificationPermission | "unsupported">(
    "default",
  );

  const dismissToast = useCallback((toastId: string) => {
    const timer = toastTimersRef.current.get(toastId);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(toastId);
    }
    setToasts((prev) => prev.filter((t) => t.id !== toastId));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<JobToast, "id" | "createdAt">) => {
      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      const next: JobToast = { ...toast, id, createdAt: Date.now() };
      setToasts((prev) => [next, ...prev].slice(0, 6));

      if (toast.variant !== "error") {
        const timeoutMs = toast.variant === "info" ? 3500 : 6500;
        const timer = setTimeout(() => {
          toastTimersRef.current.delete(id);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, timeoutMs);
        toastTimersRef.current.set(id, timer);
      }
    },
    [],
  );

  const notifyCompletion = useCallback(
    (job: GenerationJobRecord) => {
      const mediaUrl = readMediaUrl(job);
      const summary = readSummary(job);
      const href = job.projectId ? `/projects/${job.projectId}` : undefined;

      if (job.status === "completed") {
        pushToast({
          variant: "success",
          title: `완료: ${job.title}`,
          message: summary ?? "작업이 완료되었습니다.",
          mediaUrl,
          href,
        });

        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          browserPermRef.current === "granted" &&
          document.hidden
        ) {
          new Notification(`완료: ${job.title}`, {
            body: summary ?? "Manga Pixi 작업이 완료되었습니다.",
          });
        }
      } else if (job.status === "failed") {
        pushToast({
          variant: "error",
          title: `실패: ${job.title}`,
          message: job.errorMessage ?? "작업 처리 중 오류가 발생했습니다.",
          href,
        });

        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          browserPermRef.current === "granted" &&
          document.hidden
        ) {
          new Notification(`실패: ${job.title}`, {
            body: job.errorMessage ?? "작업이 실패했습니다.",
          });
        }
      }

      if (job.projectId) {
        const listeners = projectListenersRef.current.get(job.projectId);
        if (listeners) {
          for (const listener of listeners) {
            listener(job);
          }
        }
      }
    },
    [pushToast],
  );

  const applyServerJobs = useCallback(
    (incoming: GenerationJobRecord[]) => {
      const prevMap = statusMapRef.current;
      const isInitial = !hasSeededRef.current;
      const transitions: GenerationJobRecord[] = [];

      const nextMap = new Map<string, GenerationJobStatus>();
      for (const job of incoming) {
        nextMap.set(job.id, job.status);
        const prevStatus = prevMap.get(job.id);
        const transitionedToTerminal =
          (job.status === "completed" || job.status === "failed") &&
          ((!isInitial && prevStatus === undefined) ||
            prevStatus === "queued" ||
            prevStatus === "running");

        if (transitionedToTerminal) {
          transitions.push(job);
        }
      }

      statusMapRef.current = nextMap;
      hasSeededRef.current = true;
      setJobs(incoming);

      for (const finishedJob of transitions) {
        notifyCompletion(finishedJob);
      }
    },
    [notifyCompletion],
  );

  // Initial fetch on mount + sync browser Notification permission
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/jobs?limit=40", { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((data: { ok: boolean; jobs?: GenerationJobRecord[] }) => {
        if (typeof window !== "undefined") {
          const perm: NotificationPermission | "unsupported" =
            "Notification" in window ? Notification.permission : "unsupported";
          browserPermRef.current = perm;
          setBrowserNotifPermission(perm);
        }
        if (data.ok && Array.isArray(data.jobs)) {
          applyServerJobs(data.jobs);
        }
      })
      .catch(() => {
        // Ignore abort / offline error on mount
      });

    const timersMap = toastTimersRef.current;
    return () => {
      controller.abort();
      for (const timer of timersMap.values()) {
        clearTimeout(timer);
      }
      timersMap.clear();
    };
  }, [applyServerJobs]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === "queued" || j.status === "running"),
    [jobs],
  );

  const hasActiveJobs = activeJobs.length > 0;

  // Poll server while at least one job is queued or running
  useEffect(() => {
    if (!hasActiveJobs) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/jobs?limit=40", {
        cache: "no-store",
        signal: controller.signal,
      })
        .then((res) => res.json())
        .then((data: { ok: boolean; jobs?: GenerationJobRecord[] }) => {
          if (data.ok && Array.isArray(data.jobs)) {
            applyServerJobs(data.jobs);
          }
        })
        .catch(() => {
          // Ignore transient polling error; next tick or user action recovers
        });
    }, POLL_INTERVAL_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [hasActiveJobs, jobs, applyServerJobs]);

  const enqueueJob = useCallback(
    async (input: EnqueueJobInput): Promise<GenerationJobRecord> => {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as {
        ok: boolean;
        job?: GenerationJobRecord;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.job) {
        const message = data.message ?? "비동기 작업 요청에 실패했습니다.";
        pushToast({
          variant: "error",
          title: "작업 요청 실패",
          message,
        });
        throw new Error(message);
      }

      const created = data.job;
      statusMapRef.current.set(created.id, created.status);
      hasSeededRef.current = true;
      setJobs((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);

      pushToast({
        variant: "info",
        title: "백그라운드 생성 시작",
        message: created.title,
      });

      return created;
    },
    [pushToast],
  );

  const dismissJob = useCallback(async (jobId: string) => {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      statusMapRef.current.delete(jobId);
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    }
  }, []);

  const clearFinishedJobs = useCallback(async (projectId?: string) => {
    const res = await fetch("/api/jobs/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(projectId ? { projectId } : {}),
    });
    if (res.ok) {
      setJobs((prev) =>
        prev.filter((j) => {
          const isFinished = j.status === "completed" || j.status === "failed";
          const matchesProject = !projectId || j.projectId === projectId;
          return !(isFinished && matchesProject);
        }),
      );
    }
  }, []);

  const getActiveJobsForTarget = useCallback(
    (targetId: string) =>
      activeJobs.filter((j) => j.targetId === targetId),
    [activeJobs],
  );

  const getLatestJobForTarget = useCallback(
    (targetId: string, kind?: GenerationJobRecord["kind"]) =>
      jobs.find(
        (j) =>
          j.targetId === targetId &&
          (kind === undefined || j.kind === kind),
      ),
    [jobs],
  );

  const subscribeProjectCompletion = useCallback(
    (projectId: string, listener: ProjectCompletionListener) => {
      let set = projectListenersRef.current.get(projectId);
      if (!set) {
        set = new Set();
        projectListenersRef.current.set(projectId, set);
      }
      set.add(listener);

      return () => {
        const current = projectListenersRef.current.get(projectId);
        if (!current) return;
        current.delete(listener);
        if (current.size === 0) {
          projectListenersRef.current.delete(projectId);
        }
      };
    },
    [],
  );

  const enableBrowserNotifications = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      browserPermRef.current = "unsupported";
      setBrowserNotifPermission("unsupported");
      return;
    }
    const result = await Notification.requestPermission();
    browserPermRef.current = result;
    setBrowserNotifPermission(result);
    if (result === "granted") {
      pushToast({
        variant: "success",
        title: "브라우저 알림 활성화됨",
        message: "다른 탭에 있어도 생성 완료 시 알림을 띄웁니다.",
      });
    }
  }, [pushToast]);

  const value = useMemo<JobsContextValue>(
    () => ({
      jobs,
      activeJobs,
      toasts,
      browserNotifPermission,
      enqueueJob,
      pushToast,
      dismissToast,
      dismissJob,
      clearFinishedJobs,
      getActiveJobsForTarget,
      getLatestJobForTarget,
      subscribeProjectCompletion,
      enableBrowserNotifications,
    }),
    [
      jobs,
      activeJobs,
      toasts,
      browserNotifPermission,
      enqueueJob,
      pushToast,
      dismissToast,
      dismissJob,
      clearFinishedJobs,
      getActiveJobsForTarget,
      getLatestJobForTarget,
      subscribeProjectCompletion,
      enableBrowserNotifications,
    ],
  );

  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
}

export function useJobs(): JobsContextValue {
  const ctx = useContext(JobsContext);
  if (!ctx) {
    throw new Error("useJobs must be used inside <JobsProvider>");
  }
  return ctx;
}
