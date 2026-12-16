import { describe, expect, it } from "vitest";
import type { AdminLighthouseRun } from "./admin-dashboard.models";
import { LIGHTHOUSE_PAGE_LABELS } from "./admin-dashboard-formatters";
import { isLighthouseQuality } from "./admin-dashboard.validation.lighthouse";

type LighthousePage = AdminLighthouseRun["page"];

const COMMIT_SHA = "a".repeat(40);
const MEASURED_AT = "2026-11-09T12:00:00.000Z";
const PAGES: LighthousePage[] = [
  "home",
  "precios",
  "lo-peor-de-lo-peor",
  "descargate",
];
const DEVICES: AdminLighthouseRun["device"][] = ["mobile", "desktop"];
const DESCARGATE_PAGE: LighthousePage = "descargate";
const DESCARGATE_LABEL = "Descárgate";

function createRun(
  page: LighthousePage,
  device: AdminLighthouseRun["device"],
): AdminLighthouseRun {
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

function createRuns(): AdminLighthouseRun[] {
  return PAGES.flatMap((page) =>
    DEVICES.map((device) => createRun(page, device)),
  );
}

describe("isLighthouseQuality", () => {
  it("accepts the eight synthetic summaries including descargate", () => {
    expect(isLighthouseQuality({ runs: createRuns() })).toBe(true);
  });

  it("rejects more summaries than the allowed page and device matrix", () => {
    const runs = [...createRuns(), createRun(DESCARGATE_PAGE, "mobile")];

    expect(isLighthouseQuality({ runs })).toBe(false);
  });

  it("rejects a page code outside the allowlist", () => {
    const runs = createRuns();
    runs[0] = { ...runs[0], page: "pricing" as LighthousePage };

    expect(isLighthouseQuality({ runs })).toBe(false);
  });
});

describe("LIGHTHOUSE_PAGE_LABELS", () => {
  it("labels the descargate page in Spanish", () => {
    expect(LIGHTHOUSE_PAGE_LABELS[DESCARGATE_PAGE]).toBe(DESCARGATE_LABEL);
  });
});
