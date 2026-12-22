import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GoodPractices } from "./good-practices";

const ARIA_HIDDEN_SELECTOR = '[aria-hidden="true"]';
const EMPTY_ALT_ATTR = "";
const STEP_COUNT = 3;
const NOTE_HEADING_LEVEL = 3;
const STEP_HEADING_LEVEL = 3;
const SECTION_HEADING_LEVEL = 2;
const CTA_LINK_NAME = "Evaluar una idea";
const CTA_LINK_HREF = "/";
const PINK_COMPANION_SRC = "/assets/grumphya/good-practices-companion-pink.svg";
const YELLOW_COMPANION_SRC =
  "/assets/grumphya/good-practices-companion-yellow.svg";
const NOTE_MASCOT_SRC = "/assets/grumphya/good-practices-validate-idea.svg";

const QUOTE_LABEL = "Una IA aduladora te diría:";
const FLATTERER_QUOTE =
  '"¡Idea genial! Hazla realidad con un botón, aunque no tengas ni idea".';
const GRUMPHYA_REPLY =
  "Yo prefiero ahorrarte una aplicación carísima que solo uses tú.";
const STEP_NUMBERS = ["01", "02", "03"] as const;
const STEP_TITLES = [
  "¿A quién le pasa?",
  "¿Cómo se apaña ahora?",
  "Prueba antes de construir",
] as const;
const STEP_PARAGRAPHS = [
  'Pregunta por la última vez que ocurrió el problema y cómo lo resolvió. "¿Usarías mi aplicación?" no cuenta: la gente también dice que irá al gimnasio.',
  "Quizá use otra aplicación, una hoja de cálculo o un apaño con cinta adhesiva y esperanza. Averigua qué le falla y si cambiaría por tu solución.",
  "Enseña un ejemplo u ofrece la solución a unas pocas personas. Decide qué resultado te haría seguir. Los cumplidos son gratis; desarrollar la aplicación, por desgracia, no.",
] as const;
const NOTE_TITLE = "¿Vas a programar con IA?";
const NOTE_PARAGRAPH =
  "Puede escribir código; no puede asumir por ti las consecuencias. Revisa y prueba lo que publiques. Si no sabes cómo, pide ayuda antes de ponerlo en manos de otras personas.";
const CTA_TEXT = "¿Ya tienes las respuestas?";
const ORIGINAL_FLATTERER_PARAGRAPH =
  '"¡Idea genial! Hazla realidad con un botón, aunque no tengas ni idea". Yo prefiero ahorrarte una aplicación carísima que solo uses tú.';
const REPLY_SELECTOR = ".practice-bubble-reply";
const ARIA_TRUE = "true";
const SECTION_HEADING_COUNT = 1;
const IMAGE_COUNT = 3;

describe("GoodPractices", () => {
  it("renders the approved copy exactly as written", () => {
    render(<GoodPractices />);

    expect(
      screen.getByRole("heading", {
        level: SECTION_HEADING_LEVEL,
        name: QUOTE_LABEL,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(FLATTERER_QUOTE)).toBeInTheDocument();
    expect(screen.getByText(GRUMPHYA_REPLY)).toBeInTheDocument();
    STEP_TITLES.forEach((title) => {
      expect(
        screen.getByRole("heading", { level: STEP_HEADING_LEVEL, name: title }),
      ).toBeInTheDocument();
    });
    STEP_PARAGRAPHS.forEach((paragraph) => {
      expect(screen.getByText(paragraph)).toBeInTheDocument();
    });
    expect(
      screen.getByRole("heading", {
        level: NOTE_HEADING_LEVEL,
        name: NOTE_TITLE,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(NOTE_PARAGRAPH)).toBeInTheDocument();
    expect(screen.getByText(CTA_TEXT)).toBeInTheDocument();
  });

  it("presents the quote as a labelled figure with two voices", () => {
    const { container } = render(<GoodPractices />);

    const figure = container.querySelector("figure");
    expect(figure).not.toBeNull();
    const figureScope = within(figure as HTMLElement);
    expect(
      figureScope.getByRole("heading", {
        level: SECTION_HEADING_LEVEL,
        name: QUOTE_LABEL,
      }),
    ).toBeInTheDocument();
    expect(figureScope.getByRole("blockquote")).toHaveTextContent(
      FLATTERER_QUOTE,
    );
    expect(figureScope.getByText(GRUMPHYA_REPLY)).toBeInTheDocument();
  });

  it("renders the steps as an ordered list of three items with heading titles", () => {
    render(<GoodPractices />);

    const list = screen.getByRole("list");
    expect(list.tagName).toBe("OL");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(STEP_COUNT);
    items.forEach((item, index) => {
      expect(
        within(item).getByRole("heading", {
          level: STEP_HEADING_LEVEL,
          name: STEP_TITLES[index],
        }),
      ).toBeInTheDocument();
      expect(item.querySelector(ARIA_HIDDEN_SELECTOR)).toHaveTextContent(
        STEP_NUMBERS[index],
      );
    });
  });

  it("renders the companions as decorative images with an empty alt", () => {
    const { container } = render(<GoodPractices />);

    const pink = container.querySelector(`img[src="${PINK_COMPANION_SRC}"]`);
    const yellow = container.querySelector(
      `img[src="${YELLOW_COMPANION_SRC}"]`,
    );
    const note = container.querySelector(`img[src="${NOTE_MASCOT_SRC}"]`);
    expect(pink).toHaveAttribute("alt", EMPTY_ALT_ATTR);
    expect(yellow).toHaveAttribute("alt", EMPTY_ALT_ATTR);
    expect(note).toHaveAttribute("alt", EMPTY_ALT_ATTR);
    expect(pink).toHaveAttribute("aria-hidden", "true");
    expect(yellow).toHaveAttribute("aria-hidden", "true");
  });

  it("links the closing call to action to the home page", () => {
    render(<GoodPractices />);

    expect(screen.getByRole("link", { name: CTA_LINK_NAME })).toHaveAttribute(
      "href",
      CTA_LINK_HREF,
    );
  });

  it("renders the closing call to action as a standard button", () => {
    render(<GoodPractices />);

    expect(screen.getByRole("link", { name: CTA_LINK_NAME })).toHaveClass(
      "primary-submit-button",
      "standard-button",
    );
  });

  it("renders the flatterer quote and the reply as the original single paragraph", () => {
    const { container } = render(<GoodPractices />);

    const quote = container.querySelector("blockquote");
    const reply = container.querySelector(REPLY_SELECTOR);
    expect(`${quote?.textContent} ${reply?.textContent}`).toBe(
      ORIGINAL_FLATTERER_PARAGRAPH,
    );
  });

  it("leaves the page title to the hero so the content has no h1", () => {
    const { container } = render(<GoodPractices />);

    expect(container.querySelector("h1")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(
      SECTION_HEADING_COUNT,
    );
  });

  it("hides every image from assistive technology with an empty alt", () => {
    const { container } = render(<GoodPractices />);

    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(IMAGE_COUNT);
    images.forEach((image) => {
      expect(image).toHaveAttribute("alt", EMPTY_ALT_ATTR);
      expect(image).toHaveAttribute("aria-hidden", ARIA_TRUE);
    });
  });
});
