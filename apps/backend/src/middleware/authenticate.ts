import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors/app-error.js';
import type { TokenService } from '../modules/auth/token.service.js';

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

export function createAuthenticateMiddleware(tokenService: TokenService) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      next(AppError.unauthorized('Missing or malformed Authorization bearer token.'));
      return;
    }

    try {
      const payload = tokenService.verifyAccessToken(token);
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
