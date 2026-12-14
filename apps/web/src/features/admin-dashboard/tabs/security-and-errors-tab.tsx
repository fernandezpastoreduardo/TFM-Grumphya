import type { DashboardData } from "../admin-dashboard.models";
import { DATE } from "../admin-dashboard-formatters";
import { getApplicationErrorLabel } from "../application-error-labels";
import { SecurityTab } from "./operations-tabs";

export function SecurityAndErrorsTab({ data }: { data: DashboardData }) {
  return (
    <>
      <SecurityTab data={data} />
      <section
        className="admin-dashboard-card"
        aria-labelledby="admin-errors-title"
      >
        <h2 id="admin-errors-title">Errores de servidor · HTTP 5xx</h2>
        {data.errors.length ? (
          <div className="admin-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Error y diagnóstico</th>
                  <th scope="col">Esta semana</th>
                  <th scope="col">Total</th>
                  <th scope="col">Última vez</th>
                </tr>
              </thead>
              <tbody>
                {data.errors.map((error) => (
                  <tr
                    key={[
                      error.code,
                      error.latestDiagnosticCode ?? "none",
                    ].join(":")}
                  >
                    <th scope="row">
                      <a
                        href={`/panel-control?error=${encodeURIComponent(error.latestEventId)}`}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {getApplicationErrorLabel(
                          error.code,
                          error.latestDiagnosticCode,
                        )}
                      </a>
                      {error.latestDiagnosticCode ? (
                        <div>
                          <code>{error.latestDiagnosticCode}</code>
                        </div>
                      ) : null}
                    </th>
                    <td>{error.weeklyCount}</td>
                    <td>{error.totalCount}</td>
                    <td>
                      <time dateTime={error.lastOccurredAt}>
                        {DATE.format(new Date(error.lastOccurredAt))}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No hay errores de servidor registrados.</p>
        )}
      </section>
    </>
  );
}
