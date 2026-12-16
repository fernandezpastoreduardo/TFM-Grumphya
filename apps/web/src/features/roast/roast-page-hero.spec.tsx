import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RoastPageHero } from "./roast-page-hero";
import { RoastSwingProvider, useRoastSwing } from "./roast-swing-context";

const SWING_CLASS = "roast-hero-image-swing";
const TRIGGER_LABEL = "Enviar desde el formulario";

// Stands in for the lazily loaded workspace, which only knows the shared trigger.
function SubmitStandIn() {
  const { triggerSwing } = useRoastSwing();
  return (
    <button type="button" onClick={triggerSwing}>
      {TRIGGER_LABEL}
    </button>
  );
}

describe("RoastPageHero", () => {
  it("renders the page title once, from the eager hero", () => {
    render(
      <RoastSwingProvider>
        <RoastPageHero />
      </RoastSwingProvider>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Descárgate a gusto" }),
    ).toBeVisible();
  });

  it("swings the bag when the workspace submits, through the shared provider", () => {
    const { container } = render(
      <RoastSwingProvider>
        <RoastPageHero />
        <SubmitStandIn />
      </RoastSwingProvider>,
    );
    const bag = container.querySelector(".roast-hero-image");
    expect(bag).not.toHaveClass(SWING_CLASS);

    fireEvent.click(screen.getByRole("button", { name: TRIGGER_LABEL }));

    expect(container.querySelector(".roast-hero-image")).toHaveClass(
      SWING_CLASS,
    );
  });
});
