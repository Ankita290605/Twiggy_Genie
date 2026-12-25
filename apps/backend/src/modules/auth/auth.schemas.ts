import { z } from 'zod';
import {
  emailSchema,
  loginPasswordSchema,
  nameSchema,
  passwordSchema,
} from '../../shared/validators/domain.validators.js';

export const signupSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: loginPasswordSchema,
  })
  .strict();

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
