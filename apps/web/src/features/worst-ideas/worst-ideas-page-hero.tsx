import {
  WORST_IDEAS_HERO_IMAGE_ALT,
  WORST_IDEAS_HERO_IMAGE_HEIGHT,
  WORST_IDEAS_HERO_IMAGE_SRC,
  WORST_IDEAS_HERO_IMAGE_WIDTH,
  WORST_IDEAS_PAGE_INTRO,
  WORST_IDEAS_PAGE_TITLE,
} from "./worst-ideas.constants";
import "./worst-ideas-page-hero.scss";

// Eager hero: rendered from the initial HTML, without the lazily loaded rankings.
export function WorstIdeasPageHero() {
  return (
    <section className="section-hero worst-ideas-hero">
      <div className="section-hero-copy">
        <h1>
          <span className="section-hero-title-mark">
            {WORST_IDEAS_PAGE_TITLE}
          </span>
        </h1>
        <p>{WORST_IDEAS_PAGE_INTRO}</p>
      </div>
      <img
        className="worst-ideas-hero-image"
        src={WORST_IDEAS_HERO_IMAGE_SRC}
        width={WORST_IDEAS_HERO_IMAGE_WIDTH}
        height={WORST_IDEAS_HERO_IMAGE_HEIGHT}
        alt={WORST_IDEAS_HERO_IMAGE_ALT}
        fetchPriority="high"
        decoding="async"
      />
    </section>
  );
}
