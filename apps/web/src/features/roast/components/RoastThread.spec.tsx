import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoastThread } from "./RoastThread";
import { NO_PREVIOUS_ROASTS_TEXT } from "./roast-thread.constants";
import type { SentRoastMessage } from "../roast.models";

const SENT_MESSAGE: SentRoastMessage = {
  id: "sent-1",
  message: "Una app que cobra por mis ideas",
  reply: "Respuesta del servidor.",
};
const REVEAL_OPTIONS = { block: "end" };

type ThreadProps = Parameters<typeof RoastThread>[0];

function baseProps(overrides: Partial<ThreadProps> = {}): ThreadProps {
  return {
    threadRef: createRef<HTMLDivElement>(),
    remainingAttempts: 3,
    showDemoExchanges: false,
    sentMessages: [],
    pendingMessage: null,
    ...overrides,
  };
}

describe("RoastThread", () => {
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("explains that there is no saved history when the quota is known and nothing was sent", () => {
    render(<RoastThread {...baseProps()} />);

    expect(screen.getByText(NO_PREVIOUS_ROASTS_TEXT)).toBeInTheDocument();
  });

  it("hides the no-history line while a message is pending or after a send", () => {
    const { rerender } = render(
      <RoastThread {...baseProps({ pendingMessage: "Mi idea" })} />,
    );
    expect(screen.queryByText(NO_PREVIOUS_ROASTS_TEXT)).not.toBeInTheDocument();

    rerender(<RoastThread {...baseProps({ sentMessages: [SENT_MESSAGE] })} />);
    expect(screen.queryByText(NO_PREVIOUS_ROASTS_TEXT)).not.toBeInTheDocument();
  });

  it("does not show the no-history line while the quota is still unknown", () => {
    render(<RoastThread {...baseProps({ remainingAttempts: null })} />);

    expect(screen.queryByText(NO_PREVIOUS_ROASTS_TEXT)).not.toBeInTheDocument();
  });

  it("reveals the newest exchange only after the user has submitted something", () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    const threadRef = createRef<HTMLDivElement>();
    const { rerender } = render(
      <RoastThread {...baseProps({ threadRef, showDemoExchanges: true })} />,
    );
    expect(scrollIntoView).not.toHaveBeenCalled();

    rerender(
      <RoastThread
        {...baseProps({
          threadRef,
          showDemoExchanges: true,
          sentMessages: [SENT_MESSAGE],
        })}
      />,
    );

    expect(scrollIntoView).toHaveBeenCalledWith(REVEAL_OPTIONS);
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(
      threadRef.current?.lastElementChild,
    );
  });
});
