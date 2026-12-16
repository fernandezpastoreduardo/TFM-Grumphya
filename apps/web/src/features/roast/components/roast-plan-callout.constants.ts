const CALLOUT_ASSET_PATH = "/assets/grumphya/roast-plan-callout";

export const ROAST_PLAN_CALLOUT_IMAGE = {
  src: `${CALLOUT_ASSET_PATH}-440.webp`,
  srcSet: `${CALLOUT_ASSET_PATH}-220.webp 220w, ${CALLOUT_ASSET_PATH}-440.webp 440w`,
  sizes: "(max-width: 640px) 110px, 172px",
  width: 220,
  height: 176,
} as const;
