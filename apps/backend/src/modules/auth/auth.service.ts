import bcrypt from 'bcrypt';
import { Prisma, type PrismaClient, type User } from '@prisma/client';
import type { AccountType } from '../../shared/constants/domain.js';
import { AppError } from '../../shared/errors/app-error.js';
import { normalizeEmail } from '../../shared/utils/domain.js';
import { toSafeProfile, type SafeUserProfile } from '../profile/profile.mapper.js';
import type { LoginInput, SignupInput } from './auth.schemas.js';
import type { TokenService } from './token.service.js';

/**
 * Non-bcrypt sentinel stored in users.password_hash for evaluation-only accounts.
 * Combined with the accountType === 'eval' check in login() and a PostgreSQL CHECK
 * constraint, evaluation accounts can never authenticate through /api/auth/login.
 */
export const EVAL_DISABLED_PASSWORD_HASH = '!disabled:eval';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  accountType: AccountType;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResult {
  token: string;
  user: SafeUser;
  profile: SafeUserProfile;
}

export interface MeResult {
  user: SafeUser;
  profile: SafeUserProfile;
}

function toSafeUser(user: User): SafeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    accountType: user.accountType,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export class AuthService {
  private dummyPasswordHashPromise: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly tokenService: TokenService,
    private readonly bcryptSaltRounds: number,
  ) {}

  private getDummyPasswordHash(): Promise<string> {
    if (!this.dummyPasswordHashPromise) {
      this.dummyPasswordHashPromise = bcrypt.hash(
        'twiggy-genie-timing-mitigation-placeholder',
        this.bcryptSaltRounds,
      );
    }
    return this.dummyPasswordHashPromise;
  }

  /**
   * Pre-computes the dummy bcrypt hash during server startup so missing/eval
   * login attempts do not incur extra cold-start hashing latency.
   */
  async warmUp(): Promise<void> {
    await this.getDummyPasswordHash();
  }

  async signup(input: SignupInput): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const passwordHash = await bcrypt.hash(input.password, this.bcryptSaltRounds);

    try {
      const created = await this.prisma.user.create({
        data: {
          name: input.name,
          email,
          passwordHash,
          accountType: 'standard',
          profile: {
            create: {
              deliveryAddress: null,
              city: null,
              latitude: null,
              longitude: null,
              locationSource: null,
              diet: 'veg',
              allergens: [],
              defaultBudget: null,
            },
          },
        },
        include: {
          profile: true,
        },
      });

      if (!created.profile) {
        throw AppError.serviceUnavailable('Failed to initialize user profile.');
      }

      const token = this.tokenService.signAccessToken({
        userId: created.id,
        accountType: created.accountType,
      });

      return {
        token,
        user: toSafeUser(created),
        profile: toSafeProfile(created.profile),
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw AppError.conflict('An account with this email already exists.', 'EMAIL_ALREADY_EXISTS');
      }
      throw err;
    }
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const email = normalizeEmail(input.email);

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (
      !user ||
      user.accountType !== 'standard' ||
      user.passwordHash === EVAL_DISABLED_PASSWORD_HASH
    ) {
      // Perform a dummy comparison to keep timing consistent across missing/eval accounts.
      await bcrypt.compare(input.password, await this.getDummyPasswordHash());
      throw AppError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      throw AppError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    if (!user.profile) {
      throw AppError.notFound('User profile not found.', 'PROFILE_NOT_FOUND');
    }

    const token = this.tokenService.signAccessToken({
      userId: user.id,
      accountType: user.accountType,
    });

    return {
      token,
      user: toSafeUser(user),
      profile: toSafeProfile(user.profile),
    };
  }

  async getMe(userId: string): Promise<MeResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user || !user.profile) {
      throw AppError.unauthorized('Authenticated user account not found.', 'UNAUTHORIZED');
    }

    return {
      user: toSafeUser(user),
      profile: toSafeProfile(user.profile),
    };
  }
}
