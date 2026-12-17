import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorstIdeas } from "./worst-ideas";

const WEEKLY_ENDPOINT = "/api/worst-ideas";
const WEEKLY_TAB_NAME = /esta semana/i;
const ALL_TIME_TAB_NAME = /desde el inicio/i;
const WEEKLY_LIST_NAME = "Ranking semanal de ideas rechazadas";
const ALL_TIME_LIST_NAME = "Ranking histórico de ideas rechazadas";
const WEEKLY_CARD_TITLE = "Ideas que necesitan sentarse";
const EMPTY_SLOT_TEXT = "Hueco libre. Que no sea el tuyo.";
const PRIVACY_NOTE = /solo mostramos títulos breves y cantidades/i;
const ERROR_TEXT = /no se ha podido cargar el ranking/i;
const RETRY_BUTTON_NAME = /volver a intentarlo/i;
const MAX_RANKING_ITEMS = 10;
const TAB_SELECTED = "aria-selected";
const TAB_CONTROLS = "aria-controls";
const KEY_ARROW_RIGHT = "{ArrowRight}";
const KEY_ARROW_LEFT = "{ArrowLeft}";
const KEY_HOME = "{Home}";
const KEY_END = "{End}";
const WEEKLY_LOADING_NAME = /cargando el ranking semanal/i;
const WEEKLY_EMPTY_MESSAGE = /esta semana no hay ideas en el ranking/i;
const OVERSIZED_HIDDEN_IDEA_TITLE = "Idea 11";

const WEEKLY_RANKING = [
  { safeTitle: "Una suscripción a los lunes", weeklyCount: 4 },
  { safeTitle: "Una app para ordenar calcetines", weeklyCount: 1 },
];
const ALL_TIME_RANKING = [
  { safeTitle: "La red social de las tostadoras", count: 14 },
  { safeTitle: "Una app para ordenar calcetines", count: 8 },
];
// Eleven ideas: the eleventh is hidden and holds the highest count, so bars
// must scale against the visible maximum (8), not the hidden one (16).
const OVERSIZED_RANKING = [
  { safeTitle: "Idea 1", weeklyCount: 8 },
  { safeTitle: "Idea 2", weeklyCount: 4 },
  ...Array.from({ length: 8 }, (_, index) => ({
    safeTitle: `Idea ${index + 3}`,
    weeklyCount: 1,
  })),
  { safeTitle: OVERSIZED_HIDDEN_IDEA_TITLE, weeklyCount: 16 },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockRankings(weekly: unknown, allTime: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        jsonResponse(String(input).endsWith("/all-time") ? allTime : weekly),
      ),
    ),
  );
}

function getVisiblePanel() {
  return screen.getByRole("tabpanel");
}

