import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Optional,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { createHash, createHmac } from "node:crypto";
import { AnonymousUsageService } from "./anonymous-usage.service";
import {
  readAnonymousVisitor,
  runWithAnonymousVisitor,
  VISITOR_COOKIE,
} from "./anonymous-visitor";
import { readCookie } from "../infrastructure/http/read-cookie";
import { OptionalAccessTokenGuard } from "../infrastructure/auth/optional-access-token.guard";
import { PendingEmailVerificationGuard } from "../infrastructure/auth/pending-email-verification";
import { PlanUsageService } from "../register-with-plan/plan-usage.service";
import { ServiceUnavailableException } from "@nestjs/common";
import {
  ROAST_REPLY_PORT,
  type RoastReplyPort,
} from "../roast/roast-reply.port";

const ROAST_MAX_LENGTH = 400;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const INVALID_ROAST_SUBMISSION = {
  code: "INVALID_ROAST_SUBMISSION",
  message: "No se ha podido enviar el mensaje.",
};
const PLAN_USAGE_UNAVAILABLE = {
  code: "PLAN_USAGE_UNAVAILABLE",
  message: "No se ha podido comprobar el uso de tu plan ahora.",
};
const ROAST_REPLY_UNAVAILABLE = {
  code: "ROAST_REPLY_UNAVAILABLE",
  message: "No se ha podido preparar la respuesta ahora.",
};

type OptionalAuthenticatedRequest = Request & {
  user?: { userId: string };
};

@Controller()
export class AnonymousUsageController {
  constructor(
    @Inject(AnonymousUsageService)
    private readonly usage: AnonymousUsageService,
    @Optional()
    @Inject(PlanUsageService)
    private readonly planUsage?: PlanUsageService,
    @Optional()
    @Inject(ROAST_REPLY_PORT)
    private readonly roastReply?: RoastReplyPort,
  ) {}

  /** Read-only quota view: creates no profile and sets no cookie. */
  @Get("anonymous-usage")
  async readUsage(@Req() request: Request) {
    return this.usage.readUsage(readCookie(request, VISITOR_COOKIE));
  }

  /** Same read-only view, kept on POST for existing clients. */
  @Post("anonymous-usage")
  async readUsageFromPost(@Req() request: Request, @Body() input: unknown) {
    if (!isEmptyRecord(input)) {
      throw new BadRequestException({
        code: "INVALID_ANONYMOUS_USAGE_REQUEST",
        message: "No se ha podido cargar el uso anónimo.",
      });
    }
    return this.usage.readUsage(readCookie(request, VISITOR_COOKIE));
  }

  @Post("roast")
  @UseGuards(PendingEmailVerificationGuard, OptionalAccessTokenGuard)
  async roast(
    @Req() request: OptionalAuthenticatedRequest,
    @Body() input: unknown,
    @Headers("idempotency-key") idempotencyKey: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const message = parseRoastMessage(input);
    if (
      typeof idempotencyKey !== "string" ||
      !UUID_PATTERN.test(idempotencyKey)
    ) {
      throw new BadRequestException(INVALID_ROAST_SUBMISSION);
    }
    const canonicalIdempotencyKey = idempotencyKey.toLowerCase();
    const keyHash = createHash("sha256")
      .update(canonicalIdempotencyKey)
      .digest("hex");
    const requestHash = createHmac("sha256", canonicalIdempotencyKey)
      .update(message)
      .digest("hex");
    const userId = request.user?.userId;
    if (!this.roastReply)
      throw new ServiceUnavailableException(ROAST_REPLY_UNAVAILABLE);
    const visitor = readAnonymousVisitor(request);
    return runWithAnonymousVisitor(visitor, response, async () => {
      if (userId) {
        if (!this.planUsage)
          throw new ServiceUnavailableException(PLAN_USAGE_UNAVAILABLE);
        const planReservation = await this.planUsage.reserveIfPlanActive(
          userId,
          "roasts",
          keyHash,
          requestHash,
        );
        if (planReservation) {
          if (planReservation.state === "cached")
            return planReservation.response;
          return await this.generateAccountRoast(
            message,
            userId,
            keyHash,
            requestHash,
          );
        }
      }
      const reservation = await this.usage.reserve(
        visitor,
        "roasts",
        keyHash,
        requestHash,
      );
      if (reservation.state === "cached") {
        await this.recordHistoricalRoastIfEligible(userId, keyHash);
        return reservation.response;
      }
      try {
        const result = { reply: await this.roastReply!.reply(message, userId) };
        await this.usage.commit(
          visitor,
          "roasts",
          keyHash,
          requestHash,
          result,
        );
        await this.recordHistoricalRoastIfEligible(userId, keyHash);
        return result;
      } catch (error) {
        await this.usage.release(visitor, "roasts", keyHash);
        if (isRoastProviderError(error))
          throw new ServiceUnavailableException(ROAST_REPLY_UNAVAILABLE);
        throw error;
      }
    });
  }

  private async generateAccountRoast(
    message: string,
    userId: string,
    keyHash: string,
    requestHash: string,
  ) {
    const planUsage = this.planUsage!;
    try {
      const result = { reply: await this.roastReply!.reply(message, userId) };
      await planUsage.commit(userId, "roasts", keyHash, requestHash, result);
      return result;
    } catch (error) {
      await planUsage.release(userId, "roasts", keyHash);
      if (isRoastProviderError(error))
        throw new ServiceUnavailableException(ROAST_REPLY_UNAVAILABLE);
      throw error;
    }
  }

  private async recordHistoricalRoastIfEligible(
    userId: string | undefined,
    idempotencyHash: string,
  ): Promise<void> {
    if (userId) {
      await this.planUsage?.recordHistoricalRoastMessage(
        userId,
        idempotencyHash,
      );
    }
  }
}

function isRoastProviderError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("OpenAI ");
}

function parseRoastMessage(input: unknown): string {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new BadRequestException(INVALID_ROAST_SUBMISSION);
  }
  const record = input as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => key !== "message") ||
    typeof record.message !== "string"
  ) {
    throw new BadRequestException(INVALID_ROAST_SUBMISSION);
  }
  const message = record.message.trim();
  if (
    message.length < 1 ||
    message.length > ROAST_MAX_LENGTH ||
    hasControlCharacters(message)
  ) {
    throw new BadRequestException({
      code: "INVALID_ROAST_SUBMISSION",
      message: "No se ha podido enviar el mensaje.",
    });
  }
  return message;
}

function hasControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return (
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    );
  });
}

function isEmptyRecord(input: unknown): boolean {
  return (
    typeof input === "object" &&
    input !== null &&
    !Array.isArray(input) &&
    Object.keys(input).length === 0
  );
}
