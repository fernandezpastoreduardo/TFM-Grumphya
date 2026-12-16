export const COOKIE_NOTICE_TITLE = "Ni galletitas ni galletitos";
export const COOKIE_NOTICE_COPY =
  "Aquí no usamos cookies que no sean técnicas ni vendemos datos a nadie.";
export const NOTICE_ACKNOWLEDGED_KEY =
  "grumphya.privacy-notice.acknowledged.v1";
// Set on <html> by the inline head script and by the component; hides the notice for returning visitors before paint.
export const COOKIE_NOTICE_ACKNOWLEDGED_CLASS = "cookie-notice-acknowledged";
export const COOKIE_NOTICE_IMAGE_ALT =
  "Grumphya le da una patada a una galleta";
export const COOKIE_NOTICE_IMAGE_SRC = "/assets/grumphya/cookie-kick-188.webp";
export const COOKIE_NOTICE_IMAGE_SRCSET =
  "/assets/grumphya/cookie-kick-188.webp 188w, /assets/grumphya/cookie-kick-376.webp 376w, /assets/grumphya/cookie-kick.webp 570w";
export const COOKIE_NOTICE_IMAGE_WIDTH_PX = 285;
export const COOKIE_NOTICE_IMAGE_HEIGHT_PX = 190;
export const COOKIE_NOTICE_IMAGE_DESKTOP_WIDTH_PX = 225;
export const COOKIE_NOTICE_SMALL_SCREEN_QUERY = "(max-width: 640px)";
// Mirrors the small-screen width in cookie-notice.scss; keeps the mascot from dominating the first viewport.
export const COOKIE_NOTICE_MOBILE_IMAGE_WIDTH_PX = 96;
export const COOKIE_NOTICE_IMAGE_SIZES = `${COOKIE_NOTICE_SMALL_SCREEN_QUERY} ${COOKIE_NOTICE_MOBILE_IMAGE_WIDTH_PX}px, ${COOKIE_NOTICE_IMAGE_DESKTOP_WIDTH_PX}px`;
