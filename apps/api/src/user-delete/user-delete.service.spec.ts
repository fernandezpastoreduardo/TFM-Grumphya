import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../infrastructure/auth/password-hasher";
import { UserDeleteError } from "./user-delete.models";
import { UserDeleteService } from "./user-delete.service";

const USER_ID = "ee1a4f52-678e-4b87-85f4-7782a92dddb4";
const PASSWORD = "Contraseña-de-prueba-123!";
const WRONG_PASSWORD = "Contraseña-equivocada-456!";
const PASSWORD_REQUIRED_CODE = "PASSWORD_CONFIRMATION_REQUIRED";
const PASSWORD_FAILED_CODE = "PASSWORD_CONFIRMATION_FAILED";
const PASSWORD_MAX_LENGTH = 128;

describe("UserDeleteService", () => {
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hashPassword(PASSWORD);
  });

  function createRepository(
    overrides: { deleted?: boolean; hash?: string | null } = {},
  ) {
    return {
      findPasswordHash: vi
        .fn()
        .mockResolvedValue(
          overrides.hash === undefined ? passwordHash : overrides.hash,
        ),
      deleteUser: vi.fn().mockResolvedValue(overrides.deleted ?? true),
    };
  }

  it("physically deletes the authenticated user's account after password confirmation", async () => {
    const repository = createRepository();
    const service = new UserDeleteService(repository);

    await expect(
      service.deleteCurrentUser(USER_ID, PASSWORD),
    ).resolves.toBeUndefined();
    expect(repository.findPasswordHash).toHaveBeenCalledWith(USER_ID);
    expect(repository.deleteUser).toHaveBeenCalledWith(USER_ID);
  });

  it("rejects a wrong password with a generic error and deletes nothing", async () => {
    const repository = createRepository();
    const service = new UserDeleteService(repository);

    const failure = await service
      .deleteCurrentUser(USER_ID, WRONG_PASSWORD)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UserDeleteError);
    expect(failure).toMatchObject({ status: 403, code: PASSWORD_FAILED_CODE });
    expect((failure as Error).message).not.toContain(PASSWORD);
    expect(repository.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not a string", 12345],
    ["too long", "x".repeat(PASSWORD_MAX_LENGTH + 1)],
  ])(
    "requires a password string when the password is %s",
    async (_label, password) => {
      const repository = createRepository();
      const service = new UserDeleteService(repository);

      await expect(
        service.deleteCurrentUser(USER_ID, password),
      ).rejects.toMatchObject({
        status: 400,
        code: PASSWORD_REQUIRED_CODE,
      });
      expect(repository.findPasswordHash).not.toHaveBeenCalled();
      expect(repository.deleteUser).not.toHaveBeenCalled();
    },
  );

  it("rejects missing or malformed authenticated identities", async () => {
    const repository = createRepository();
    const service = new UserDeleteService(repository);

    await expect(
      service.deleteCurrentUser(undefined, PASSWORD),
    ).rejects.toMatchObject({
      status: 401,
      code: "SESSION_REQUIRED",
    });
    await expect(
      service.deleteCurrentUser("not-a-user-id", PASSWORD),
    ).rejects.toBeInstanceOf(UserDeleteError);
    expect(repository.findPasswordHash).not.toHaveBeenCalled();
    expect(repository.deleteUser).not.toHaveBeenCalled();
  });

  it("rejects a session whose user no longer exists", async () => {
    const repository = createRepository({ hash: null });
    const service = new UserDeleteService(repository);

    await expect(
      service.deleteCurrentUser(USER_ID, PASSWORD),
    ).rejects.toMatchObject({
      status: 401,
      code: "SESSION_REQUIRED",
    });
    expect(repository.deleteUser).not.toHaveBeenCalled();
  });

  it("reports a session error when the account disappears during deletion", async () => {
    const repository = createRepository({ deleted: false });
    const service = new UserDeleteService(repository);

    await expect(
      service.deleteCurrentUser(USER_ID, PASSWORD),
    ).rejects.toMatchObject({
      status: 401,
      code: "SESSION_REQUIRED",
    });
  });
});
