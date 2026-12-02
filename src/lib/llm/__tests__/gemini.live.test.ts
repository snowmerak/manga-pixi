import { describe, expect, it } from "vitest";

import { openDatabase } from "@/lib/db";
import { LlmService } from "@/lib/llm";

describe("Gemini live API integration", () => {
  it("requires GEMINI_API_KEY and verifies/lists Gemini models (0 tokens)", async () => {
    expect(process.env.GEMINI_API_KEY?.trim()).toBeTruthy();

    const db = openDatabase(":memory:");
    try {
      const service = new LlmService(db);
      const verify = await service.verifyProvider("default-gemini");
      expect(verify.ok).toBe(true);
      expect(verify.modelCount).toBeGreaterThan(0);

      const models = await service.listModels("default-gemini");
      expect(models.some((m) => m.id === "gemini-3.8-flash")).toBe(true);
    } finally {
      db.close();
    }
  });

  it("generates a short response with default Gemini provider", async () => {
    const db = openDatabase(":memory:");
    try {
      const service = new LlmService(db);
      const res = await service.generate({
        providerId: "default-gemini",
        request: {
          messages: [{ role: "user", text: "Reply with exactly: OK" }],
          temperature: 0,
          maxOutputTokens: 512,
        },
      });

      expect(res.model).toBe("gemini-3.8-flash");
      expect(res.text.trim().length).toBeGreaterThan(0);
    } finally {
      db.close();
    }
  }, 30_000);
});
