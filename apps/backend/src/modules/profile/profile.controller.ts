import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/utils/response.js';
import type { UpdateProfileInput } from './profile.schemas.js';
import type { ProfileService } from './profile.service.js';

export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  getProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) {
      throw AppError.unauthorized();
    }
    const profile = await this.profileService.getProfileByUserId(req.auth.userId);
    sendSuccess(res, { profile });
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.auth) {
      throw AppError.unauthorized();
    }
    const input = req.body as UpdateProfileInput;
    const profile = await this.profileService.updateProfile(req.auth.userId, input);
    sendSuccess(res, { profile });
  };
}
