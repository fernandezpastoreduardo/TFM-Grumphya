import { describe, expect, it } from "vitest";
import { createOpenAiApiEndpoints } from "./openai-api-endpoints";

const GLOBAL_API_BASE_URL = "https://api.openai.com/v1";
const EU_API_BASE_URL = "https://eu.api.openai.com/v1";

describe("createOpenAiApiEndpoints", () => {
  it("uses the global API for the existing global project by default", () => {
    expect(createOpenAiApiEndpoints(undefined)).toEqual({
      responses: `${GLOBAL_API_BASE_URL}/responses`,
      embeddings: `${GLOBAL_API_BASE_URL}/embeddings`,
      moderations: `${GLOBAL_API_BASE_URL}/moderations`,
    });
  });

  it("routes every OpenAI workload through EU when explicitly configured", () => {
    expect(createOpenAiApiEndpoints("eu")).toEqual({
      responses: `${EU_API_BASE_URL}/responses`,
      embeddings: `${EU_API_BASE_URL}/embeddings`,
      moderations: `${EU_API_BASE_URL}/moderations`,
    });
  });

  it("rejects unsupported regions instead of falling back", () => {
    expect(() => createOpenAiApiEndpoints("unknown")).toThrow(
      "OPENAI_API_REGION must be 'global' or 'eu'.",
    );
  });
});
