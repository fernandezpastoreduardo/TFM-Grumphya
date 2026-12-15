import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch } from "../../infrastructure/auth/session";
import { deleteAccount } from "./user-delete.service";

vi.mock("../../infrastructure/auth/session", () => ({
  authenticatedFetch: vi.fn(),
}));

const DELETE_ENDPOINT = "/api/account";
const DELETE_METHOD = "DELETE";
const JSON_CONTENT_TYPE = "application/json";
const TEST_PASSWORD = "Contraseña-de-prueba-1!";

const mockedFetch = vi.mocked(authenticatedFetch);

function jsonResponse(status: number, body: unknown, ok = status < 400) {
  return {
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

describe("deleteAccount", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("sends the password as JSON to the account endpoint with DELETE", async () => {
    mockedFetch.mockResolvedValue(jsonResponse(200, { deleted: true }));

    await deleteAccount(TEST_PASSWORD);

    expect(mockedFetch).toHaveBeenCalledWith(DELETE_ENDPOINT, {
      method: DELETE_METHOD,
      headers: { "Content-Type": JSON_CONTENT_TYPE },
      body: JSON.stringify({ password: TEST_PASSWORD }),
    });
  });

  it("reports deletion only when the response is ok and confirms deleted", async () => {
    mockedFetch.mockResolvedValue(jsonResponse(200, { deleted: true }));

    await expect(deleteAccount(TEST_PASSWORD)).resolves.toEqual({
      status: 200,
      deleted: true,
    });
  });

  it("does not report deletion for a wrong password response", async () => {
    mockedFetch.mockResolvedValue(
      jsonResponse(403, { message: "generic" }, false),
    );

    await expect(deleteAccount(TEST_PASSWORD)).resolves.toEqual({
      status: 403,
      deleted: false,
    });
  });

  it("does not trust a successful status without the deleted confirmation", async () => {
    mockedFetch.mockResolvedValue(jsonResponse(200, { deleted: false }));

    await expect(deleteAccount(TEST_PASSWORD)).resolves.toMatchObject({
      deleted: false,
    });
  });

  it("treats a non-JSON body as not deleted instead of throwing", async () => {
    mockedFetch.mockResolvedValue({
      ok: true,
      status: 204,
      json: () => Promise.reject(new SyntaxError("Unexpected end of JSON")),
    } as unknown as Response);

    await expect(deleteAccount(TEST_PASSWORD)).resolves.toEqual({
      status: 204,
      deleted: false,
    });
  });
});
