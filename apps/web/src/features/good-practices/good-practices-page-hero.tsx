import {
  GOOD_PRACTICES_HERO_IMAGE_ALT,
  GOOD_PRACTICES_HERO_IMAGE_HEIGHT,
  GOOD_PRACTICES_HERO_IMAGE_SRC,
  GOOD_PRACTICES_HERO_IMAGE_WIDTH,
  GOOD_PRACTICES_PAGE_INTRO,
  GOOD_PRACTICES_PAGE_TITLE,
} from "./good-practices.constants";
import "./good-practices-page-hero.scss";

// Eager hero: rendered from the initial HTML, without the lazily loaded page content.
export function GoodPracticesPageHero() {
  return (
    <section className="section-hero section-hero-calm good-practices-hero">
      <div className="section-hero-copy">
        <h1>
          <span className="section-hero-title-mark">
            {GOOD_PRACTICES_PAGE_TITLE}
          </span>
        </h1>
        <p>{GOOD_PRACTICES_PAGE_INTRO}</p>
      </div>
      <img
        className="good-practices-hero-image"
        src={GOOD_PRACTICES_HERO_IMAGE_SRC}
        width={GOOD_PRACTICES_HERO_IMAGE_WIDTH}
        height={GOOD_PRACTICES_HERO_IMAGE_HEIGHT}
        alt={GOOD_PRACTICES_HERO_IMAGE_ALT}
        fetchPriority="high"
        decoding="async"
      />
    </section>
  );
}
