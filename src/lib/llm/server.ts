import "server-only";

import { getDb } from "@/lib/db/server";
import { LlmService } from "./service";

let cachedService: LlmService | undefined;

export function getLlmService(): LlmService {
  if (!cachedService) {
    cachedService = new LlmService(getDb());
  }
  return cachedService;
}
