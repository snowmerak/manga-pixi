import { describe, expect, it } from "vitest";

import {
  createPixaiClientFromEnv,
  PIXAI_MODELS,
  PixaiApiError,
  PixaiClient,
} from "@/lib/pixai";

describe("PixaiClient live API integration", () => {
  it("requires PIXAI_API_KEY in environment and verifies credentials (0 credits)", async () => {
    expect(process.env.PIXAI_API_KEY?.trim()).toBeTruthy();

    const client = createPixaiClientFromEnv();
    const result = await client.verifyCredentials();
    expect(result).toEqual({ authenticated: true });
  });

  it("rejects an invalid API key with HTTP 401", async () => {
    const badClient = new PixaiClient({ apiKey: "invalid-pixai-api-key" });

    await expect(badClient.verifyCredentials()).rejects.toSatisfy(
      (err: unknown) => err instanceof PixaiApiError && err.status === 401,
    );
  });

  it("fetches Tsubaki.3 model version metadata", async () => {
    const client = createPixaiClientFromEnv();
    const version = await client.getModelVersion(PIXAI_MODELS.TSUBAKI_3);

    expect(version.id).toBe(PIXAI_MODELS.TSUBAKI_3);
    expect(version.modelTitle).toBe("Tsubaki.3");
    expect(version.status).toBe("available");
  });

  it("fetches Tsubaki.3 size configuration ranges and presets", async () => {
    const client = createPixaiClientFromEnv();
    const sizeConfig = await client.getModelSizeConfig(PIXAI_MODELS.TSUBAKI_3);

    expect(sizeConfig.ranges.length).toBeGreaterThan(0);
    expect(sizeConfig.ranges[0]?.presets.length).toBeGreaterThan(0);
  });

  it("searches base models from the PixAI Model Market", async () => {
    const client = createPixaiClientFromEnv();
    const res = await client.searchModels({ usageType: "MODEL", size: 3 });

    expect(res.data.length).toBeGreaterThan(0);
    expect(typeof res.hasMore).toBe("boolean");
  });

  it("lists Korean color palette presets", async () => {
    const client = createPixaiClientFromEnv();
    const res = await client.listColorPalettePresets({ lang: "ko" });

    expect(res.palettes.length).toBeGreaterThan(0);
  });

  it.runIf(process.env.PIXAI_RUN_GENERATION_TEST === "1")(
    "generates an image end-to-end when PIXAI_RUN_GENERATION_TEST=1",
    async () => {
      const client = createPixaiClientFromEnv();
      const task = await client.generateImage(
        {
          modelVersionId: PIXAI_MODELS.TSUBAKI_3,
          prompt: "1girl, simple anime sketch portrait, white background",
          aspectRatio: "1:1",
          promptHelper: "disable",
        },
        { intervalMs: 2000, timeoutMs: 120_000 },
      );

      console.info("Live generation result:", {
        taskId: task.id,
        status: task.status,
        paidQuota: task.paidQuota,
        mediaUrlsCount: task.outputs?.mediaUrls?.filter(Boolean).length ?? 0,
        mediaIds: task.outputs?.mediaIds,
      });

      expect(task.status).toBe("completed");
      expect(task.outputs?.mediaUrls?.filter(Boolean).length).toBeGreaterThan(0);
    },
    130_000,
  );
});
