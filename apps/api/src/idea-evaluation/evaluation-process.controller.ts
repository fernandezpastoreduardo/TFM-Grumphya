import {
  Body,
  Controller,
  Headers,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { IdeaSubmissionService } from "./idea-submission.service";
import {
  readAnonymousVisitor,
  runWithAnonymousVisitor,
} from "../manage-user-unknow/anonymous-visitor";
import { OptionalAccessTokenGuard } from "../infrastructure/auth/optional-access-token.guard";
import { PendingEmailVerificationGuard } from "../infrastructure/auth/pending-email-verification";

type OptionalAuthenticatedRequest = Request & {
  user?: { userId: string };
};

@Controller("evaluation-process")
export class EvaluationProcessController {
  constructor(
    @Inject(IdeaSubmissionService)
    private readonly ideaSubmission: IdeaSubmissionService,
  ) {}

  @Post()
  @UseGuards(PendingEmailVerificationGuard, OptionalAccessTokenGuard)
  evaluate(
    @Body() input: unknown,
    @Headers("idempotency-key") idempotencyKey: unknown,
    @Req() request: OptionalAuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const visitor = readAnonymousVisitor(request);
    return runWithAnonymousVisitor(visitor, response, () =>
      this.ideaSubmission.submit(
        input,
        idempotencyKey,
        visitor,
        request.user?.userId,
      ),
    );
  }
}
