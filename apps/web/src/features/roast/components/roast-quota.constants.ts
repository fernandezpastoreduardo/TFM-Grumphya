export const GLOVE_DISPLAY_MAX = 3;
export const UNLIMITED_SYMBOL = "∞";
export const UNKNOWN_COUNT_TEXT = "…";
export const GLOVE_STATE = {
  AVAILABLE: "available",
  USED: "used",
  PENDING: "pending",
} as const;

// One 28 x 28 unit box, drawn at 28 px, so stroke widths read as pixels.
export const GLOVE_VIEWBOX = "0 0 28 28";
export const GLOVE_FILL = "#e2384d";
export const GLOVE_OUTLINE = "#172123";
export const GLOVE_WHITE = "#ffffff";
const GLOVE_NO_FILL = "none";
const GLOVE_OUTLINE_WIDTH = 1.5;
const GLOVE_STITCH_WIDTH = 1.1;
const GLOVE_HIGHLIGHT_WIDTH = 1.8;
const GLOVE_STITCH_DASH = "1.6 1.4";

export type GloveShape = {
  key: string;
  d: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  strokeDasharray?: string;
};

// Painted in order: thumb behind the mitt, then the white cuff with its stitch line, then the highlight.
export const GLOVE_SHAPES: readonly GloveShape[] = [
  {
    key: "thumb",
    d: "M8.6 10.4C5.2 9.1 2 11.3 2.1 14.6c.1 2.6 2.3 4.2 5.3 3.9l2.8-1.6z",
    fill: GLOVE_FILL,
    stroke: GLOVE_OUTLINE,
    strokeWidth: GLOVE_OUTLINE_WIDTH,
  },
  {
    key: "mitt",
    d: "M7.2 10.2C7.2 5.1 10.4 2 15 2c6.1 0 8.6 4 8.6 10.4v7c0 2.4-1.5 4-3.8 4H10.6c-2 0-3.4-1.4-3.4-3.4z",
    fill: GLOVE_FILL,
    stroke: GLOVE_OUTLINE,
    strokeWidth: GLOVE_OUTLINE_WIDTH,
  },
  {
    key: "cuff",
    d: "M5.6 19.6h17.6c.8 0 1.4.6 1.4 1.4v4c0 .8-.6 1.4-1.4 1.4H5.6c-.8 0-1.4-.6-1.4-1.4v-4c0-.8.6-1.4 1.4-1.4z",
    fill: GLOVE_WHITE,
    stroke: GLOVE_OUTLINE,
    strokeWidth: GLOVE_OUTLINE_WIDTH,
  },
  {
    key: "stitch",
    d: "M8.6 23h10.8",
    fill: GLOVE_NO_FILL,
    stroke: GLOVE_OUTLINE,
    strokeWidth: GLOVE_STITCH_WIDTH,
    strokeDasharray: GLOVE_STITCH_DASH,
  },
  {
    key: "highlight",
    d: "M10.4 8.6c1-1.7 2.8-2.5 4.8-2.3",
    fill: GLOVE_NO_FILL,
    stroke: GLOVE_WHITE,
    strokeWidth: GLOVE_HIGHLIGHT_WIDTH,
  },
];
