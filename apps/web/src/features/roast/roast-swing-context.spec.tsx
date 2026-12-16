import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoastSwingProvider, useRoastSwing } from "./roast-swing-context";

const SWING_COUNT_LABEL = "Impulsos del saco";
const TRIGGER_LABEL = "Mover el saco";
const PROVIDER_MISSING_MESSAGE =
  "useRoastSwing must be used inside RoastSwingProvider";

function SwingProbe() {
  const { swingCount, triggerSwing } = useRoastSwing();
  return (
    <>
      <output aria-label={SWING_COUNT_LABEL}>{swingCount}</output>
      <button type="button" onClick={triggerSwing}>
        {TRIGGER_LABEL}
      </button>
    </>
  );
}

describe("RoastSwingProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("counts each trigger from zero", () => {
    render(
      <RoastSwingProvider>
        <SwingProbe />
      </RoastSwingProvider>,
    );
    const counter = screen.getByLabelText(SWING_COUNT_LABEL);
    const trigger = screen.getByRole("button", { name: TRIGGER_LABEL });
    expect(counter).toHaveTextContent("0");

    fireEvent.click(trigger);
    fireEvent.click(trigger);

    expect(counter).toHaveTextContent("2");
  });

  it("refuses to be read outside a provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(() => render(<SwingProbe />)).toThrow(PROVIDER_MISSING_MESSAGE);
  });
});
