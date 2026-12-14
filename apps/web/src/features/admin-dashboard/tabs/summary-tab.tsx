import type { DashboardData } from "../admin-dashboard.models";
import { EUR, EUR_COST } from "../admin-dashboard-formatters";
import { Metric } from "../components/admin-dashboard-charts";
import type { AdminTab } from "../admin-dashboard.navigation";

const SUMMARY_LINKS = [
  { tab: "finance", label: "Ver finanzas" },
  { tab: "security", label: "Revisar seguridad y errores" },
  { tab: "analytics", label: "Explorar analítica" },
  { tab: "contacts", label: "Abrir contacto" },
] as const satisfies ReadonlyArray<{ tab: AdminTab; label: string }>;

export function SummaryTab({
  data,
  messageCount,
  onSelectTab,
}: {
  data: DashboardData;
  messageCount: number;
  onSelectTab: (tab: AdminTab) => void;
}) {
  return (
    <div className="admin-summary">
      <section className="admin-metrics" aria-label="Indicadores principales">
        <Metric
          title="Ingresos simulados · semana"
          value={EUR.format(data.revenue.weeklyEur)}
        />
        <Metric
          title="Ingresos simulados · total"
          value={EUR.format(data.revenue.totalEur)}
        />
        <Metric
          title="Coste IA estimado · semana"
          value={EUR_COST.format(
            data.estimatedAiCost.weeklyUsd * data.annualFinance.usdToEurRate,
          )}
        />
        <Metric
          title="Grupos de errores 5xx"
          value={String(data.errors.length)}
        />
        <Metric title="Mensajes recientes" value={String(messageCount)} />
      </section>
      <nav
        className="admin-dashboard-card admin-summary-links"
        aria-label="Ir a una sección"
      >
        <h2>¿Qué toca revisar?</h2>
        <ul>
          {SUMMARY_LINKS.map((link) => (
            <li key={link.tab}>
              <button type="button" onClick={() => onSelectTab(link.tab)}>
                {link.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <p className="admin-dashboard-note">
        Los ingresos son simulados. El coste de IA es una estimación; consulta
        Ingresos y costes para ver su desglose y limitaciones.
      </p>
    </div>
  );
}
