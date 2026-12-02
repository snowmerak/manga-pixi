import "server-only";

import path from "node:path";

import { getDataDir, getDb } from "@/lib/db/server";
import { LocalMediaStore } from "./media-store";

let cachedStore: LocalMediaStore | undefined;

export function getMediaStore(): LocalMediaStore {
  if (!cachedStore) {
    cachedStore = new LocalMediaStore(
      getDb(),
      path.join(getDataDir(), "media"),
    );
  }
  return cachedStore;
}
