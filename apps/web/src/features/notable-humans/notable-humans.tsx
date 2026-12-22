import { BestUsers } from "./components/BestUsers";
import {
  NOTABLE_HUMANS_CTA_HREF,
  NOTABLE_HUMANS_CTA_LABEL,
  NOTABLE_HUMANS_CTA_TEXT,
} from "./notable-humans.constants";
import { useBestUsers } from "./use-best-users";
import "./notable-humans.scss";

export function NotableHumans() {
  const { state, retry } = useBestUsers();

  return (
    <div className="humans-layout">
      <section
        className="content-card humans-card"
        aria-labelledby="humans-rank-title"
      >
        <div className="content-card-heading">
          <div>
            <span className="eyebrow">Clasificación actual</span>
            <h2 id="humans-rank-title">La gente que sí miró antes de saltar</h2>
          </div>
        </div>
        <BestUsers state={state} onRetry={retry} />
        <div className="humans-cta">
          <p>{NOTABLE_HUMANS_CTA_TEXT}</p>
          <a
            className="primary-submit-button standard-button"
            href={NOTABLE_HUMANS_CTA_HREF}
          >
            {NOTABLE_HUMANS_CTA_LABEL}
          </a>
        </div>
        <p className="privacy-footnote">
          Tus ideas aprobadas siguen siendo privadas. En esta clasificación solo
          mostramos alias y número de aprobaciones.
        </p>
      </section>
    </div>
  );
}
