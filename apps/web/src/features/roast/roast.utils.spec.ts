import { describe, expect, it, vi } from "vitest";
import type { useSessionStatus } from "../../infrastructure/auth/use-session-status";
import { FREE_ROAST_LIMIT } from "./roast.constants";
import { getRoastPresentation } from "./roast.utils";

type SessionStatus = ReturnType<typeof useSessionStatus>;

const ANONYMOUS_SESSION: SessionStatus = {
  isAuthenticated: false,
  accountAttempts: null,
  avatarUrl: null,
  isSigningOut: false,
  refresh: vi.fn(async () => null),
  signOut: vi.fn(async () => undefined),
} as unknown as SessionStatus;

describe("getRoastPresentation demo exchanges", () => {
  it("shows the demo exchanges while the usage data is still unknown", () => {
    const presentation = getRoastPresentation(
      ANONYMOUS_SESSION,
      undefined,
      null,
      0,
    );

    expect(presentation.showDemoExchanges).toBe(true);
  });

  it("shows the demo exchanges for a visitor with the full free quota", () => {
    const presentation = getRoastPresentation(
      ANONYMOUS_SESSION,
      FREE_ROAST_LIMIT,
      FREE_ROAST_LIMIT,
      0,
    );

    expect(presentation.showDemoExchanges).toBe(true);
  });

  it("hides the demo exchanges once the visitor has used the free quota", () => {
    const presentation = getRoastPresentation(ANONYMOUS_SESSION, 0, 0, 0);

    expect(presentation.showDemoExchanges).toBe(false);
  });

  it("hides the demo exchanges after a message was sent in this session", () => {
    const presentation = getRoastPresentation(
      ANONYMOUS_SESSION,
      FREE_ROAST_LIMIT,
      FREE_ROAST_LIMIT,
      1,
    );

    expect(presentation.showDemoExchanges).toBe(false);
  });
});

const SIGNED_IN_SESSION_WITHOUT_PLAN = {
  ...ANONYMOUS_SESSION,
  isAuthenticated: true,
  accountAttempts: {
    ideas: 0,
    roasts: 3,
    ideasPlanActive: false,
    roastsPlanActive: false,
    isAdmin: false,
  },
} as unknown as SessionStatus;

const SIGNED_IN_SESSION_WITH_ROAST_PLAN = {
  ...SIGNED_IN_SESSION_WITHOUT_PLAN,
  accountAttempts: {
    ideas: 0,
    roasts: 11,
    ideasPlanActive: false,
    roastsPlanActive: true,
    isAdmin: false,
  },
} as unknown as SessionStatus;

describe("getRoastPresentation plan callout", () => {
  it("shows the callout by default while the session is still unknown", () => {
    const unknownSession = {
      ...ANONYMOUS_SESSION,
      isAuthenticated: null,
    } as unknown as SessionStatus;

    const presentation = getRoastPresentation(
      unknownSession,
      undefined,
      null,
      0,
    );

    expect(presentation.shouldShowRoastPlanCallout).toBe(true);
  });

  it("shows the callout to an anonymous visitor", () => {
    const presentation = getRoastPresentation(
      ANONYMOUS_SESSION,
      undefined,
      3,
      0,
    );

    expect(presentation.shouldShowRoastPlanCallout).toBe(true);
  });

  it("shows the callout to a signed-in user without an active roast plan", () => {
    const presentation = getRoastPresentation(
      SIGNED_IN_SESSION_WITHOUT_PLAN,
      undefined,
      3,
      0,
    );

    expect(presentation.shouldShowRoastPlanCallout).toBe(true);
  });

  it("hides the callout only when the session confirms an active roast plan", () => {
    const presentation = getRoastPresentation(
      SIGNED_IN_SESSION_WITH_ROAST_PLAN,
      undefined,
      11,
      0,
    );

    expect(presentation.shouldShowRoastPlanCallout).toBe(false);
  });
});
