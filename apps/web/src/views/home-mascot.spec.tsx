import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Home } from "./home";

// Selectors and attributes of the home mascot markup.
const MASCOT_SELECTOR = ".home-creature-interactive";
const MASCOT_ART_SELECTOR = ".home-mascot-art";
const IS_BLINKING_CLASS = "is-blinking";
const GAZE_X_PROPERTY = "--gaze-x";
const GAZE_Y_PROPERTY = "--gaze-y";
const MOUSE_MOVE_EVENT = "mousemove";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const MIRRORED_TRANSFORM = "scaleX(-1)";

// Mirrors the production constants in home.tsx. Tests assert observable behaviour,
// so these values only document the expected timing and travel.
const BLINK_MIN_DELAY_MS = 2200;
const BLINK_DURATION_MS = 130;
const GAZE_FULL_DISTANCE_PX = 240;
const SCREEN_RIGHT_TRAVEL = 20;
const SCREEN_LEFT_TRAVEL = 5;
const VERTICAL_TRAVEL = 5;

// Mascot box used by the mocked getBoundingClientRect (centre at 200, 200).
const MASCOT_BOUNDS = { left: 0, top: 0, width: 400, height: 400 };
const MASCOT_CENTER_X = MASCOT_BOUNDS.left + MASCOT_BOUNDS.width / 2;
const MASCOT_CENTER_Y = MASCOT_BOUNDS.top + MASCOT_BOUNDS.height / 2;

const NEVER_RESOLVING_FETCH = () => new Promise(() => undefined);

function getRequiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

function dispatchPointerMove(clientX: number, clientY: number) {
  window.dispatchEvent(new MouseEvent(MOUSE_MOVE_EVENT, { clientX, clientY }));
}

function readGaze(art: HTMLElement) {
  return {
    x: Number(art.style.getPropertyValue(GAZE_X_PROPERTY)),
    y: Number(art.style.getPropertyValue(GAZE_Y_PROPERTY)),
  };
}

function stubMatchMedia(prefersReducedMotion: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: prefersReducedMotion && query === REDUCED_MOTION_QUERY,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })),
  );
}

// Like stubMatchMedia, but keeps the change listeners so a test can switch the preference.
function stubReducedMotionController(initialPreference: boolean) {
  let prefersReducedMotion = initialPreference;
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      get matches() {
        return prefersReducedMotion && query === REDUCED_MOTION_QUERY;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener);
      },
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })),
  );
  return {
    setReducedMotion(next: boolean) {
      prefersReducedMotion = next;
      listeners.forEach((listener) => listener());
    },
  };
}

class FakeDOMMatrixReadOnly {
  readonly a: number;

  constructor(transform: string) {
    this.a = transform.includes(MIRRORED_TRANSFORM) ? -1 : 1;
  }
}

