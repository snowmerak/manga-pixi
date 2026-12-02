import "server-only";

import { createPixaiClientFromEnv, PixaiClient } from "./index";

let cachedClient: PixaiClient | undefined;

/**
 * Returns a server-only singleton `PixaiClient` configured from `PIXAI_API_KEY`.
 */
export function getPixaiClient(): PixaiClient {
  if (!cachedClient) {
    cachedClient = createPixaiClientFromEnv();
  }
  return cachedClient;
}
