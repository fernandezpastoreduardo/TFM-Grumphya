import type { DashboardData } from "../admin-dashboard.models";
import { EUR, EUR_COST } from "../admin-dashboard-formatters";
import {
  ActivePlansChart,
  AiCostChart,
  AnnualFinanceChart,
  CostBreakdown,
  MaximumCostMetric,
  Metric,
} from "../components/admin-dashboard-charts";
import { TelemetryTab } from "./operations-tabs";

export function FinanceTab({ data }: { data: DashboardData }) {
  return (
    <>
      <section
        className="admin-metrics"
        aria-label="Ingresos simulados y costes estimados"
      >
        <Metric
          title="Ingresos simulados · esta semana"
          value={EUR.format(data.revenue.weeklyEur)}
        />
        <Metric
          title="Ingresos simulados · total"
          value={EUR.format(data.revenue.totalEur)}
        />
        <Metric
          title="Coste IA estimado · esta semana"
          value={EUR_COST.format(
            data.estimatedAiCost.weeklyUsd * data.annualFinance.usdToEurRate,
          )}
        />
        <Metric
          title="Coste IA estimado · total"
          value={EUR_COST.format(
            data.estimatedAiCost.totalUsd * data.annualFinance.usdToEurRate,
          )}
        />
        <Metric
          title="Coste medio estimado por cuenta · semana"
          value={EUR_COST.format(
            data.estimatedAiCost.weeklyAveragePerAccountUsd *
              data.annualFinance.usdToEurRate,
          )}
        />
        <Metric
          title="Coste medio estimado por cuenta · total"
          value={EUR_COST.format(
            data.estimatedAiCost.totalAveragePerAccountUsd *
              data.annualFinance.usdToEurRate,
          )}
        />
        <MaximumCostMetric
          title="Coste máximo iluminado"
          cost={data.maximumMonthlyCost.iluminado}
          usdToEurRate={data.annualFinance.usdToEurRate}
        />
        <MaximumCostMetric
          title="Coste máximo faltón"
          cost={data.maximumMonthlyCost.falton}
          usdToEurRate={data.annualFinance.usdToEurRate}
        />
      </section>
      <p className="admin-dashboard-note admin-maximum-cost-note">
        Máximo estimado por cuenta: coste medio de entrada y salida de cada
        operación con precio × {data.maximumMonthlyCost.dailyAttempts} intentos
        al día × {data.maximumMonthlyCost.assumedDaysPerMonth} días de media al
        mes. Solo se cuentan evaluaciones de ideas para Iluminado y mensajes de
        roast para Faltón; otras operaciones de IA quedan fuera de este cálculo.
      </p>
      <p className="admin-dashboard-note admin-ai-cost-note">
        El coste medio por cuenta incluye a usuarios registrados y admins
        activos ({data.estimatedAiCost.activeRegisteredAccountCount} y{" "}
        {data.estimatedAiCost.activeAdminAccountCount}, respectivamente). Los
        usos sin cuenta también forman parte del gasto total y se muestran
        aparte. Eventos sin precio configurado:{" "}
        {data.estimatedAiCost.unpricedUsageEvents}. Los eventos anteriores a
        registrar tokens cacheados no se pueden recalcular con exactitud. Los
        importes históricos conservan la estimación guardada al registrarse y no
        se revaloran al cambiar tarifas. El total es una estimación de uso, no
        la factura de OpenAI.
      </p>
      <section
        className="admin-dashboard-card admin-ai-costs"
        aria-labelledby="admin-ai-costs-title"
      >
        <div className="admin-dashboard-section-heading">
          <div>
            <span className="eyebrow">Costes estimados de IA · EUR</span>
            <h2 id="admin-ai-costs-title">Quién genera el coste</h2>
          </div>
        </div>
        <CostBreakdown
          title="Esta semana"
          costs={data.estimatedAiCost.weeklyByActor}
          usdToEurRate={data.annualFinance.usdToEurRate}
        />
        <CostBreakdown
          title="Acumulado"
          costs={data.estimatedAiCost.totalByActor}
          usdToEurRate={data.annualFinance.usdToEurRate}
        />
        <div className="admin-chart-pair">
          <ActivePlansChart weeks={data.weeklyActivePlans} />
          <AiCostChart
            weeks={data.estimatedAiCost.weeklyTrend}
            usdToEurRate={data.annualFinance.usdToEurRate}
          />
        </div>
      </section>
      <AnnualFinanceChart finance={data.annualFinance} />
      <TelemetryTab data={data} />
    </>
  );
}
