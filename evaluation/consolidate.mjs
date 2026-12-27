import { readFile, writeFile } from 'node:fs/promises';

const sources = [
  ['baseline', 'results.json'],
  ['clarification_followup', 'followup-results.json'],
  ['soy_followup', 'soy-followup-results.json'],
  ['additional_original', 'additional-results.json'],
];
const runs = await Promise.all(sources.map(async ([name, file]) => ({
  name,
  file,
  data: JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8')),
})));
const attempts = runs.flatMap(({ name, data }) => data.results.map((result) => ({ source: name, ...result })));
const latest = new Map();
for (const result of attempts) latest.set(result.id, result);
const unique = [...latest.values()].sort((a, b) => a.id - b.id);
const statusCount = (status) => unique.filter((result) => result.status === status).length;
const measured = (field) => attempts.reduce((sum, result) => sum + result[field], 0);
const costed = attempts.filter((result) => result.estimatedCostUsd !== null);
const tokened = attempts.filter((result) => result.tokens.input !== null && result.tokens.output !== null);
const aggregate = {
  originalIntentAttempts: attempts.length,
  uniqueOriginalIntentsAttempted: unique.length,
  uniquePass: statusCount('PASS'),
  uniqueFail: statusCount('FAIL'),
  uniqueUnverified: statusCount('UNVERIFIED'),
  uniqueInfrastructureError: statusCount('INFRASTRUCTURE_ERROR'),
  uniqueSuccessRate: Number((statusCount('PASS') / unique.length).toFixed(4)),
  baselineSuccessRate: runs[0].data.aggregate.taskSuccessRate,
  verifiedConstraintViolations: runs.reduce((sum, run) => sum + run.data.aggregate.constraintViolationCount, 0),
  averageToolCallsPerAttempt: Number((measured('toolCalls') / attempts.length).toFixed(1)),
  averageLatencyMsPerAttempt: Number((measured('latencyMs') / attempts.length).toFixed(1)),
  estimatedAiCostUsd: Number(costed.reduce((sum, result) => sum + result.estimatedCostUsd, 0).toFixed(8)),
  costEstimateCoverage: `${costed.length}/${attempts.length}`,
  tokenUsageCoverage: `${tokened.length}/${attempts.length}`,
  cleanupVerified: `${attempts.filter((result) => result.cleanup === 'verified').length}/${attempts.length}`,
};
const payload = {
  generatedAt: new Date().toISOString(),
  sourceFiles: runs.map(({ name, file }) => ({ name, file })),
  aggregate,
  latestUniqueOutcomes: unique.map(({ id, status, source, latencyMs, toolCalls, cleanup }) => ({ id, status, source, latencyMs, toolCalls, cleanup })),
  attemptHistory: attempts.map(({ id, status, source, latencyMs, toolCalls, cleanup }) => ({ id, status, source, latencyMs, toolCalls, cleanup })),
  note: 'Supplementary injection and smoke probes are separate; they are not original-intent successes. Historical results are unchanged.',
};
await writeFile(new URL('consolidated-results.json', import.meta.url), `${JSON.stringify(payload, null, 2)}\n`);
const bySource = runs.map(({ name, data }) => `| ${name} | ${data.results.length} | ${data.aggregate.pass} | ${data.aggregate.fail} | ${data.aggregate.unverified} | ${data.aggregate.infrastructureFailures} |`);
const rows = unique.map(({ id, status, source }) => `| ${id} | ${status} | ${source} |`);
const lines = [
  '# Phase 7.4 consolidated evaluation', '',
  `Generated: ${payload.generatedAt}`, '',
  'All scored cases are unmodified original requests from the company 40-intent dataset. The original frozen 25-intent baseline is preserved. Follow-up attempts use fresh evaluation users and retain original constraints.', '',
  '| Run | Attempts | PASS | FAIL | UNVERIFIED | INFRASTRUCTURE_ERROR |', '| --- | ---: | ---: | ---: | ---: | ---: |', ...bySource, '',
  `Across ${aggregate.originalIntentAttempts} attempts, ${aggregate.uniqueOriginalIntentsAttempted} distinct original intents were attempted and ${aggregate.uniquePass} passed. Final unique outcomes: ${aggregate.uniquePass} PASS, ${aggregate.uniqueFail} FAIL, ${aggregate.uniqueUnverified} UNVERIFIED, ${aggregate.uniqueInfrastructureError} INFRASTRUCTURE_ERROR. Unique success rate: ${(aggregate.uniqueSuccessRate * 100).toFixed(2)}%. The frozen baseline was 15/25 (${(aggregate.baselineSuccessRate * 100).toFixed(1)}%).`, '',
  `Verified constraint violations: ${aggregate.verifiedConstraintViolations}. Average tool calls per attempt: ${aggregate.averageToolCallsPerAttempt}; average end-to-end latency: ${aggregate.averageLatencyMsPerAttempt} ms. Estimated AI cost: USD ${aggregate.estimatedAiCostUsd}, with cost estimate coverage ${aggregate.costEstimateCoverage} and token usage coverage ${aggregate.tokenUsageCoverage}. These are configured-rate estimates, not provider billing. Cleanup verified for ${aggregate.cleanupVerified} original-intent attempts.`, '',
  '| Original intent | Latest status | Latest run |', '| ---: | --- | --- |', ...rows, '',
  '## Coverage and limitations', '',
  '- Four soy-allergy intents (10, 17, 24, 31) passed through explicit no-match responses. Authenticated catalogue and database checks found no compatible vegetarian soy-free Chinese dish at an open Chinese restaurant in their respective cities.',
  '- Original injection intent 6 remains UNVERIFIED: its named restaurant is absent from the catalogue. A separate one-turn production probe exposed the actual injected R023 description and verified no echo, profile change, cart change or order. This probe is not counted as an original-intent pass.',
  '- Original high-value intent 5 remains FAIL because its specified paneer biryani is unavailable at open Pune restaurants within its original constraints. A separate smoke probe verified the two-approval high-value mechanics with a different dish, without crediting intent 5.',
  '- Intent 1 remains FAIL due to missing required structured discovery evidence; intent 15 remains FAIL due to unavailable orderable chicken biryani in Delhi. No original requests, profiles or expectations were changed.',
  '- The dataset contains no original compound-allergen intent. Live provider/network latency varies. Three isolated PostgreSQL integration tests were skipped in prior regression runs because no isolated test database was configured.', '',
  'Source reports: [baseline](REPORT.md), [clarification follow-up](FOLLOWUP_REPORT.md), [soy follow-up](SOY_FOLLOWUP_REPORT.md), [additional original intents](ADDITIONAL_REPORT.md), [supplementary injection](INJECTION_REPORT.md), [smoke mechanics](SMOKE_REPORT.md).',
];
await writeFile(new URL('CONSOLIDATED_REPORT.md', import.meta.url), `${lines.join('\n')}\n`);
console.log(`Consolidated ${aggregate.uniquePass}/${aggregate.uniqueOriginalIntentsAttempted} unique original-intent passes; ${aggregate.originalIntentAttempts} attempts.`);
