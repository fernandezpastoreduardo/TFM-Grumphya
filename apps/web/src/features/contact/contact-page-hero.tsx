import {
  CONTACT_HERO_IMAGE,
  CONTACT_PAGE_INTRO,
  CONTACT_PAGE_TITLE,
} from "./contact.constants";
import "./contact-page-hero.scss";

// Eager hero: rendered from the initial HTML, before the session check.
export function ContactPageHero() {
  return (
    <section className="section-hero section-hero-rose contact-page-hero">
      <div className="section-hero-copy">
        <h1>
          <span className="section-hero-title-mark">{CONTACT_PAGE_TITLE}</span>
        </h1>
        <p>{CONTACT_PAGE_INTRO}</p>
      </div>
      <img
        className="contact-page-hero-image"
        src={CONTACT_HERO_IMAGE.src}
        width={CONTACT_HERO_IMAGE.width}
        height={CONTACT_HERO_IMAGE.height}
        alt={CONTACT_HERO_IMAGE.alt}
        fetchPriority="high"
        decoding="async"
      />
    </section>
  );
}
