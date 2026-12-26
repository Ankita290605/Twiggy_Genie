import type { Request } from 'express';

/** Logs route templates, never user-controlled URL segments or query strings. */
export function safeRoute(req: Request): string {
  const template = req.route?.path;
  return typeof template === 'string' ? `${req.baseUrl}${template}` : req.baseUrl || '[unmatched]';
}
