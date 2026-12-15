import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useNearViewport } from "./use-near-viewport";

const ROOT_MARGIN = "480px 0px";
const NEXT_ROOT_MARGIN = "0px";
const NEAR_ATTR = "data-near";
const PROBE_SELECTOR = "[data-probe]";

type ObserverCallback = (
  entries: Array<Pick<IntersectionObserverEntry, "isIntersecting">>,
) => void;

type ObserverRecord = {
  callback: ObserverCallback;
  options: IntersectionObserverInit | undefined;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
};

function stubIntersectionObserver() {
  const records: ObserverRecord[] = [];
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    constructor(
      callback: ObserverCallback,
      options?: IntersectionObserverInit,
    ) {
      records.push({
        callback,
        options,
        observe: this.observe,
        disconnect: this.disconnect,
      });
    }
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  return records;
}

function NearProbe({ rootMargin }: { rootMargin: string }) {
  const { ref, isNear } = useNearViewport<HTMLDivElement>(rootMargin);
  return <div ref={ref} data-probe="" data-near={String(isNear)} />;
}

function readNear(container: HTMLElement) {
  return container.querySelector(PROBE_SELECTOR)?.getAttribute(NEAR_ATTR);
}

describe("useNearViewport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("observes the element with the requested root margin and starts not near", () => {
    const records = stubIntersectionObserver();
    const { container } = render(<NearProbe rootMargin={ROOT_MARGIN} />);

    expect(readNear(container)).toBe("false");
    expect(records).toHaveLength(1);
    expect(records[0]?.options).toEqual({ rootMargin: ROOT_MARGIN });
    expect(records[0]?.observe).toHaveBeenCalledWith(
      container.querySelector(PROBE_SELECTOR),
    );
  });

  it("ignores non-intersecting callbacks and turns near on the first intersection", () => {
    const records = stubIntersectionObserver();
    const { container } = render(<NearProbe rootMargin={ROOT_MARGIN} />);
    const [record] = records;

    act(() => {
      record?.callback([{ isIntersecting: false }]);
    });
    expect(readNear(container)).toBe("false");
    expect(record?.disconnect).not.toHaveBeenCalled();

    act(() => {
      record?.callback([{ isIntersecting: true }]);
    });
    expect(readNear(container)).toBe("true");
    expect(record?.disconnect).toHaveBeenCalled();
  });

  it("stays near after the element leaves the viewport again", () => {
    const records = stubIntersectionObserver();
    const { container } = render(<NearProbe rootMargin={ROOT_MARGIN} />);

    act(() => {
      records[0]?.callback([{ isIntersecting: true }]);
    });
    expect(readNear(container)).toBe("true");
    expect(records).toHaveLength(1);
  });

  it("disconnects a pending observer when unmounted before becoming near", () => {
    const records = stubIntersectionObserver();
    const { unmount } = render(<NearProbe rootMargin={ROOT_MARGIN} />);

    unmount();

    expect(records[0]?.disconnect).toHaveBeenCalled();
  });

  it("replaces the observer when the root margin changes while not near", () => {
    const records = stubIntersectionObserver();
    const { rerender } = render(<NearProbe rootMargin={ROOT_MARGIN} />);

    rerender(<NearProbe rootMargin={NEXT_ROOT_MARGIN} />);

    expect(records).toHaveLength(2);
    expect(records[0]?.disconnect).toHaveBeenCalled();
    expect(records[1]?.options).toEqual({ rootMargin: NEXT_ROOT_MARGIN });
  });

  it("becomes near immediately when IntersectionObserver is unavailable", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const { container } = render(<NearProbe rootMargin={ROOT_MARGIN} />);

    expect(readNear(container)).toBe("true");
  });
});
