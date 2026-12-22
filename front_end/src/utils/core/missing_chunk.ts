import { safeSessionStorage } from "@/utils/core/storage";

const STORAGE_KEY = "missingChunkReloadedVersion";

export function isMissingChunkError(error: unknown): error is Error {
  return error instanceof Error && error.name === "ChunkLoadError";
}

/**
 * For error pages, where the content is already gone and there's nothing left to
 * save. If the chunk is still missing after reloading, the version itself is
 * broken, so each version reloads only once.
 */
export function shouldReloadForMissingChunk(error: Error): boolean {
  if (!isMissingChunkError(error)) return false;

  const version = String(process.env.NEXT_DEPLOYMENT_ID);
  if (safeSessionStorage.getItem(STORAGE_KEY) === version) return false;

  safeSessionStorage.setItem(STORAGE_KEY, version);
  // Without working storage we can't tell if we already reloaded
  return safeSessionStorage.getItem(STORAGE_KEY) === version;
}
