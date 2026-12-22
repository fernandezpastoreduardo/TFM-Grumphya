import {
  GOOD_PRACTICES_CTA_HREF,
  GOOD_PRACTICES_CTA_LABEL,
  GOOD_PRACTICES_CTA_TEXT,
  GOOD_PRACTICES_FLATTERER_COMPANION,
  GOOD_PRACTICES_FLATTERER_QUOTE,
  GOOD_PRACTICES_NOTE_BODY,
  GOOD_PRACTICES_NOTE_MASCOT_SRC,
  GOOD_PRACTICES_NOTE_TITLE,
  GOOD_PRACTICES_QUOTE_LABEL,
  GOOD_PRACTICES_REPLY_COMPANION,
  GOOD_PRACTICES_REPLY_TEXT,
  GOOD_PRACTICES_STEPS,
} from "./good-practices.constants";
import "./good-practices.scss";

const DECORATIVE_IMAGE_ALT = "";

export function GoodPractices() {
  return (
    <div className="practices-page">
      <figure className="practices-quote">
        <h2 className="practices-quote-label">{GOOD_PRACTICES_QUOTE_LABEL}</h2>
        <div className="practice-exchange">
          <img
            className="practice-companion"
            src={GOOD_PRACTICES_FLATTERER_COMPANION.src}
            width={GOOD_PRACTICES_FLATTERER_COMPANION.width}
            height={GOOD_PRACTICES_FLATTERER_COMPANION.height}
            alt={DECORATIVE_IMAGE_ALT}
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <blockquote className="practice-bubble practice-bubble-flatterer">
            <p>{GOOD_PRACTICES_FLATTERER_QUOTE}</p>
          </blockquote>
        </div>
        <div className="practice-exchange practice-exchange-reply">
          <p className="practice-bubble practice-bubble-reply">
            {GOOD_PRACTICES_REPLY_TEXT}
          </p>
          <img
            className="practice-companion"
            src={GOOD_PRACTICES_REPLY_COMPANION.src}
            width={GOOD_PRACTICES_REPLY_COMPANION.width}
            height={GOOD_PRACTICES_REPLY_COMPANION.height}
            alt={DECORATIVE_IMAGE_ALT}
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
        </div>
      </figure>
      <div className="practices-main">
        <ol className="practice-steps">
          {GOOD_PRACTICES_STEPS.map((step) => (
            <li className="practice-step" key={step.number}>
              <span className="practice-step-number" aria-hidden="true">
                {step.number}
              </span>
              <div className="practice-step-card">
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <aside className="calm-note">
          <img
            className="calm-mascot"
            src={GOOD_PRACTICES_NOTE_MASCOT_SRC}
            alt={DECORATIVE_IMAGE_ALT}
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <div>
            <h3>{GOOD_PRACTICES_NOTE_TITLE}</h3>
            <p>{GOOD_PRACTICES_NOTE_BODY}</p>
          </div>
        </aside>
        <section className="practices-cta">
          <p>{GOOD_PRACTICES_CTA_TEXT}</p>
          <a
            className="primary-submit-button standard-button"
            href={GOOD_PRACTICES_CTA_HREF}
          >
            {GOOD_PRACTICES_CTA_LABEL}
          </a>
        </section>
      </div>
    </div>
  );
}
