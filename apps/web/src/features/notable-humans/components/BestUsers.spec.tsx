import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BestUsers } from "./BestUsers";
import {
  BEST_USERS_FREE_PODIUM_TEXT,
  BEST_USERS_FREE_SLOT_TEXT,
  BEST_USERS_LIST_LABEL,
  BEST_USERS_RETRY_LABEL,
} from "./BestUsers.constants";

const AVATAR_URL = "/api/avatars/00000000-0000-4000-8000-000000000001.webp";
const SLOT_COUNT = 10;
const PODIUM_SLOT_COUNT = 3;
const LOADING_LABEL = "Cargando la clasificación";
const SKELETON_SLOT_SELECTOR = ".humans-ranking > .is-skeleton";
const TIED_POSITION_LABEL = "Puesto 4, empate.";
const FIRST_POSITION_LABEL = "Puesto 1.";
const TIED_THIRD_LABEL = "Puesto 3, empate.";
const BOARD_SELECTOR = ".humans-ranking-board";
const ARIA_LABEL_ATTR = "aria-label";
const LAZY_ATTR_VALUE = "lazy";
const PODIUM_AVATAR_SIZE = "112";
const ROW_AVATAR_SIZE = "40";
const LAZY_FROM_POSITION = 6;

const USERS = [
  { username: "laura_critica", approvedIdeasCount: 18 },
  { username: "pablo_sin_pitch", approvedIdeasCount: 13 },
  { username: "marta_beta", approvedIdeasCount: 9 },
];

const TIED_COUNTS = [28, 20, 8, 3, 3, 2, 2, 1];
const tiedUsers = () =>
  TIED_COUNTS.map((approvedIdeasCount, index) => ({
    username: `persona${index + 1}`,
    approvedIdeasCount,
  }));

const renderList = (
  users: {
    username: string;
    approvedIdeasCount: number;
    avatarUrl?: string | null;
  }[],
) =>
  render(<BestUsers state={{ status: "success", users }} onRetry={vi.fn()} />);

const getRankingList = () =>
  screen.getByRole("list", { name: BEST_USERS_LIST_LABEL });

