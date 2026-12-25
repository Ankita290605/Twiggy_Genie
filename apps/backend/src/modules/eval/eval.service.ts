import crypto from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { getCityCenterCoordinates, toMoneyString } from '../../shared/utils/domain.js';
import { EVAL_DISABLED_PASSWORD_HASH } from '../auth/auth.service.js';
import type { TokenService } from '../auth/token.service.js';
import type { EvalTokenRequestInput } from './eval.schemas.js';

export interface EvalTokenResponse {
  token: string;
}

export class EvalService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly tokenService: TokenService,
  ) {}

  /**
   * Provisions a fresh, isolated evaluation user + profile atomically and
   * returns a JWT signed with the shared TokenService.
   */
  async createEvalToken(input: EvalTokenRequestInput): Promise<EvalTokenResponse> {
    const userId = crypto.randomUUID();
    const internalEmail = `eval+${userId}@eval.twiggy-genie.internal`;
    const coords = getCityCenterCoordinates(input.city);

    const created = await this.prisma.user.create({
      data: {
        id: userId,
        name: `Eval User ${userId.slice(0, 8)}`,
        email: internalEmail,
        passwordHash: EVAL_DISABLED_PASSWORD_HASH,
        accountType: 'eval',
        profile: {
          create: {
            deliveryAddress: null,
            city: input.city,
            latitude: new Prisma.Decimal(coords.lat.toFixed(6)),
            longitude: new Prisma.Decimal(coords.lng.toFixed(6)),
            locationSource: 'city_default',
            diet: input.diet,
            allergens: input.allergens,
            defaultBudget: new Prisma.Decimal(toMoneyString(input.budget)),
          },
        },
      },
    });

    const token = this.tokenService.signAccessToken({
      userId: created.id,
      accountType: 'eval',
    });

    return { token };
  }
}
