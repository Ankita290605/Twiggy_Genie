import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Absolute path to the single repository-root `.env` file.
 * Resolved relative to this module so it is identical in `src/` and `dist/`
 * regardless of the process working directory.
 */
export const ROOT_ENV_PATH = path.resolve(__dirname, '../../../../.env');

let loaded = false;

/**
 * Loads the repository-root `.env` file once per process without overriding
 * environment variables already present in `process.env`.
 */
export function loadRootEnv(options?: { force?: boolean }): string {
  if (!loaded || options?.force) {
    dotenv.config({ path: ROOT_ENV_PATH, override: false });
    loaded = true;
  }
  return ROOT_ENV_PATH;
}
