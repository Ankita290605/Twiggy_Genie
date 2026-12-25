import crypto from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';

export interface EncryptedChallenge { iv: string; tag: string; data: string; }

function key(secret: string): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.alloc(0), Buffer.from('twiggy-genie-phase4-approval'), 32));
}

export function encryptChallenge(secret: string, userId: string, conversationId: string, confirmationId: string, token: string): EncryptedChallenge {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(secret), iv);
  cipher.setAAD(Buffer.from(`${userId}:${conversationId}:${confirmationId}`));
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), data: data.toString('base64url') };
}

export function decryptChallenge(secret: string, userId: string, conversationId: string, confirmationId: string, challenge: EncryptedChallenge): string {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(secret), Buffer.from(challenge.iv, 'base64url'));
    decipher.setAAD(Buffer.from(`${userId}:${conversationId}:${confirmationId}`));
    decipher.setAuthTag(Buffer.from(challenge.tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(challenge.data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    throw AppError.conflict('High-value approval challenge is invalid.', 'APPROVAL_CHALLENGE_INVALID');
  }
}
