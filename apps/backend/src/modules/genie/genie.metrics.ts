import type { AppEnv } from '../../config/env.js';

export interface GenieMetrics {
  latencyMs: number;
  timeToFirstEventMs: number | null;
  modelSteps: number;
  mcpToolCalls: number;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostUsd: number | null;
  model: string;
  outcome: 'completed' | 'approval_required' | 'failed' | 'interrupted';
  constraintViolations: number;
  errorCategory: string | null;
}

export function estimateCost(env: AppEnv, inputTokens: number | null, outputTokens: number | null): number | null {
  if (env.GENIE_MODEL !== 'gemini-3.5-flash-lite' || inputTokens === null || outputTokens === null) return null;
  return Number(((inputTokens * env.GENIE_INPUT_USD_PER_MILLION + outputTokens * env.GENIE_OUTPUT_USD_PER_MILLION) / 1_000_000).toFixed(8));
}