describe("WorstIdeas ranking card", () => {
  beforeEach(() => {
    mockRankings(WEEKLY_RANKING, ALL_TIME_RANKING);
  });

  it("renders one ranking card with two accessible tabs, weekly selected first", async () => {
    render(<WorstIdeas />);

    expect(
      await screen.findByRole("region", { name: WEEKLY_CARD_TITLE }),
    ).toBeInTheDocument();
    const tablist = screen.getByRole("tablist");
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(screen.getByRole("tab", { name: WEEKLY_TAB_NAME })).toHaveAttribute(
      TAB_SELECTED,
      "true",
    );
    expect(
      screen.getByRole("tab", { name: ALL_TIME_TAB_NAME }),
    ).toHaveAttribute(TAB_SELECTED, "false");
  });

  it("links each tab to its panel and labels the panel with its tab", async () => {
    render(<WorstIdeas />);

    const weeklyTab = await screen.findByRole("tab", {
      name: WEEKLY_TAB_NAME,
    });
    const panel = getVisiblePanel();
    expect(weeklyTab).toHaveAttribute(TAB_CONTROLS, panel.id);
    expect(panel).toHaveAttribute("aria-labelledby", weeklyTab.id);
  });

  it("shows how many ideas each tab holds once its ranking has loaded", async () => {
    render(<WorstIdeas />);

    expect(
      await screen.findByRole("tab", { name: /esta semana.*2/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /desde el inicio.*2/i }),
    ).toBeInTheDocument();
  });

  it("switches to the all-time ranking when the user selects its tab", async () => {
    render(<WorstIdeas />);
    await screen.findByRole("tab", { name: WEEKLY_TAB_NAME });

    await userEvent.click(screen.getByRole("tab", { name: ALL_TIME_TAB_NAME }));

    expect(
      screen.getByRole("tab", { name: ALL_TIME_TAB_NAME }),
    ).toHaveAttribute(TAB_SELECTED, "true");
    expect(getVisiblePanel()).toContainElement(
      screen.getByText("La red social de las tostadoras"),
    );
    expect(
      screen.queryByRole("list", { name: WEEKLY_LIST_NAME }),
    ).not.toBeInTheDocument();
  });

  it("moves between tabs with the arrow keys and keeps only the selected tab in the tab order", async () => {
    render(<WorstIdeas />);
    const weeklyTab = await screen.findByRole("tab", {
      name: WEEKLY_TAB_NAME,
    });
    const allTimeTab = screen.getByRole("tab", { name: ALL_TIME_TAB_NAME });
    expect(weeklyTab).toHaveAttribute("tabindex", "0");
    expect(allTimeTab).toHaveAttribute("tabindex", "-1");

    weeklyTab.focus();
    await userEvent.keyboard(KEY_ARROW_RIGHT);

    expect(allTimeTab).toHaveFocus();
    expect(allTimeTab).toHaveAttribute(TAB_SELECTED, "true");
    expect(allTimeTab).toHaveAttribute("tabindex", "0");
    expect(weeklyTab).toHaveAttribute("tabindex", "-1");

    await userEvent.keyboard(KEY_ARROW_LEFT);

    expect(weeklyTab).toHaveFocus();
    expect(weeklyTab).toHaveAttribute(TAB_SELECTED, "true");
  });

  it("opens on the all-time tab when the weekly ranking loads empty and the user has not chosen", async () => {
    mockRankings([], ALL_TIME_RANKING);
    render(<WorstIdeas />);

    expect(
      await screen.findByRole("tab", { name: ALL_TIME_TAB_NAME }),
    ).toHaveAttribute(TAB_SELECTED, "true");
    expect(screen.getByRole("tab", { name: WEEKLY_TAB_NAME })).toHaveAttribute(
      TAB_SELECTED,
      "false",
    );
    expect(
      await screen.findByRole("list", { name: ALL_TIME_LIST_NAME }),
    ).toBeInTheDocument();
  });

  it("keeps the weekly tab when the user chose it before the empty weekly ranking arrived", async () => {
    let resolveWeekly: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).endsWith("/all-time")
          ? Promise.resolve(jsonResponse(ALL_TIME_RANKING))
          : new Promise<Response>((resolve) => {
              resolveWeekly = resolve;
            }),
      ),
    );
    render(<WorstIdeas />);

    await userEvent.click(screen.getByRole("tab", { name: WEEKLY_TAB_NAME }));
    resolveWeekly(jsonResponse([]));

    expect(
      await screen.findByText(/esta semana no hay ideas en el ranking/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: WEEKLY_TAB_NAME })).toHaveAttribute(
      TAB_SELECTED,
      "true",
    );
  });

  it("always renders ten positions, leaving unused ones as free slots", async () => {
    render(<WorstIdeas />);

    const list = await screen.findByRole("list", { name: WEEKLY_LIST_NAME });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(MAX_RANKING_ITEMS);
    expect(within(list).getAllByText(EMPTY_SLOT_TEXT)).toHaveLength(
      MAX_RANKING_ITEMS - WEEKLY_RANKING.length,
    );
  });

  it("pins the first three positions and keeps the rest compact", async () => {
    render(<WorstIdeas />);

    const list = await screen.findByRole("list", { name: WEEKLY_LIST_NAME });
    const items = within(list).getAllByRole("listitem");
    items.forEach((item, index) => {
      expect(item.classList.contains("is-pinned")).toBe(index < 3);
    });
  });

  it("uses 'vez' for one reception and 'veces' for several", async () => {
    render(<WorstIdeas />);

    const list = await screen.findByRole("list", { name: WEEKLY_LIST_NAME });
    expect(within(list).getByText("4 veces")).toBeInTheDocument();
    expect(within(list).getByText("1 vez")).toBeInTheDocument();
  });

  it("scales each bar against the most repeated idea of the ranking", async () => {
    render(<WorstIdeas />);

    const list = await screen.findByRole("list", { name: WEEKLY_LIST_NAME });
    const [firstItem, secondItem] = within(list).getAllByRole("listitem");
    const firstBar = firstItem.querySelector(".ranking-bar-fill");
    const secondBar = secondItem.querySelector(".ranking-bar-fill");
    expect(firstBar).toHaveStyle({ width: "100%" });
    expect(secondBar).toHaveStyle({ width: "25%" });
    expect(firstItem.querySelector(".ranking-bar")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("shows one decorative cross and one privacy note for the whole card", async () => {
    render(<WorstIdeas />);
    await screen.findByRole("list", { name: WEEKLY_LIST_NAME });

    expect(screen.getAllByText("✕")).toHaveLength(1);
    expect(screen.getAllByText(PRIVACY_NOTE)).toHaveLength(1);
  });

  it("shows a retryable error inside the selected panel and reloads that ranking", async () => {
    let weeklyRequests = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).endsWith("/all-time")) {
        return Promise.resolve(jsonResponse(ALL_TIME_RANKING));
      }
      weeklyRequests += 1;
      return weeklyRequests === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(jsonResponse(WEEKLY_RANKING));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<WorstIdeas />);

    expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_TEXT);
    expect(getVisiblePanel()).toContainElement(screen.getByRole("alert"));
    await userEvent.click(
      screen.getByRole("button", { name: RETRY_BUTTON_NAME }),
    );

    expect(
      await screen.findByRole("list", { name: WEEKLY_LIST_NAME }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      WEEKLY_ENDPOINT,
      expect.objectContaining({ credentials: "omit" }),
    );
  });

  it("shows the empty message inside the panel when the selected ranking is empty", async () => {
    mockRankings(WEEKLY_RANKING, []);
    render(<WorstIdeas />);
    await screen.findByRole("list", { name: WEEKLY_LIST_NAME });

    await userEvent.click(screen.getByRole("tab", { name: ALL_TIME_TAB_NAME }));

    expect(
      await screen.findByText(/aún no hay ideas rechazadas para inaugurar/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("jumps to the first and last tab with Home and End", async () => {
    render(<WorstIdeas />);
    const weeklyTab = await screen.findByRole("tab", { name: WEEKLY_TAB_NAME });
    const allTimeTab = screen.getByRole("tab", { name: ALL_TIME_TAB_NAME });

    allTimeTab.focus();
    await userEvent.keyboard(KEY_HOME);

    expect(weeklyTab).toHaveFocus();
    expect(weeklyTab).toHaveAttribute(TAB_SELECTED, "true");

    await userEvent.keyboard(KEY_END);

    expect(allTimeTab).toHaveFocus();
    expect(allTimeTab).toHaveAttribute(TAB_SELECTED, "true");
  });

  it("shows the weekly loading state, leaves the tab uncounted, and keeps the weekly tab while it is pending", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).endsWith("/all-time")
          ? Promise.resolve(jsonResponse(ALL_TIME_RANKING))
          : new Promise<Response>(() => {}),
      ),
    );
    render(<WorstIdeas />);

    expect(
      screen.getByRole("status", { name: WEEKLY_LOADING_NAME }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: WEEKLY_TAB_NAME }),
    ).toHaveAccessibleName("Esta semana");

    expect(
      await screen.findByRole("tab", { name: /desde el inicio.*2/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: WEEKLY_TAB_NAME })).toHaveAttribute(
      TAB_SELECTED,
      "true",
    );
  });

  it("keeps the weekly tab when the user returns to it by keyboard after the empty fallback", async () => {
    mockRankings([], ALL_TIME_RANKING);
    render(<WorstIdeas />);
    const allTimeTab = await screen.findByRole("tab", {
      name: ALL_TIME_TAB_NAME,
      selected: true,
    });

    allTimeTab.focus();
    await userEvent.keyboard(KEY_ARROW_LEFT);

    expect(screen.getByRole("tab", { name: WEEKLY_TAB_NAME })).toHaveFocus();
    expect(screen.getByRole("tab", { name: WEEKLY_TAB_NAME })).toHaveAttribute(
      TAB_SELECTED,
      "true",
    );
    expect(await screen.findByText(WEEKLY_EMPTY_MESSAGE)).toBeInTheDocument();
  });

  it("keeps the weekly tab and its retry action when the weekly request fails, even if all-time has ideas", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).endsWith("/all-time")
          ? Promise.resolve(jsonResponse(ALL_TIME_RANKING))
          : Promise.reject(new Error("offline")),
      ),
    );
    render(<WorstIdeas />);

    expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_TEXT);
    expect(screen.getByRole("tab", { name: WEEKLY_TAB_NAME })).toHaveAttribute(
      TAB_SELECTED,
      "true",
    );
    expect(getVisiblePanel()).toContainElement(screen.getByRole("alert"));
  });

  it("shows a retryable error in the all-time panel once the user selects it", async () => {
    let allTimeRequests = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (!String(input).endsWith("/all-time")) {
          return Promise.resolve(jsonResponse(WEEKLY_RANKING));
        }
        allTimeRequests += 1;
        return allTimeRequests === 1
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(jsonResponse(ALL_TIME_RANKING));
      }),
    );
    render(<WorstIdeas />);
    await userEvent.click(
      await screen.findByRole("tab", { name: ALL_TIME_TAB_NAME }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_TEXT);
    expect(getVisiblePanel()).toContainElement(screen.getByRole("alert"));

    await userEvent.click(
      screen.getByRole("button", { name: RETRY_BUTTON_NAME }),
    );

    expect(
      await screen.findByRole("list", { name: ALL_TIME_LIST_NAME }),
    ).toBeInTheDocument();
  });

  it("shows at most ten ideas and scales bars against the most repeated visible idea", async () => {
    mockRankings(OVERSIZED_RANKING, ALL_TIME_RANKING);
    render(<WorstIdeas />);

    const list = await screen.findByRole("list", { name: WEEKLY_LIST_NAME });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(MAX_RANKING_ITEMS);
    expect(
      within(list).queryByText(OVERSIZED_HIDDEN_IDEA_TITLE),
    ).not.toBeInTheDocument();
    expect(within(list).queryByText(EMPTY_SLOT_TEXT)).not.toBeInTheDocument();
    expect(items[0].querySelector(".ranking-bar-fill")).toHaveStyle({
      width: "100%",
    });
    expect(items[1].querySelector(".ranking-bar-fill")).toHaveStyle({
      width: "50%",
    });
  });

  it("keeps the personal history in its own aside next to the ranking", async () => {
    render(<WorstIdeas />);

    const rankingCard = await screen.findByRole("region", {
      name: WEEKLY_CARD_TITLE,
    });
    expect(
      screen.getByRole("complementary", { name: "Tu historial" }),
    ).toBeInTheDocument();
    expect(rankingCard.parentElement).toBe(
      screen.getByRole("complementary", { name: "Tu historial" }).parentElement,
    );
    expect(
      await screen.findByRole("heading", {
        name: "Tú también tienes tus pinitos.",
      }),
    ).toBeInTheDocument();
  });
});
