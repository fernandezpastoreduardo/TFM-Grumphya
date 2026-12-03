import "./good-practices.scss";

export function GoodPractices() {
  return (
    <div className="practices-page">
      <section className="practices-intro">
        <h2>Una IA aduladora te diría:</h2>
        <p>
          «¡Idea genial! Hazla realidad con un botón, aunque no tengas ni idea».
          Yo prefiero ahorrarte una aplicación carísima que solo uses tú.
        </p>
        <div className="practice-companions" aria-hidden="true">
          <span className="practice-companion practice-companion-pink" />
          <span className="practice-companion practice-companion-yellow" />
        </div>
      </section>
      <div className="practice-steps">
        <article>
          <span>01</span>
          <div>
            <h2>¿A quién le pasa?</h2>
            <p>
              Pregunta por la última vez que ocurrió el problema y cómo lo
              resolvió. «¿Usarías mi aplicación?» no cuenta: la gente también
              dice que irá al gimnasio.
            </p>
          </div>
          <b aria-hidden="true">⌕</b>
        </article>
        <article>
          <span>02</span>
          <div>
            <h2>¿Cómo se apaña ahora?</h2>
            <p>
              Quizá use otra aplicación, una hoja de cálculo o un apaño con
              cinta adhesiva y esperanza. Averigua qué le falla y si cambiaría
              por tu solución.
            </p>
          </div>
          <b aria-hidden="true">↗</b>
        </article>
        <article>
          <span>03</span>
          <div>
            <h2>Prueba antes de construir</h2>
            <p>
              Enseña un ejemplo u ofrece la solución a unas pocas personas.
              Decide qué resultado te haría seguir. Los cumplidos son gratis;
              desarrollar la aplicación, por desgracia, no.
            </p>
          </div>
          <b aria-hidden="true">✳</b>
        </article>
      </div>
      <aside className="calm-note">
        <img
          className="calm-mascot"
          src="/assets/grumphya/good-practices-validate-idea.svg"
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
        />
        <div>
          <strong>¿Vas a programar con IA?</strong>
          <p>
            Puede escribir código; no puede asumir por ti las consecuencias.
            Revisa y prueba lo que publiques. Si no sabes cómo, pide ayuda antes
            de ponerlo en manos de otras personas.
          </p>
        </div>
      </aside>
    </div>
  );
}
