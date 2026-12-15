import {
  Body,
  Controller,
  Delete,
  HttpException,
  Inject,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { AccessTokenGuard } from "../infrastructure/auth/access-token.guard";
import { privateCookieOptions } from "../infrastructure/http/private-cookie-options";
import {
  USER_DELETE_REPOSITORY,
  UserDeleteError,
  type UserDeleteRepository,
} from "./user-delete.models";
import { UserDeleteService } from "./user-delete.service";
import { AbuseProtection } from "../security/abuse-protection.service";

type AuthenticatedRequest = Request & {
  user?: { userId?: unknown };
};

const REFRESH_COOKIE = "grumphya_refresh";
const REFRESH_COOKIE_OPTIONS = privateCookieOptions();
const PASSWORD_CONFIRMATION_FAILED_CODE = "PASSWORD_CONFIRMATION_FAILED";
const ACCOUNT_DELETE_DELAYED = {
  code: "ACCOUNT_DELETE_DELAYED",
  message: "Espera un momento antes de volver a intentar darte de baja.",
} as const;

@Controller("account")
@UseGuards(AccessTokenGuard)
export class UserDeleteController {
  private readonly service: UserDeleteService;

  constructor(
    @Inject(USER_DELETE_REPOSITORY) repository: UserDeleteRepository,
    @Inject(AbuseProtection)
    private readonly abuseProtection = new AbuseProtection(),
  ) {
    this.service = new UserDeleteService(repository);
  }

  @Delete()
  async deleteAccount(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const userId = request.user?.userId;
    const clientAddress =
      request.ip ?? request.socket?.remoteAddress ?? "unknown";
    const delaySubject = typeof userId === "string" ? userId : undefined;
    this.rejectDelayedDeletion(clientAddress, delaySubject, response);
    try {
      await this.service.deleteCurrentUser(
        userId,
        readPasswordConfirmation(body),
      );
    } catch (error) {
      if (
        error instanceof UserDeleteError &&
        error.code === PASSWORD_CONFIRMATION_FAILED_CODE &&
        delaySubject
      ) {
        this.abuseProtection.recordPasswordFailure(
          "account-delete",
          clientAddress,
          delaySubject,
        );
      }
      if (error instanceof UserDeleteError) {
        throw new HttpException(
          {
            statusCode: error.status,
            code: error.code,
            message: error.message,
          },
          error.status,
        );
      }
      throw error;
    }
    response.clearCookie(REFRESH_COOKIE, REFRESH_COOKIE_OPTIONS);
    return { deleted: true };
  }

  private rejectDelayedDeletion(
    clientAddress: string,
    userId: string | undefined,
    response: Response,
  ): void {
    if (!userId) return;
    const retryAfterSeconds = this.abuseProtection.getPasswordRetryAfter(
      "account-delete",
      clientAddress,
      userId,
    );
    if (retryAfterSeconds <= 0) return;
    response.setHeader("Retry-After", String(retryAfterSeconds));
    throw new HttpException(
      {
        statusCode: 429,
        code: ACCOUNT_DELETE_DELAYED.code,
        message: ACCOUNT_DELETE_DELAYED.message,
      },
      429,
    );
  }
}

function readPasswordConfirmation(body: unknown): unknown {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return undefined;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "password") return undefined;
  return (body as { password?: unknown }).password;
}
