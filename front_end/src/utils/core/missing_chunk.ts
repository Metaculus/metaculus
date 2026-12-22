import { safeSessionStorage } from "@/utils/core/storage";

const STORAGE_KEY = "missingChunkReloadedVersion";

/**
 * A tab opened before a deploy can request a chunk that the new version no
 * longer has. Reloading the page fixes that. If the chunk is still missing after
 * reloading, the version itself is broken, so each version reloads only once.
 */
export function shouldReloadForMissingChunk(error: Error): boolean {
  if (error.name !== "ChunkLoadError") return false;

  const version = String(process.env.NEXT_DEPLOYMENT_ID);
  if (safeSessionStorage.getItem(STORAGE_KEY) === version) return false;

  safeSessionStorage.setItem(STORAGE_KEY, version);
  // Without working storage we can't tell if we already reloaded
  return safeSessionStorage.getItem(STORAGE_KEY) === version;
}
