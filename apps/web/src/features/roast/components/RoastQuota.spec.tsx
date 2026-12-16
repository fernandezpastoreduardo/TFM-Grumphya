import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RoastQuota } from "./RoastQuota";
import {
  GLOVE_FILL,
  GLOVE_OUTLINE,
  GLOVE_SHAPES,
  GLOVE_VIEWBOX,
  GLOVE_WHITE,
} from "./roast-quota.constants";

const QUOTA_LABEL = "1 de 3 envíos gratuitos restantes";
const ARIA_HIDDEN_ATTR = "aria-hidden";
const GLOVE_SELECTOR = ".roast-glove";
const USED_GLOVE_SELECTOR = ".roast-glove-used";
const FREE_LIMIT = 3;
const FALTON_LIMIT = 11;
const CUFF_SHAPE_KEY = "cuff";
const MITT_SHAPE_KEY = "mitt";

function renderQuota(limit: number, remaining: number | null) {
  return render(
    <RoastQuota
      isAdmin={false}
      remaining={remaining}
      limit={limit}
      ariaLabel={QUOTA_LABEL}
    />,
  );
}

describe("RoastQuota gloves", () => {
  it("exposes the free quota as one image and hides each glove from assistive tech", () => {
    const { container } = renderQuota(FREE_LIMIT, 1);

    expect(screen.getByRole("img", { name: QUOTA_LABEL })).toBeInTheDocument();
    const gloves = container.querySelectorAll(GLOVE_SELECTOR);
    expect(gloves).toHaveLength(FREE_LIMIT);
    gloves.forEach((glove) => {
      expect(glove).toHaveAttribute(ARIA_HIDDEN_ATTR, "true");
    });
  });

  it("fades the used gloves and keeps the available one solid", () => {
    const { container } = renderQuota(FREE_LIMIT, 1);

    expect(container.querySelectorAll(USED_GLOVE_SELECTOR)).toHaveLength(2);
    expect(
      container.querySelector(`${GLOVE_SELECTOR}:not(${USED_GLOVE_SELECTOR})`),
    ).toHaveAttribute("data-state", "available");
  });

  it("draws every glove in the same viewBox with the red mitt, dark outline and white cuff", () => {
    const { container } = renderQuota(FREE_LIMIT, FREE_LIMIT);

    container.querySelectorAll(GLOVE_SELECTOR).forEach((glove) => {
      expect(glove).toHaveAttribute("viewBox", GLOVE_VIEWBOX);
      const paths = glove.querySelectorAll("path");
      expect(paths).toHaveLength(GLOVE_SHAPES.length);
      expect(
        glove.querySelector(`path[d="${shapeD(MITT_SHAPE_KEY)}"]`),
      ).toHaveAttribute("fill", GLOVE_FILL);
      expect(
        glove.querySelector(`path[d="${shapeD(CUFF_SHAPE_KEY)}"]`),
      ).toHaveAttribute("fill", GLOVE_WHITE);
      expect(
        glove.querySelector(`path[d="${shapeD(MITT_SHAPE_KEY)}"]`),
      ).toHaveAttribute("stroke", GLOVE_OUTLINE);
    });
  });

  it("keeps the compact count for the Faltón quota without gloves", () => {
    const { container } = renderQuota(FALTON_LIMIT, 8);

    expect(container.querySelectorAll(GLOVE_SELECTOR)).toHaveLength(0);
    expect(screen.getByRole("img", { name: QUOTA_LABEL })).toBeInTheDocument();
  });
});

function shapeD(key: string): string {
  const shape = GLOVE_SHAPES.find((item) => item.key === key);
  if (!shape) throw new Error(`Missing glove shape ${key}`);
  return shape.d;
}
