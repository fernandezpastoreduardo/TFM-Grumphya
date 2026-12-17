import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BestUserAvatar } from "./BestUserAvatar";
import { AVATAR_SIZE_PODIUM, AVATAR_SIZE_ROW } from "./BestUsers.constants";

const AVATAR_URL = "/api/avatars/00000000-0000-4000-8000-000000000001.webp";
const OTHER_AVATAR_URL =
  "/api/avatars/00000000-0000-4000-8000-000000000002.webp";
const USERNAME = "laura_critica";
const INITIAL = "L";
const ARIA_HIDDEN_ATTR = "aria-hidden";
const ARIA_HIDDEN_TRUE = "true";
const LAZY_VALUE = "lazy";
const EAGER_VALUE = "eager";
const IMG_SELECTOR = "img";
const PODIUM_CLASS = "human-avatar-podium";
const ROW_CLASS = "human-avatar-row";

describe("BestUserAvatar", () => {
  it("shows the uppercased initial when there is no avatar URL", () => {
    const { container } = render(
      <BestUserAvatar
        username={USERNAME}
        avatarUrl={null}
        size="row"
        loading={EAGER_VALUE}
      />,
    );

    const initial = container.querySelector("span");
    expect(initial).toHaveTextContent(INITIAL);
    expect(initial).toHaveAttribute(ARIA_HIDDEN_ATTR, ARIA_HIDDEN_TRUE);
    expect(container.querySelector(IMG_SELECTOR)).toBeNull();
  });

  it.each([
    "https://evil.example/avatar.webp",
    "javascript:alert(1)",
    "/api/avatars/../secrets.webp",
  ])("never renders an unvalidated avatar URL (%s)", (unsafeUrl) => {
    const { container } = render(
      <BestUserAvatar
        username={USERNAME}
        avatarUrl={unsafeUrl}
        size="row"
        loading={EAGER_VALUE}
      />,
    );

    expect(container.querySelector(IMG_SELECTOR)).toBeNull();
    expect(container.querySelector("span")).toHaveTextContent(INITIAL);
  });

  it("falls back to the initial when the image fails to load", () => {
    const { container } = render(
      <BestUserAvatar
        username={USERNAME}
        avatarUrl={AVATAR_URL}
        size="podium"
        loading={EAGER_VALUE}
      />,
    );

    fireEvent.error(container.querySelector(IMG_SELECTOR)!);

    expect(container.querySelector(IMG_SELECTOR)).toBeNull();
    expect(container.querySelector("span")).toHaveTextContent(INITIAL);
  });

  it("tries again when the URL changes after a failure", () => {
    const { container, rerender } = render(
      <BestUserAvatar
        username={USERNAME}
        avatarUrl={AVATAR_URL}
        size="row"
        loading={EAGER_VALUE}
      />,
    );
    fireEvent.error(container.querySelector(IMG_SELECTOR)!);
    expect(container.querySelector(IMG_SELECTOR)).toBeNull();

    rerender(
      <BestUserAvatar
        username={USERNAME}
        avatarUrl={OTHER_AVATAR_URL}
        size="row"
        loading={EAGER_VALUE}
      />,
    );

    expect(container.querySelector(IMG_SELECTOR)).toHaveAttribute(
      "src",
      OTHER_AVATAR_URL,
    );
  });

  it.each([
    {
      size: "podium" as const,
      dimension: AVATAR_SIZE_PODIUM,
      className: PODIUM_CLASS,
    },
    { size: "row" as const, dimension: AVATAR_SIZE_ROW, className: ROW_CLASS },
  ])(
    "renders a $size image with explicit dimensions to avoid layout shift",
    ({ size, dimension, className }) => {
      const { container } = render(
        <BestUserAvatar
          username={USERNAME}
          avatarUrl={AVATAR_URL}
          size={size}
          loading={EAGER_VALUE}
        />,
      );

      const image = container.querySelector(IMG_SELECTOR);
      expect(image).toHaveAttribute("width", String(dimension));
      expect(image).toHaveAttribute("height", String(dimension));
      expect(image).toHaveAttribute("alt", "");
      expect(image).toHaveClass(className);
    },
  );

  it("passes the loading strategy through to the image", () => {
    const { container } = render(
      <BestUserAvatar
        username={USERNAME}
        avatarUrl={AVATAR_URL}
        size="row"
        loading={LAZY_VALUE}
      />,
    );

    expect(container.querySelector(IMG_SELECTOR)).toHaveAttribute(
      "loading",
      LAZY_VALUE,
    );
  });
});