describe("BestUsers", () => {
  it("uses a public avatar at podium size when an account has one", () => {
    renderList([{ ...USERS[0]!, avatarUrl: AVATAR_URL }]);

    const avatar = getRankingList().querySelector("img");
    expect(avatar).toHaveAttribute("src", AVATAR_URL);
    expect(avatar).toHaveAttribute("width", PODIUM_AVATAR_SIZE);
    expect(avatar).toHaveAttribute("height", PODIUM_AVATAR_SIZE);
    expect(avatar).toHaveAttribute("decoding", "async");
  });

  it("renders the first three users as podium places in DOM order", () => {
    renderList(USERS);

    const items = within(getRankingList()).getAllByRole("listitem");
    expect(items).toHaveLength(SLOT_COUNT);
    expect(items[0]).toHaveClass("is-first");
    expect(within(items[0]!).getByText("@laura_critica")).toBeInTheDocument();
    expect(within(items[1]!).getByText("@pablo_sin_pitch")).toBeInTheDocument();
    expect(within(items[2]!).getByText("@marta_beta")).toBeInTheDocument();
    expect(items[0]).toHaveTextContent("18 aprobadas");
  });

  it("keeps ten fixed slots and fills the missing ones with free places", () => {
    renderList(USERS);

    const items = within(getRankingList()).getAllByRole("listitem");
    const freeRows = SLOT_COUNT - USERS.length;
    expect(screen.getAllByText(BEST_USERS_FREE_SLOT_TEXT)).toHaveLength(
      freeRows,
    );
    expect(items[SLOT_COUNT - 1]).toHaveTextContent(BEST_USERS_FREE_SLOT_TEXT);
  });

  it("labels empty podium places as free without a user", () => {
    renderList([USERS[0]!]);

    expect(screen.getAllByText(BEST_USERS_FREE_PODIUM_TEXT)).toHaveLength(
      PODIUM_SLOT_COUNT - 1,
    );
  });

  it("shares a position between tied users and skips the next one", () => {
    renderList(tiedUsers());

    const items = within(getRankingList()).getAllByRole("listitem");
    const tiedItem = items[3]!;
    expect(within(tiedItem).getByText("4=")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(within(tiedItem).getByText(TIED_POSITION_LABEL)).toBeInTheDocument();
    expect(
      within(items[4]!).getByText(TIED_POSITION_LABEL),
    ).toBeInTheDocument();
    expect(within(items[5]!).getByText("6=")).toBeInTheDocument();
    expect(within(items[7]!).getByText("8")).toBeInTheDocument();
  });

  it("shares the third podium place with a row when the tie crosses the podium", () => {
    renderList([
      { username: "persona1", approvedIdeasCount: 10 },
      { username: "persona2", approvedIdeasCount: 8 },
      { username: "persona3", approvedIdeasCount: 5 },
      { username: "persona4", approvedIdeasCount: 5 },
      { username: "persona5", approvedIdeasCount: 3 },
    ]);

    const items = within(getRankingList()).getAllByRole("listitem");
    expect(items[2]).toHaveClass("is-podium-3");
    expect(within(items[2]!).getByText("3=")).toBeInTheDocument();
    expect(items[3]).not.toHaveClass("is-podium-3");
    expect(within(items[3]!).getByText("3=")).toBeInTheDocument();
    expect(within(items[3]!).getByText(TIED_THIRD_LABEL)).toBeInTheDocument();
    expect(within(items[4]!).getByText("5")).toBeInTheDocument();
  });

  it("keeps the same board container for every state", () => {
    const { container, rerender } = render(
      <BestUsers state={{ status: "loading" }} onRetry={vi.fn()} />,
    );
    const board = container.querySelector(BOARD_SELECTOR);
    expect(board).not.toBeNull();

    rerender(<BestUsers state={{ status: "empty" }} onRetry={vi.fn()} />);
    expect(container.querySelector(BOARD_SELECTOR)).toBe(board);

    rerender(<BestUsers state={{ status: "error" }} onRetry={vi.fn()} />);
    expect(container.querySelector(BOARD_SELECTOR)).toBe(board);
  });

  it("names the position with visually hidden text instead of a span label", () => {
    renderList(USERS);

    const list = getRankingList();
    expect(within(list).getByText(FIRST_POSITION_LABEL)).toBeInTheDocument();
    expect(list.querySelectorAll(`span[${ARIA_LABEL_ATTR}]`)).toHaveLength(0);
  });

  it("uses a single initial letter when the avatar image fails", () => {
    renderList([{ ...USERS[0]!, avatarUrl: AVATAR_URL }]);

    const avatar = getRankingList().querySelector("img")!;
    fireEvent.error(avatar);

    expect(getRankingList().querySelector("img")).toBeNull();
    expect(screen.getByText("L")).toHaveAttribute("aria-hidden", "true");
  });

  it("loads avatars lazily from the sixth position onwards", () => {
    const users = Array.from({ length: LAZY_FROM_POSITION }, (_, index) => ({
      username: `user${index + 1}`,
      approvedIdeasCount: 20 - index,
      avatarUrl: AVATAR_URL,
    }));
    renderList(users);

    const images = getRankingList().querySelectorAll("img");
    expect(images[LAZY_FROM_POSITION - 2]).not.toHaveAttribute(
      "loading",
      LAZY_ATTR_VALUE,
    );
    expect(images[LAZY_FROM_POSITION - 1]).toHaveAttribute(
      "loading",
      LAZY_ATTR_VALUE,
    );
    expect(images[LAZY_FROM_POSITION - 1]).toHaveAttribute(
      "width",
      ROW_AVATAR_SIZE,
    );
  });

  it("shows empty, loading and retryable error states", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <BestUsers state={{ status: "loading" }} onRetry={onRetry} />,
    );
    expect(
      screen.getByRole("status", { name: LOADING_LABEL }),
    ).toBeInTheDocument();

    rerender(<BestUsers state={{ status: "empty" }} onRetry={onRetry} />);
    expect(
      screen.getByText(/aún no hay humanos notables/i),
    ).toBeInTheDocument();

    rerender(<BestUsers state={{ status: "error" }} onRetry={onRetry} />);
    await user.click(
      screen.getByRole("button", { name: BEST_USERS_RETRY_LABEL }),
    );
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("reserves the ten slots in the loading skeleton from the first render", () => {
    render(<BestUsers state={{ status: "loading" }} onRetry={vi.fn()} />);

    const skeleton = screen.getByRole("status", { name: LOADING_LABEL });
    expect(skeleton.querySelectorAll(SKELETON_SLOT_SELECTOR)).toHaveLength(
      SLOT_COUNT,
    );
  });

  it("never renders more than ten entries", () => {
    const users = Array.from({ length: 12 }, (_, index) => ({
      username: `user-${index + 1}`,
      approvedIdeasCount: 12 - index,
    }));
    renderList(users);

    const list = getRankingList();
    expect(within(list).getAllByRole("listitem")).toHaveLength(SLOT_COUNT);
    expect(within(list).queryByText("@user-11")).not.toBeInTheDocument();
  });
});
