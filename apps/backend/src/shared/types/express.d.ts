import type { AccountType } from '../constants/domain.js';

export interface AuthenticatedContext {
  userId: string;
  accountType: AccountType;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
      requestId?: string;
    }
  }
}

export {};
