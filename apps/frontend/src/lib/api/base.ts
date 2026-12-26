/** Public API origin for separately hosted frontends; defaults to the Vite/same-origin proxy. */
export function apiUrl(path: string): string {
  const configured = import.meta.env.VITE_API_ORIGIN?.trim();
  if (!configured) return `/api${path}`;
  const origin = new URL(configured);
  if (configured !== origin.origin || !['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('VITE_API_ORIGIN must be an http(s) origin without a path or credentials.');
  }
  return `${origin.origin}/api${path}`;
}
