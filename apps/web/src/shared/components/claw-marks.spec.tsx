import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClawMarks } from "./claw-marks";

const PLACEMENT_CLASS = "some-placement";

describe("ClawMarks", () => {
  it("draws three decorative scratches inside the given placement", () => {
    const { container } = render(<ClawMarks className={PLACEMENT_CLASS} />);
    const marks = container.querySelector(`.${PLACEMENT_CLASS}`);

    expect(marks).toHaveAttribute("aria-hidden", "true");
    expect(marks?.querySelectorAll("path")).toHaveLength(3);
  });
});
