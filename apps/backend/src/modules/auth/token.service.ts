import crypto from 'node:crypto';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { ACCOUNT_TYPES, type AccountType } from '../../shared/constants/domain.js';
import { AppError } from '../../shared/errors/app-error.js';

const JWT_ALGORITHM = 'HS256' as const;

export interface TokenServiceConfig {
  secret: string;
  expiresIn: string;
  issuer: string;
  audience: string;
}

export interface AccessTokenSubject {
  userId: string;
  accountType: AccountType;
}

export interface VerifiedAccessToken {
  sub: string;
  accountType: AccountType;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

function isAccountType(value: unknown): value is AccountType {
  return typeof value === 'string' && (ACCOUNT_TYPES as readonly string[]).includes(value);
}

/**
 * Shared JWT signing and verification service reused by REST auth middleware,
 * the evaluation token endpoint, and the future MCP Streamable HTTP endpoint.
 */
export class TokenService {
  constructor(private readonly config: TokenServiceConfig) {
    if (!config.secret || config.secret.length < 32) {
      throw new Error('TokenService secret must be at least 32 characters long.');
    }
  }

  signAccessToken(subject: AccessTokenSubject): string {
    const signOptions: SignOptions = {
      algorithm: JWT_ALGORITHM,
      expiresIn: this.config.expiresIn as SignOptions['expiresIn'],
      issuer: this.config.issuer,
      audience: this.config.audience,
      subject: subject.userId,
      jwtid: crypto.randomUUID(),
    };

    return jwt.sign({ accountType: subject.accountType }, this.config.secret, signOptions);
  }

  verifyAccessToken(token: string): VerifiedAccessToken {
    let decoded: string | JwtPayload;

    try {
      decoded = jwt.verify(token, this.config.secret, {
        algorithms: [JWT_ALGORITHM],
        issuer: this.config.issuer,
        audience: this.config.audience,
      });
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw AppError.unauthorized('Access token has expired.', 'TOKEN_EXPIRED');
      }
      throw AppError.unauthorized('Invalid access token.', 'INVALID_TOKEN');
    }

    if (typeof decoded !== 'object' || decoded === null) {
      throw AppError.unauthorized('Invalid access token payload.', 'INVALID_TOKEN');
    }

    const { sub, accountType, iss, aud, iat, exp, jti } = decoded as JwtPayload & {
      accountType?: unknown;
    };

    if (
      typeof sub !== 'string' ||
      sub.length === 0 ||
      !isAccountType(accountType) ||
      typeof iss !== 'string' ||
      typeof aud !== 'string' ||
      typeof iat !== 'number' ||
      typeof exp !== 'number' ||
      typeof jti !== 'string'
    ) {
      throw AppError.unauthorized('Invalid access token claims.', 'INVALID_TOKEN');
    }

    return { sub, accountType, iss, aud, iat, exp, jti };
  }
}
