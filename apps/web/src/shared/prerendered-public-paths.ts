// Solo las rutas que el bundle de entrada necesita para decidir el comportamiento
// de la app. Los metadatos completos (SEO, estilos, imágenes) viven en
// prerendered-public-routes.json y los usa únicamente el prerender y Vite.
// prerendered-public-paths.spec.ts garantiza que ambas listas coinciden.
export const PRERENDERED_PUBLIC_PATHS: readonly string[] = [
  "/",
  "/lo-peor-de-lo-peor",
  "/descargate",
  "/humanos-notables",
  "/buenas-practicas",
  "/precios",
  "/crear-cuenta/planes",
  "/contacto",
  "/politica-de-privacidad",
  "/terminos-y-condiciones",
  "/acreditaciones/DS-GRUMPHYA-2026-001",
];

const PRERENDERED_PUBLIC_PATH_SET: ReadonlySet<string> = new Set(
  PRERENDERED_PUBLIC_PATHS,
);

export function isPrerenderedPublicPath(path: string): boolean {
  return PRERENDERED_PUBLIC_PATH_SET.has(path);
}
