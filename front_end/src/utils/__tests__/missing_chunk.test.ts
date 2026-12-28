import { shouldReloadForMissingChunk } from "@/utils/core/missing_chunk";

const originalVersion = process.env.NEXT_DEPLOYMENT_ID;

const chunkError = () =>
  Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" });

describe("shouldReloadForMissingChunk", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    process.env.NEXT_DEPLOYMENT_ID = "version-a";
  });

  afterAll(() => {
    if (originalVersion === undefined) delete process.env.NEXT_DEPLOYMENT_ID;
    else process.env.NEXT_DEPLOYMENT_ID = originalVersion;
  });

  it("reloads only once per version", () => {
    expect(shouldReloadForMissingChunk(chunkError())).toBe(true);
    expect(shouldReloadForMissingChunk(chunkError())).toBe(false);
  });

  it("reloads again on a newer version", () => {
    expect(shouldReloadForMissingChunk(chunkError())).toBe(true);
    process.env.NEXT_DEPLOYMENT_ID = "version-b";
    expect(shouldReloadForMissingChunk(chunkError())).toBe(true);
  });

  it("ignores other errors", () => {
    expect(shouldReloadForMissingChunk(new Error("boom"))).toBe(false);
  });
});
