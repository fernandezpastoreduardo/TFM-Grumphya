import { calculateEstimatedCostUsd } from "../infrastructure/ai/ai-usage";

export type EvaluatorBenchmarkSample = {
  model: string;
  durationMs: number;
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
};

export type EvaluatorBenchmarkAggregate = {
  samples: number;
  latencyMs: { average: number; p50: number; p95: number };
  tokens: { input: number; cachedInput: number; output: number };
  estimatedCostUsd: number | null;
};

export function summarizeEvaluatorBenchmark(
  samples: readonly EvaluatorBenchmarkSample[],
): EvaluatorBenchmarkAggregate {
  const sortedDurations = samples
    .map(({ durationMs }) => durationMs)
    .sort((left, right) => left - right);
  const latency = {
    average: average(sortedDurations),
    p50: percentile(sortedDurations, 0.5),
    p95: percentile(sortedDurations, 0.95),
  };
  const tokens = samples.reduce(
    (total, sample) => ({
      input: total.input + (sample.inputTokens ?? 0),
      cachedInput: total.cachedInput + (sample.cachedInputTokens ?? 0),
      output: total.output + (sample.outputTokens ?? 0),
    }),
    { input: 0, cachedInput: 0, output: 0 },
  );
  const costs = samples.map((sample) => {
    if (sample.inputTokens === undefined || sample.outputTokens === undefined)
      return null;
    return calculateEstimatedCostUsd(
      sample.model,
      sample.inputTokens,
      sample.outputTokens,
      sample.cachedInputTokens ?? 0,
    );
  });

  return {
    samples: samples.length,
    latencyMs: latency,
    tokens,
    estimatedCostUsd: costs.every((cost) => cost !== null)
      ? roundCost(costs.reduce<number>((total, cost) => total + (cost ?? 0), 0))
      : null,
  };
}

function average(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return round(
    values.reduce((total, value) => total + value, 0) / values.length,
  );
}

function percentile(values: readonly number[], proportion: number): number {
  if (values.length === 0) return 0;
  return values[Math.ceil(values.length * proportion) - 1] ?? 0;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundCost(value: number): number {
  return Math.round(value * 1_000_000_000) / 1_000_000_000;
}
