import { describe, expect, it } from "vitest";
import { summarizeEvaluatorBenchmark } from "./evaluator-benchmark-metrics";

describe("evaluator benchmark metrics", () => {
  it("summarizes latency, tokens, and regional model costs", () => {
    expect(
      summarizeEvaluatorBenchmark([
        {
          model: "gpt-6-luna",
          durationMs: 120,
          inputTokens: 1_000,
          cachedInputTokens: 500,
          outputTokens: 100,
        },
        {
          model: "gpt-6-luna",
          durationMs: 80,
          inputTokens: 1_000,
          outputTokens: 200,
        },
      ]),
    ).toEqual({
      samples: 2,
      latencyMs: { average: 100, p50: 80, p95: 120 },
      tokens: { input: 2_000, cachedInput: 500, output: 300 },
      estimatedCostUsd: 0.0003355,
    });
  });

  it("marks cost unknown when usage or model pricing is unavailable", () => {
    expect(
      summarizeEvaluatorBenchmark([
        {
          model: "unknown-model",
          durationMs: 20,
          inputTokens: 2,
          outputTokens: 1,
        },
      ]).estimatedCostUsd,
    ).toBeNull();
  });
});
