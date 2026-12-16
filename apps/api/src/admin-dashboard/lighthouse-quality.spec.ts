import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import {
  LighthouseQualityService,
  parseLighthouseQualityPayload,
} from "./lighthouse-quality";
import type {
  LighthouseDevice,
  LighthousePageCode,
  LighthouseQualityRun,
  AdminDashboardRepository,
} from "./admin-dashboard.models";

const COMMIT_SHA = "a".repeat(40);
const MEASURED_AT = "2026-11-09T12:00:00.000Z";
const PAGES: LighthousePageCode[] = [
  "home",
  "precios",
  "lo-peor-de-lo-peor",
  "descargate",
];
const DEVICES: LighthouseDevice[] = ["mobile", "desktop"];

function createRun(
  page: LighthousePageCode,
  device: LighthouseDevice,
): LighthouseQualityRun {
  return {
    commitSha: COMMIT_SHA,
    measuredAt: MEASURED_AT,
    page,
    device,
    sampleCount: 3,
    performance: 0.9,
    accessibility: 1,
    bestPractices: 0.96,
    seo: 1,
    lcpMs: 1234,
    cls: 0.02,
    tbtMs: 10,
    speedIndexMs: 2345,
  };
}

function createPayload() {
  return {
    runs: PAGES.flatMap((page) =>
      DEVICES.map((device) => createRun(page, device)),
    ),
  };
}

describe("LighthouseQualityService", () => {
  it("accepts exactly eight synthetic page and device summaries", () => {
    expect(parseLighthouseQualityPayload(createPayload())).toHaveLength(8);
  });

  it("accepts the descargate page summaries", () => {
    const runs = parseLighthouseQualityPayload(createPayload());

    expect(runs.filter((run) => run.page === "descargate")).toHaveLength(2);
  });

  it("rejects a page code outside the allowlist", () => {
    const payload = createPayload();
    payload.runs[0] = {
      ...payload.runs[0],
      page: "pricing" as LighthousePageCode,
    };

    expect(() => parseLighthouseQualityPayload(payload)).toThrow(
      BadRequestException,
    );
  });

  it("rejects the previous six-summary report without descargate", () => {
    const payload = {
      runs: createPayload().runs.filter((run) => run.page !== "descargate"),
    };

    expect(() => parseLighthouseQualityPayload(payload)).toThrow(
      BadRequestException,
    );
  });

  it.each([
    ["an extra field", () => ({ ...createPayload(), visitorId: "private" })],
    [
      "a visitor identifier",
      () => ({
        runs: [
          { ...createPayload().runs[0], sessionId: "private" },
          ...createPayload().runs.slice(1),
        ],
      }),
    ],
    [
      "a malformed score",
      () => ({
        runs: [
          { ...createPayload().runs[0], performance: 2 },
          ...createPayload().runs.slice(1),
        ],
      }),
    ],
    [
      "a missing device combination",
      () => ({ runs: createPayload().runs.slice(0, 7) }),
    ],
  ])("rejects reports with %s", (_description, createInvalidPayload) => {
    expect(() => parseLighthouseQualityPayload(createInvalidPayload())).toThrow(
      BadRequestException,
    );
  });

  it("persists only validated summary runs", async () => {
    const repository = {
      saveLighthouseQuality: vi.fn().mockResolvedValue(undefined),
    } as unknown as AdminDashboardRepository;
    const service = new LighthouseQualityService(repository);

    await expect(service.ingest(createPayload())).resolves.toEqual({
      accepted: 8,
    });
    expect(repository.saveLighthouseQuality).toHaveBeenCalledWith(
      createPayload().runs,
    );
  });

  it("rejects a payload that repeats a page and device combination", () => {
    const payload = createPayload();
    payload.runs[7] = createRun("home", "mobile");

    expect(() => parseLighthouseQualityPayload(payload)).toThrow(
      BadRequestException,
    );
  });

  it("rejects runs that mix commits or measurement times in one report", () => {
    const otherCommit = createPayload();
    otherCommit.runs[0] = {
      ...otherCommit.runs[0],
      commitSha: "b".repeat(40),
    };
    const otherTime = createPayload();
    otherTime.runs[0] = {
      ...otherTime.runs[0],
      measuredAt: "2026-11-09T12:05:00.000Z",
    };

    expect(() => parseLighthouseQualityPayload(otherCommit)).toThrow(
      BadRequestException,
    );
    expect(() => parseLighthouseQualityPayload(otherTime)).toThrow(
      BadRequestException,
    );
  });

  it("returns the latest stored summaries from the repository", async () => {
    const latest = { runs: createPayload().runs };
    const repository = {
      getLighthouseQuality: vi.fn().mockResolvedValue(latest),
    } as unknown as AdminDashboardRepository;
    const service = new LighthouseQualityService(repository);

    await expect(service.getLatest()).resolves.toBe(latest);
    expect(repository.getLighthouseQuality).toHaveBeenCalledOnce();
  });
});
