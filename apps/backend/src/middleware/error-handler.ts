import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../shared/errors/app-error.js';
import { sendError } from '../shared/utils/response.js';
import { safeRoute } from './safe-route.js';

function isMalformedJsonError(err: unknown): err is SyntaxError & { status?: number } {
  return (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: number }).status === 400
  );
}

function isPayloadTooLargeError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  const type = 'type' in err ? (err as { type?: unknown }).type : undefined;
  const status = 'status' in err ? (err as { status?: unknown }).status : undefined;
  const statusCode =
    'statusCode' in err ? (err as { statusCode?: unknown }).statusCode : undefined;
  return type === 'entity.too.large' || status === 413 || statusCode === 413;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    return;
  }

  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error('Non-operational application error', {
        requestId: req.requestId,
        code: err.code,
        path: safeRoute(req),
      });
    }
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    sendError(res, 400, 'VALIDATION_ERROR', 'Validation failed.', details);
    return;
  }

  if (isPayloadTooLargeError(err)) {
    sendError(
      res,
      413,
      'PAYLOAD_TOO_LARGE',
      'Request payload exceeds the maximum allowed size.',
    );
    return;
  }

  if (isMalformedJsonError(err)) {
    sendError(res, 400, 'INVALID_JSON', 'Malformed JSON request body.');
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      sendError(res, 409, 'CONFLICT', 'A record with this unique value already exists.');
      return;
    }
    if (err.code === 'P2025') {
      sendError(res, 404, 'NOT_FOUND', 'Requested record was not found.');
      return;
    }
    logger.error('Database request error', {
      requestId: req.requestId,
      code: err.code,
      path: safeRoute(req),
    });
    sendError(res, 500, 'DATABASE_ERROR', 'A database error occurred.');
    return;
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    logger.error('Database initialization error', {
      requestId: req.requestId,
      errorCode: err.errorCode,
      path: safeRoute(req),
    });
    sendError(res, 503, 'DATABASE_UNAVAILABLE', 'Database is currently unavailable.');
    return;
  }

  logger.error('Unhandled request error', {
    requestId: req.requestId,
    method: req.method,
    path: safeRoute(req),
    errorName: err instanceof Error ? err.name : 'UnknownError',
  });
  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
}

export function notFoundHandler(req: Request, res: Response): void {
  sendError(res, 404, 'NOT_FOUND', 'Route not found.');
}
