import { describe, expect, it } from "vitest";
import {
  SENDING_HELP_TEXT,
  UNLIMITED_HELP_TEXT,
} from "./roast-input.constants";
import { getRoastHelpText } from "./roast-input.text";

const FREE_DESCRIPTION = "envíos gratuitos restantes";

describe("getRoastHelpText", () => {
  it("describes the remaining quota without repeating the counter", () => {
    expect(getRoastHelpText(false, 2, 3, FREE_DESCRIPTION)).toBe(
      "Te quedan 2 de 3 envíos gratuitos restantes.",
    );
  });

  it("explains that a message is being sent", () => {
    expect(getRoastHelpText(true, 2, 3, FREE_DESCRIPTION)).toBe(
      SENDING_HELP_TEXT,
    );
  });

  it("returns no text while the remaining quota is unknown", () => {
    expect(getRoastHelpText(false, null, 3, FREE_DESCRIPTION)).toBeNull();
  });

  it("uses the unlimited text for an admin quota", () => {
    expect(
      getRoastHelpText(false, 0, Number.POSITIVE_INFINITY, FREE_DESCRIPTION),
    ).toBe(UNLIMITED_HELP_TEXT);
  });
});
