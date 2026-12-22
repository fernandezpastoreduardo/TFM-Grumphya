import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RoastPlanCallout } from "./RoastPlanCallout";

describe("RoastPlanCallout", () => {
  it("links to the Faltón plan with the standard button format", () => {
    render(<RoastPlanCallout />);

    const link = screen.getByRole("link", { name: "Ver el plan Faltón" });
    expect(link).toHaveAttribute("href", "/precios");
    expect(link).toHaveClass("primary-submit-button", "standard-button");
  });
});
