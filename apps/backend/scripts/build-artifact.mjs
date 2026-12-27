import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(backend, '../..');
const output = resolve(backend, 'dist');
const source = resolve(backend, 'src/modules/genie/genie.service.ts');
const compiled = resolve(output, 'modules/genie/genie.service.js');
const server = resolve(output, 'server.js');
const marker = 'explicitMenuRequest(requested)';
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function revision() {
  try {
    return execFileSync('git', ['-c', `safe.directory=${repository.replaceAll('\\', '/')}`, 'rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.env.RENDER_GIT_COMMIT ?? 'unavailable';
  }
}

if (process.argv[2] === 'clean') {
  // The only recursive deletion target is this package's generated output.
  if (relative(backend, output) !== 'dist' || dirname(output) !== backend) throw new Error('Unsafe build output path.');
  if (existsSync(output)) rmSync(output, { recursive: true, force: true });
} else if (process.argv[2] === 'verify') {
  if (!existsSync(server) || !existsSync(compiled)) throw new Error('Backend compiler output is incomplete.');
  const sourceCode = readFileSync(source);
  const compiledCode = readFileSync(compiled);
  const sourceHasMenuRoute = sourceCode.includes(marker);
  const compiledHasMenuRoute = compiledCode.includes(marker);
  if (sourceHasMenuRoute && !compiledHasMenuRoute) throw new Error('Compiled Genie service is missing the source menu route.');
  mkdirSync(output, { recursive: true });
  writeFileSync(resolve(output, 'build-info.json'), JSON.stringify({
    commit: revision(),
    sourceGenieSha256: sha256(sourceCode),
    compiledGenieSha256: sha256(compiledCode),
    explicitMenuRoutePresent: compiledHasMenuRoute,
  }));
  console.log('Backend artifact identity written.');
} else {
  throw new Error('Expected clean or verify.');
}
