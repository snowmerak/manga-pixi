import "server-only";

import { getDb } from "@/lib/db/server";
import { getLlmService } from "@/lib/llm/server";
import { getPixaiClient } from "@/lib/pixai/server";
import { getMediaStore } from "@/lib/storage/server";
import { GenerationJobRunner } from "./runner";

const globalForJobs = globalThis as typeof globalThis & {
  __mangaPixiJobRunner?: GenerationJobRunner;
};

/**
 * Returns a process-wide singleton `GenerationJobRunner` preserved across HMR reloads.
 */
export function getJobRunner(): GenerationJobRunner {
  if (!globalForJobs.__mangaPixiJobRunner) {
    globalForJobs.__mangaPixiJobRunner = new GenerationJobRunner({
      db: getDb(),
      mediaStore: getMediaStore(),
      llmService: getLlmService(),
      pixaiClientFactory: getPixaiClient,
    });
  }
  return globalForJobs.__mangaPixiJobRunner;
}
