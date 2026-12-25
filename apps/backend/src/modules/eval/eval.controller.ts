import type { Request, Response } from 'express';
import type { EvalTokenRequestInput } from './eval.schemas.js';
import type { EvalService } from './eval.service.js';

export class EvalController {
  constructor(private readonly evalService: EvalService) {}

  issueToken = async (req: Request, res: Response): Promise<void> => {
    const result = await this.evalService.createEvalToken(req.body as EvalTokenRequestInput);
    // Exact contract: { "token": "<valid-jwt-bearer-token>" } with no extra fields.
    res.status(200).json({ token: result.token });
  };
}
