import { ROAST_PLAN_CALLOUT_IMAGE } from "./roast-plan-callout.constants";

export function RoastPlanCallout() {
  return (
    <aside className="roast-aside">
      <img
        className="aside-creature"
        src={ROAST_PLAN_CALLOUT_IMAGE.src}
        srcSet={ROAST_PLAN_CALLOUT_IMAGE.srcSet}
        sizes={ROAST_PLAN_CALLOUT_IMAGE.sizes}
        width={ROAST_PLAN_CALLOUT_IMAGE.width}
        height={ROAST_PLAN_CALLOUT_IMAGE.height}
        loading="lazy"
        decoding="async"
        alt=""
        aria-hidden="true"
      />
      <h2>¿Te has quedado con ganas?</h2>
      <p>
        El plan Faltón amplía tus envíos diarios. Once, sí. A alguien le hizo
        gracia el número.
      </p>
      <a className="primary-submit-button standard-button" href="/precios">
        Ver el plan Faltón
      </a>
      <p className="privacy-footnote">
        No uses esto para enviar datos personales. Una cookie recuerda tus tres
        envíos gratuitos y una señal temporal derivada de la IP ayuda a frenar
        abusos.
      </p>
    </aside>
  );
}