describe("HomeMascot gaze", () => {
  const pendingFrames: FrameRequestCallback[] = [];
  let mascot: HTMLElement;
  let art: HTMLElement;
  let unmount: () => void;

  function flushAnimationFrames() {
    pendingFrames.splice(0).forEach((callback) => callback(0));
  }

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(NEVER_RESOLVING_FETCH));
    stubMatchMedia(false);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      pendingFrames.push(callback);
      return pendingFrames.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(
      () => undefined,
    );
    unmount = render(<Home />).unmount;
    mascot = getRequiredElement<HTMLElement>(MASCOT_SELECTOR);
    art = getRequiredElement<HTMLElement>(MASCOT_ART_SELECTOR);
    vi.spyOn(mascot, "getBoundingClientRect").mockReturnValue(
      new DOMRect(
        MASCOT_BOUNDS.left,
        MASCOT_BOUNDS.top,
        MASCOT_BOUNDS.width,
        MASCOT_BOUNDS.height,
      ),
    );
  });

  afterEach(() => {
    pendingFrames.length = 0;
  });

  it("centres the pupils when the pointer is over the mascot centre", () => {
    dispatchPointerMove(MASCOT_CENTER_X, MASCOT_CENTER_Y);
    flushAnimationFrames();

    const gaze = readGaze(art);
    expect(gaze.x).toBeCloseTo(0);
    expect(gaze.y).toBeCloseTo(0);
  });

  it("scales pupil travel linearly below the saturation distance", () => {
    dispatchPointerMove(
      MASCOT_CENTER_X + GAZE_FULL_DISTANCE_PX / 2,
      MASCOT_CENTER_Y,
    );
    flushAnimationFrames();

    expect(readGaze(art).x).toBeCloseTo(SCREEN_RIGHT_TRAVEL / 2);
  });

  it("saturates pupil travel at the full gaze distance", () => {
    dispatchPointerMove(
      MASCOT_CENTER_X + GAZE_FULL_DISTANCE_PX,
      MASCOT_CENTER_Y,
    );
    flushAnimationFrames();
    expect(readGaze(art).x).toBeCloseTo(SCREEN_RIGHT_TRAVEL);

    dispatchPointerMove(
      MASCOT_CENTER_X + GAZE_FULL_DISTANCE_PX * 3,
      MASCOT_CENTER_Y,
    );
    flushAnimationFrames();
    expect(readGaze(art).x).toBeCloseTo(SCREEN_RIGHT_TRAVEL);
  });

  it("moves the pupils further towards screen-right than screen-left", () => {
    dispatchPointerMove(
      MASCOT_CENTER_X + GAZE_FULL_DISTANCE_PX,
      MASCOT_CENTER_Y,
    );
    flushAnimationFrames();
    const rightGaze = readGaze(art);

    dispatchPointerMove(
      MASCOT_CENTER_X - GAZE_FULL_DISTANCE_PX,
      MASCOT_CENTER_Y,
    );
    flushAnimationFrames();
    const leftGaze = readGaze(art);

    expect(rightGaze.x).toBeCloseTo(SCREEN_RIGHT_TRAVEL);
    expect(leftGaze.x).toBeCloseTo(-SCREEN_LEFT_TRAVEL);
    expect(Math.abs(rightGaze.x)).toBeGreaterThan(Math.abs(leftGaze.x));
  });

  it("uses the same vertical travel for pointers above and below the mascot", () => {
    dispatchPointerMove(
      MASCOT_CENTER_X,
      MASCOT_CENTER_Y - GAZE_FULL_DISTANCE_PX,
    );
    flushAnimationFrames();
    const upGaze = readGaze(art);

    dispatchPointerMove(
      MASCOT_CENTER_X,
      MASCOT_CENTER_Y + GAZE_FULL_DISTANCE_PX,
    );
    flushAnimationFrames();
    const downGaze = readGaze(art);

    expect(upGaze.y).toBeCloseTo(-VERTICAL_TRAVEL);
    expect(downGaze.y).toBeCloseTo(VERTICAL_TRAVEL);
    expect(upGaze.x).toBeCloseTo(0);
    expect(downGaze.x).toBeCloseTo(0);
  });

  it("inverts horizontal travel when the mascot is mirrored", () => {
    vi.stubGlobal("DOMMatrixReadOnly", FakeDOMMatrixReadOnly);
    mascot.style.transform = MIRRORED_TRANSFORM;

    dispatchPointerMove(
      MASCOT_CENTER_X + GAZE_FULL_DISTANCE_PX,
      MASCOT_CENTER_Y,
    );
    flushAnimationFrames();
    expect(readGaze(art).x).toBeCloseTo(-SCREEN_RIGHT_TRAVEL);

    dispatchPointerMove(
      MASCOT_CENTER_X - GAZE_FULL_DISTANCE_PX,
      MASCOT_CENTER_Y,
    );
    flushAnimationFrames();
    expect(readGaze(art).x).toBeCloseTo(SCREEN_LEFT_TRAVEL);
  });

  it("requests one animation frame for a burst of pointer moves", () => {
    dispatchPointerMove(MASCOT_CENTER_X + 10, MASCOT_CENTER_Y);
    dispatchPointerMove(MASCOT_CENTER_X + 20, MASCOT_CENTER_Y);
    dispatchPointerMove(
      MASCOT_CENTER_X + GAZE_FULL_DISTANCE_PX,
      MASCOT_CENTER_Y,
    );

    expect(pendingFrames).toHaveLength(1);
    flushAnimationFrames();
    expect(readGaze(art).x).toBeCloseTo(SCREEN_RIGHT_TRAVEL);
  });

  it("stops listening to the pointer after unmount", () => {
    unmount();

    dispatchPointerMove(
      MASCOT_CENTER_X + GAZE_FULL_DISTANCE_PX,
      MASCOT_CENTER_Y,
    );

    expect(pendingFrames).toHaveLength(0);
  });
});

describe("HomeMascot blink", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(NEVER_RESOLVING_FETCH));
    // A zero random value makes the first blink land exactly on the minimum delay.
    vi.spyOn(Math, "random").mockReturnValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function advance(milliseconds: number) {
    act(() => {
      vi.advanceTimersByTime(milliseconds);
    });
  }

  function isBlinking() {
    return getRequiredElement(MASCOT_ART_SELECTOR).classList.contains(
      IS_BLINKING_CLASS,
    );
  }

  it("closes the eyes for the blink duration and schedules the next blink", () => {
    stubMatchMedia(false);
    render(<Home />);

    advance(BLINK_MIN_DELAY_MS - 1);
    expect(isBlinking()).toBe(false);

    advance(1);
    expect(isBlinking()).toBe(true);

    advance(BLINK_DURATION_MS - 1);
    expect(isBlinking()).toBe(true);

    advance(1);
    expect(isBlinking()).toBe(false);

    advance(BLINK_MIN_DELAY_MS - 1);
    expect(isBlinking()).toBe(false);

    advance(1);
    expect(isBlinking()).toBe(true);
  });

  it("never blinks when reduced motion is requested", () => {
    stubMatchMedia(true);
    render(<Home />);

    for (let elapsed = 0; elapsed < BLINK_MIN_DELAY_MS * 4; elapsed += 100) {
      advance(100);
      expect(isBlinking()).toBe(false);
    }
    expect(window.matchMedia).toHaveBeenCalledWith(REDUCED_MOTION_QUERY);
  });

  it("stops blinking when reduced motion is switched on while the page is open", () => {
    const motion = stubReducedMotionController(false);
    render(<Home />);
    advance(BLINK_MIN_DELAY_MS);
    expect(isBlinking()).toBe(true);

    act(() => {
      motion.setReducedMotion(true);
    });

    expect(isBlinking()).toBe(false);
    advance(BLINK_MIN_DELAY_MS * 3);
    expect(isBlinking()).toBe(false);
  });

  it("cancels the pending blink timers on unmount", () => {
    stubMatchMedia(false);
    const { unmount } = render(<Home />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
