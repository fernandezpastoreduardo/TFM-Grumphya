const BAG_ASSET_PATH = "/assets/grumphya/descargate-boxing-bag";

export const ROAST_HERO_IMAGE = {
  src: `${BAG_ASSET_PATH}-480.webp`,
  srcSet: `${BAG_ASSET_PATH}-240.webp 240w, ${BAG_ASSET_PATH}-480.webp 480w`,
  sizes: "(max-width: 640px) 112px, 300px",
  width: 480,
  height: 384,
} as const;

export const ROAST_HERO_SWING_CLASS = "roast-hero-image-swing";
