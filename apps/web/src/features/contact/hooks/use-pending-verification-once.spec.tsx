import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePendingVerificationOnce } from "./use-pending-verification-once";

const checkMock = vi.hoisted(() => vi.fn<() => Promise<boolean | null>>());

vi.mock("../../../shared/hooks/use-pending-email-verification", () => ({
  usePendingEmailVerification: () => ({ check: checkMock }),
}));

type Deferred = {
  promise: Promise<boolean | null>;
  resolve: (value: boolean | null) => void;
};

function deferred(): Deferred {
  let resolve: (value: boolean | null) => void = () => undefined;
  const promise = new Promise<boolean | null>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("usePendingVerificationOnce", () => {
  it("starts the verification check once on mount", () => {
    checkMock.mockReset().mockResolvedValue(false);

    const { rerender } = renderHook(() => usePendingVerificationOnce());
    rerender();
    rerender();

    expect(checkMock).toHaveBeenCalledTimes(1);
  });

  it("shares the pending check between concurrent requests", async () => {
    const pending = deferred();
    checkMock.mockReset().mockReturnValue(pending.promise);

    const { result } = renderHook(() => usePendingVerificationOnce());
    const first = vi.fn();
    const second = vi.fn();
    result.current(first);
    result.current(second);

    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve(true);
      await pending.promise;
    });

    expect(checkMock).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledExactlyOnceWith(true);
    expect(second).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("answers synchronously with the known result after the check settles", async () => {
    checkMock.mockReset().mockResolvedValue(true);

    const { result } = renderHook(() => usePendingVerificationOnce());
    await flushMicrotasks();

    const listener = vi.fn();
    result.current(listener);

    expect(listener).toHaveBeenCalledExactlyOnceWith(true);
    expect(checkMock).toHaveBeenCalledTimes(1);
  });

  it("treats an unknown result (null) as not pending", async () => {
    checkMock.mockReset().mockResolvedValue(null);

    const { result } = renderHook(() => usePendingVerificationOnce());
    await flushMicrotasks();

    const listener = vi.fn();
    result.current(listener);
    await flushMicrotasks();

    expect(checkMock).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("reports a not-pending result to a request made before the check settles", async () => {
    const pending = deferred();
    checkMock.mockReset().mockReturnValue(pending.promise);

    const { result } = renderHook(() => usePendingVerificationOnce());
    const listener = vi.fn();
    result.current(listener);

    await act(async () => {
      pending.resolve(null);
      await pending.promise;
    });

    expect(listener).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("settles a request made before unmount without an unhandled error", async () => {
    const pending = deferred();
    checkMock.mockReset().mockReturnValue(pending.promise);

    const { result, unmount } = renderHook(() => usePendingVerificationOnce());
    const listener = vi.fn();
    result.current(listener);
    unmount();

    await act(async () => {
      pending.resolve(true);
      await pending.promise;
    });

    expect(listener).toHaveBeenCalledWith(true);
  });

  it("checks again on the next request when the previous result was unknown", async () => {
    checkMock
      .mockReset()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(true);

    const { result } = renderHook(() => usePendingVerificationOnce());
    await flushMicrotasks();
    const listener = vi.fn();
    await act(async () => {
      result.current(listener);
      await Promise.resolve();
    });
    await flushMicrotasks();

    expect(checkMock).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledExactlyOnceWith(true);
  });
});
