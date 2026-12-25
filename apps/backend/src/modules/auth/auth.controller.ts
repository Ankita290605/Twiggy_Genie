import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/utils/response.js';
import type { LoginInput, SignupInput } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  signup = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.signup(req.body as SignupInput);
    sendSuccess(res, result, 201);
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.login(req.body as LoginInput);
    sendSuccess(res, result, 200);
  };

  me = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) {
      throw AppError.unauthorized();
    }
    const result = await this.authService.getMe(req.auth.userId);
    sendSuccess(res, result, 200);
  };
}
