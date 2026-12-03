import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GoodPractices } from "./good-practices";

describe("GoodPractices", () => {
  it("shows the approved advice and keeps the illustrations", () => {
    const { container } = render(<GoodPractices />);

    expect(
      screen.getByRole("heading", {
        name: "Una IA aduladora te diría:",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "¿A quién le pasa?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "¿Cómo se apaña ahora?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Prueba antes de construir" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/la gente también dice que irá al gimnasio/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no puede asumir por ti las consecuencias/i),
    ).toBeInTheDocument();
    expect(container.querySelector(".calm-mascot")).toHaveAttribute(
      "src",
      "/assets/grumphya/good-practices-validate-idea.svg",
    );
    expect(container.querySelectorAll(".practice-companion")).toHaveLength(2);
  });
});
