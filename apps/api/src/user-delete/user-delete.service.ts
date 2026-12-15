import {
  UserDeleteError,
  type UserDeleteRepository,
} from "./user-delete.models";
import { verifyPassword } from "../infrastructure/auth/password-hasher";

const SESSION_REQUIRED = "Inicia sesión para darte de baja.";
const PASSWORD_CONFIRMATION_REQUIRED = {
  code: "PASSWORD_CONFIRMATION_REQUIRED",
  message: "Confirma la baja con tu contraseña actual.",
} as const;
const PASSWORD_CONFIRMATION_FAILED = {
  status: 403,
  code: "PASSWORD_CONFIRMATION_FAILED",
  message:
    "No se ha podido confirmar la baja. Revisa tu contraseña e inténtalo de nuevo.",
} as const;
const PASSWORD_MAX_LENGTH = 128;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class UserDeleteService {
  constructor(private readonly repository: UserDeleteRepository) {}

  /**
   * Deletion is irreversible, so the current password must be supplied again.
   * A wrong password and an unknown account are answered without detail.
   */
  async deleteCurrentUser(userId: unknown, password: unknown): Promise<void> {
    if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
      throw new UserDeleteError(401, "SESSION_REQUIRED", SESSION_REQUIRED);
    }
    if (!isPasswordConfirmation(password)) {
      throw new UserDeleteError(
        400,
        PASSWORD_CONFIRMATION_REQUIRED.code,
        PASSWORD_CONFIRMATION_REQUIRED.message,
      );
    }
    const passwordHash = await this.repository.findPasswordHash(userId);
    if (!passwordHash) {
      throw new UserDeleteError(401, "SESSION_REQUIRED", SESSION_REQUIRED);
    }
    if (!(await verifyPassword(password, passwordHash))) {
      throw new UserDeleteError(
        PASSWORD_CONFIRMATION_FAILED.status,
        PASSWORD_CONFIRMATION_FAILED.code,
        PASSWORD_CONFIRMATION_FAILED.message,
      );
    }
    const deleted = await this.repository.deleteUser(userId);
    if (!deleted) {
      throw new UserDeleteError(401, "SESSION_REQUIRED", SESSION_REQUIRED);
    }
  }
}

function isPasswordConfirmation(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= PASSWORD_MAX_LENGTH
  );
}
