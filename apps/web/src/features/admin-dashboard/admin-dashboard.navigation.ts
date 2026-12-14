export const ADMIN_TABS = [
  { id: "summary", label: "Resumen" },
  { id: "finance", label: "Ingresos y costes" },
  { id: "security", label: "Seguridad y errores" },
  { id: "analytics", label: "Analítica" },
  { id: "contacts", label: "Contacto" },
] as const;

export type AdminTab = (typeof ADMIN_TABS)[number]["id"];

export function getNextTabIndex(
  currentIndex: number,
  key: string,
): number | null {
  if (key === "ArrowRight") return (currentIndex + 1) % ADMIN_TABS.length;
  if (key === "ArrowLeft")
    return (currentIndex - 1 + ADMIN_TABS.length) % ADMIN_TABS.length;
  if (key === "Home") return 0;
  if (key === "End") return ADMIN_TABS.length - 1;
  return null;
}
