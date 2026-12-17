import {
  NOTABLE_HUMANS_HERO_IMAGE_ALT,
  NOTABLE_HUMANS_HERO_IMAGE_HEIGHT,
  NOTABLE_HUMANS_HERO_IMAGE_SRC,
  NOTABLE_HUMANS_HERO_IMAGE_WIDTH,
  NOTABLE_HUMANS_PAGE_INTRO,
  NOTABLE_HUMANS_PAGE_TITLE,
} from "./notable-humans.constants";
import "./notable-humans-page-hero.scss";

// Eager hero: rendered from the initial HTML, without the lazily loaded ranking.
export function NotableHumansPageHero() {
  return (
    <section className="section-hero section-hero-mint notable-humans-hero">
      <div className="section-hero-copy">
        <h1>
          <span className="section-hero-title-mark">
            {NOTABLE_HUMANS_PAGE_TITLE}
          </span>
        </h1>
        <p>{NOTABLE_HUMANS_PAGE_INTRO}</p>
      </div>
      <img
        className="notable-humans-hero-image"
        src={NOTABLE_HUMANS_HERO_IMAGE_SRC}
        width={NOTABLE_HUMANS_HERO_IMAGE_WIDTH}
        height={NOTABLE_HUMANS_HERO_IMAGE_HEIGHT}
        alt={NOTABLE_HUMANS_HERO_IMAGE_ALT}
        fetchPriority="high"
        decoding="async"
      />
    </section>
  );
}
