import { afterEach, describe, expect, it, vi } from "vitest";
import { LIGHTHOUSE_BEST_USERS_RESPONSE } from "./lighthouse-fixtures";
import {
  getBestListBestUsers,
  MAX_BEST_USERS,
} from "./services/get-best-list-best-users";

const PUBLIC_USER_KEYS = ["approvedIdeasCount", "username"];

afterEach(() => vi.unstubAllGlobals());

describe("LIGHTHOUSE_BEST_USERS_RESPONSE", () => {
  it("passes the runtime validation of the best users service", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(LIGHTHOUSE_BEST_USERS_RESPONSE, { status: 200 }),
        ),
    );

    await expect(getBestListBestUsers()).resolves.toEqual(
      LIGHTHOUSE_BEST_USERS_RESPONSE,
    );
  });

  it("exposes only public fields within the ranking size limit", () => {
    expect(LIGHTHOUSE_BEST_USERS_RESPONSE.length).toBeGreaterThan(0);
    expect(LIGHTHOUSE_BEST_USERS_RESPONSE.length).toBeLessThanOrEqual(
      MAX_BEST_USERS,
    );
    for (const user of LIGHTHOUSE_BEST_USERS_RESPONSE) {
      expect(Object.keys(user).sort()).toEqual(PUBLIC_USER_KEYS);
    }
  });

  it("marks every alias as synthetic so it cannot match a real user", () => {
    for (const { username } of LIGHTHOUSE_BEST_USERS_RESPONSE) {
      expect(username).toMatch(/^sintetico_/);
    }
  });

  it("is sorted by approval count so the preview shows a valid ranking", () => {
    const counts = LIGHTHOUSE_BEST_USERS_RESPONSE.map(
      ({ approvedIdeasCount }) => approvedIdeasCount,
    );
    const sortedDescending = [...counts].sort((left, right) => right - left);

    expect(counts).toEqual(sortedDescending);
  });
});
