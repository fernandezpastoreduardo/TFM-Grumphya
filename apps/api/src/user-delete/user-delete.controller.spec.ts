import { HttpException } from "@nestjs/common";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../infrastructure/auth/password-hasher";
import { UserDeleteController } from "./user-delete.controller";
import { AbuseProtection } from "../security/abuse-protection.service";

const USER_ID = "ee1a4f52-678e-4b87-85f4-7782a92dddb4";
const WRONG_PASSWORD_ATTEMPTS = 5;
const PASSWORD = "Contraseña-de-prueba-123!";
const CONFIRMATION_BODY = { password: PASSWORD };

describe("UserDeleteController", () => {
  let passwordHash: string;
  beforeAll(async () => {
    passwordHash = await hashPassword(PASSWORD);
  });

  function createRepository(deleted: boolean) {
    return {
      findPasswordHash: vi.fn().mockResolvedValue(passwordHash),
      deleteUser: vi.fn().mockResolvedValue(deleted),
    };
  }

  it("deletes only the user from the authenticated request and clears refresh cookie", async () => {
    const repository = createRepository(true);
    const controller = new UserDeleteController(repository);
    const response = { clearCookie: vi.fn() };

    await expect(
      controller.deleteAccount(
        { user: { userId: USER_ID } } as never,
        CONFIRMATION_BODY,
        response as never,
      ),
    ).resolves.toEqual({ deleted: true });

    expect(repository.deleteUser).toHaveBeenCalledOnce();
    expect(repository.deleteUser).toHaveBeenCalledWith(USER_ID);
    expect(response.clearCookie).toHaveBeenCalledWith(
      "grumphya_refresh",
      expect.objectContaining({ httpOnly: true, path: "/api" }),
    );
  });

  it("returns the session error and keeps the refresh cookie when the request has no user", async () => {
    const repository = createRepository(true);
    const controller = new UserDeleteController(repository);
    const response = { clearCookie: vi.fn() };

    await expect(
      controller.deleteAccount(
        { user: undefined } as never,
        CONFIRMATION_BODY,
        response as never,
      ),
    ).rejects.toMatchObject({
      status: 401,
      response: {
        statusCode: 401,
        code: "SESSION_REQUIRED",
        message: "Inicia sesión para darte de baja.",
      },
    });

    expect(repository.deleteUser).not.toHaveBeenCalled();
    expect(response.clearCookie).not.toHaveBeenCalled();
  });

  it("delays repeated wrong passwords for the same user and address", async () => {
    const repository = createRepository(true);
    const controller = new UserDeleteController(
      repository,
      new AbuseProtection({ secret: "test-secret" }),
    );
    const request = { user: { userId: USER_ID }, ip: "192.0.2.5" } as never;
    const wrongBody = { password: "incorrecta" };

    for (let attempt = 0; attempt < WRONG_PASSWORD_ATTEMPTS; attempt += 1) {
      await expect(
        controller.deleteAccount(request, wrongBody, {
          clearCookie: vi.fn(),
          setHeader: vi.fn(),
        } as never),
      ).rejects.toMatchObject({ status: 403 });
    }
    const delayedResponse = { clearCookie: vi.fn(), setHeader: vi.fn() };

    await expect(
      controller.deleteAccount(
        request,
        CONFIRMATION_BODY,
        delayedResponse as never,
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect(delayedResponse.setHeader).toHaveBeenCalledWith(
      "Retry-After",
      expect.any(String),
    );
    expect(repository.deleteUser).not.toHaveBeenCalled();
  });

  it("does not clear the refresh cookie when the repository finds no account", async () => {
    const repository = createRepository(false);
    const controller = new UserDeleteController(repository);
    const response = { clearCookie: vi.fn() };

    await expect(
      controller.deleteAccount(
        { user: { userId: USER_ID } } as never,
        CONFIRMATION_BODY,
        response as never,
      ),
    ).rejects.toMatchObject({
      status: 401,
      response: { code: "SESSION_REQUIRED" },
    });

    expect(repository.deleteUser).toHaveBeenCalledWith(USER_ID);
    expect(response.clearCookie).not.toHaveBeenCalled();
  });

  it("propagates unexpected repository errors without clearing the refresh cookie", async () => {
    const databaseError = new Error("database details");
    const repository = {
      findPasswordHash: vi.fn().mockResolvedValue(passwordHash),
      deleteUser: vi.fn().mockRejectedValue(databaseError),
    };
    const controller = new UserDeleteController(repository);
    const response = { clearCookie: vi.fn() };

    await expect(
      controller.deleteAccount(
        { user: { userId: USER_ID } } as never,
        CONFIRMATION_BODY,
        response as never,
      ),
    ).rejects.toBe(databaseError);

    expect(response.clearCookie).not.toHaveBeenCalled();
  });

  it("answers a wrong password with 403 and a generic message, keeping the account and cookie", async () => {
    const repository = createRepository(true);
    const controller = new UserDeleteController(repository);
    const response = { clearCookie: vi.fn() };

    const failure = await controller
      .deleteAccount(
        { user: { userId: USER_ID } } as never,
        { password: "Contraseña-equivocada-456!" },
        response as never,
      )
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(HttpException);
    expect((failure as HttpException).getStatus()).toBe(403);
    expect((failure as HttpException).getResponse()).toEqual({
      statusCode: 403,
      code: "PASSWORD_CONFIRMATION_FAILED",
      message:
        "No se ha podido confirmar la baja. Revisa tu contraseña e inténtalo de nuevo.",
    });
    expect(repository.deleteUser).not.toHaveBeenCalled();
    expect(response.clearCookie).not.toHaveBeenCalled();
  });

  it("requires the password field and ignores unexpected fields", async () => {
    const repository = createRepository(true);
    const controller = new UserDeleteController(repository);
    const response = { clearCookie: vi.fn() };

    await expect(
      controller.deleteAccount(
        { user: { userId: USER_ID } } as never,
        { password: PASSWORD, extra: true },
        response as never,
      ),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: "PASSWORD_CONFIRMATION_REQUIRED" },
    });
    expect(repository.deleteUser).not.toHaveBeenCalled();
  });
});
