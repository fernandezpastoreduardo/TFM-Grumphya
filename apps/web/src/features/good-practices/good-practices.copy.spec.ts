import { describe, expect, it } from "vitest";
import {
  GOOD_PRACTICES_CTA_LABEL,
  GOOD_PRACTICES_CTA_HREF,
  GOOD_PRACTICES_CTA_TEXT,
  GOOD_PRACTICES_FLATTERER_QUOTE,
  GOOD_PRACTICES_HERO_IMAGE_SRC,
  GOOD_PRACTICES_NOTE_BODY,
  GOOD_PRACTICES_NOTE_TITLE,
  GOOD_PRACTICES_PAGE_INTRO,
  GOOD_PRACTICES_PAGE_TITLE,
  GOOD_PRACTICES_QUOTE_LABEL,
  GOOD_PRACTICES_REPLY_TEXT,
  GOOD_PRACTICES_STEPS,
} from "./good-practices.constants";

// Texto original de la primera entrega (HEAD), antes de separar la cita y la respuesta.
const ORIGINAL_FLATTERER_PARAGRAPH =
  '"¡Idea genial! Hazla realidad con un botón, aunque no tengas ni idea". Yo prefiero ahorrarte una aplicación carísima que solo uses tú.';

describe("good practices copy", () => {
  it("keeps the page title and intro word for word", () => {
    expect(GOOD_PRACTICES_PAGE_TITLE).toBe("Perspectiva");
    expect(GOOD_PRACTICES_PAGE_INTRO).toBe(
      "Preguntas incómodas antes de gastar tiempo y dinero.",
    );
  });

  it("defines the closing call to action", () => {
    expect(GOOD_PRACTICES_CTA_TEXT).toBe("¿Ya tienes las respuestas?");
    expect(GOOD_PRACTICES_CTA_LABEL).toBe("Evaluar una idea");
    expect(GOOD_PRACTICES_CTA_HREF).toBe("/");
    expect(GOOD_PRACTICES_HERO_IMAGE_SRC).toBe(
      "/assets/grumphya/good-practices-checklist.svg",
    );
  });

  it("locks the quote label, the quote and the reply word for word", () => {
    expect(GOOD_PRACTICES_QUOTE_LABEL).toBe("Una IA aduladora te diría:");
    expect(GOOD_PRACTICES_FLATTERER_QUOTE).toBe(
      '"¡Idea genial! Hazla realidad con un botón, aunque no tengas ni idea".',
    );
    expect(GOOD_PRACTICES_REPLY_TEXT).toBe(
      "Yo prefiero ahorrarte una aplicación carísima que solo uses tú.",
    );
  });

  it("splits the original flatterer paragraph without losing or changing any character", () => {
    expect(
      `${GOOD_PRACTICES_FLATTERER_QUOTE} ${GOOD_PRACTICES_REPLY_TEXT}`,
    ).toBe(ORIGINAL_FLATTERER_PARAGRAPH);
  });

  it("locks the three steps with their numbers, titles and paragraphs word for word", () => {
    expect(GOOD_PRACTICES_STEPS).toEqual([
      {
        number: "01",
        title: "¿A quién le pasa?",
        body: 'Pregunta por la última vez que ocurrió el problema y cómo lo resolvió. "¿Usarías mi aplicación?" no cuenta: la gente también dice que irá al gimnasio.',
      },
      {
        number: "02",
        title: "¿Cómo se apaña ahora?",
        body: "Quizá use otra aplicación, una hoja de cálculo o un apaño con cinta adhesiva y esperanza. Averigua qué le falla y si cambiaría por tu solución.",
      },
      {
        number: "03",
        title: "Prueba antes de construir",
        body: "Enseña un ejemplo u ofrece la solución a unas pocas personas. Decide qué resultado te haría seguir. Los cumplidos son gratis; desarrollar la aplicación, por desgracia, no.",
      },
    ]);
  });

  it("locks the AI note title and text word for word", () => {
    expect(GOOD_PRACTICES_NOTE_TITLE).toBe("¿Vas a programar con IA?");
    expect(GOOD_PRACTICES_NOTE_BODY).toBe(
      "Puede escribir código; no puede asumir por ti las consecuencias. Revisa y prueba lo que publiques. Si no sabes cómo, pide ayuda antes de ponerlo en manos de otras personas.",
    );
  });
});
