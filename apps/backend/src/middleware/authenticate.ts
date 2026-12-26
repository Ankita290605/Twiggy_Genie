import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors/app-error.js';
import type { TokenService } from '../modules/auth/token.service.js';
import type { PrismaClient } from '@prisma/client';

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2) {
    return null;
  }
  const [scheme, token] = parts;
  if (!scheme || !token || scheme.toLowerCase() !== 'bearer') {
    return null;
  }
  return token;
}

export const WEB_SESSION_COOKIE = 'tg_session';

export function extractWebSession(cookieHeader: string | undefined): string | null {
  const values = cookieHeader?.split(';').map((part) => part.trim()).filter((part) => part.startsWith(`${WEB_SESSION_COOKIE}=`)) ?? [];
  if (values.length !== 1) return null;
  try { return decodeURIComponent(values[0]!.slice(WEB_SESSION_COOKIE.length + 1)) || null; }
  catch { return null; }
}

export function extractRequestToken(req: Request): { token: string; fromCookie: boolean } | null {
  const bearer = extractBearerToken(req.headers.authorization);
  if (bearer) return { token: bearer, fromCookie: false };
  // MCP remains bearer-only for external clients and the server's authenticated MCP client.
  if (req.baseUrl === '/mcp') return null;
  const cookie = extractWebSession(req.headers.cookie);
  return cookie ? { token: cookie, fromCookie: true } : null;
}

export function createAuthenticateMiddleware(tokenService: TokenService, allowedOrigins: string[] = [], prisma?: PrismaClient) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (req.baseUrl !== '/mcp' && extractBearerToken(req.headers.authorization) && extractWebSession(req.headers.cookie)) {
      next(AppError.unauthorized('Use one authentication method per request.', 'MULTIPLE_CREDENTIALS'));
      return;
    }
    const requestToken = extractRequestToken(req);
    if (!requestToken) {
      next(AppError.unauthorized('Missing or malformed Authorization bearer token.'));
      return;
    }

    if (requestToken.fromCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!req.headers.origin || !allowedOrigins.includes(req.headers.origin))) {
      next(AppError.forbidden('Browser request origin is not allowed.', 'ORIGIN_NOT_ALLOWED'));
      return;
    }

    try {
      const payload = tokenService.verifyAccessToken(requestToken.token);
      // A signed token must stop working when its account is deleted or its type changes.
      if (prisma) {
        const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, accountType: true } });
        if (!user || user.accountType !== payload.accountType) throw AppError.unauthorized('Account is no longer available.', 'ACCOUNT_UNAVAILABLE');
      }
      req.auth = {
        userId: payload.sub,
        accountType: payload.accountType,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
