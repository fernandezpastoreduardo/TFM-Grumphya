import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeMobileMascotStage } from "./home-mobile-mascot-stage";

const MASCOT_SRC = "/assets/grumphya/home-grumpy-judge.webp";
const MASCOT_SRC_ATTR = "src";
const STAGE_SELECTOR = ".home-hero-stage-mobile";
const MASCOT_IMAGE_SELECTOR = ".home-creature-image";

type ObserverCallback = (
  entries: Array<Pick<IntersectionObserverEntry, "isIntersecting">>,
) => void;

function stubIntersectionObserver() {
  const callbacks: ObserverCallback[] = [];
  const disconnect = vi.fn();
  class FakeIntersectionObserver {
    constructor(callback: ObserverCallback) {
      callbacks.push(callback);
    }
    observe() {}
    disconnect() {
      disconnect();
    }
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  return {
    disconnect,
    intersect(isIntersecting: boolean) {
      act(() => {
        for (const callback of callbacks) callback([{ isIntersecting }]);
      });
    },
  };
}

describe("HomeMobileMascotStage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not request the mascot image until the stage nears the viewport", () => {
    const observer = stubIntersectionObserver();
    const { container } = render(<HomeMobileMascotStage />);
    const image = container.querySelector(MASCOT_IMAGE_SELECTOR);

    expect(image).not.toHaveAttribute(MASCOT_SRC_ATTR);

    observer.intersect(false);
    expect(image).not.toHaveAttribute(MASCOT_SRC_ATTR);

    observer.intersect(true);
    expect(image).toHaveAttribute(MASCOT_SRC_ATTR, MASCOT_SRC);
    expect(observer.disconnect).toHaveBeenCalled();
  });

  it("loads the mascot immediately when IntersectionObserver is unavailable", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const { container } = render(<HomeMobileMascotStage />);

    expect(container.querySelector(MASCOT_IMAGE_SELECTOR)).toHaveAttribute(
      MASCOT_SRC_ATTR,
      MASCOT_SRC,
    );
  });

  it("keeps the stage decorative and hidden from assistive technology", () => {
    stubIntersectionObserver();
    const { container } = render(<HomeMobileMascotStage />);

    expect(container.querySelector(STAGE_SELECTOR)).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(container.querySelector(MASCOT_IMAGE_SELECTOR)).toHaveAttribute(
      "alt",
      "",
    );
  });
});
