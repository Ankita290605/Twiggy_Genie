import { rateLimit } from 'express-rate-limit';
import { sendError } from '../shared/utils/response.js';

export interface RateLimitConfig {
  windowMs: number;
  max: number;
  enabled?: boolean;
  /**
   * When trustProxy is false, direct clients are keyed strictly by socket IP.
   * Disable express-rate-limit's X-Forwarded-For warning in that mode so spoofed
   * headers from direct clients neither throw nor spam logs.
   */
  trustProxyEnabled?: boolean;
}

export function createRateLimiter(config: RateLimitConfig, message: string) {
  return rateLimit({
    windowMs: config.windowMs,
    limit: config.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    validate:
      config.trustProxyEnabled === true
        ? true
        : { xForwardedForHeader: false },
    skip: () => config.enabled === false,
    handler: (_req, res) => {
      sendError(res, 429, 'TOO_MANY_REQUESTS', message);
    },
  });
}
