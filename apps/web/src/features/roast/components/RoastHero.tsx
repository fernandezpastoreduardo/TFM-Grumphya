import { ROAST_PAGE_INTRO, ROAST_PAGE_TITLE } from "../roast.constants";
import {
  ROAST_HERO_IMAGE,
  ROAST_HERO_SWING_CLASS,
} from "./roast-hero.constants";
import "./roast-hero.scss";

type RoastHeroProps = {
  swingCount: number;
};

export function RoastHero({ swingCount }: RoastHeroProps) {
  const swingClassName = swingCount > 0 ? ROAST_HERO_SWING_CLASS : undefined;
  return (
    <section className="section-hero section-hero-blue roast-hero">
      <div className="section-hero-copy">
        <h1>
          <span className="section-hero-title-mark">{ROAST_PAGE_TITLE}</span>
        </h1>
        <p>{ROAST_PAGE_INTRO}</p>
      </div>
      <div className="section-hero-mascot roast-hero-mascot">
        <img
          // Remounting the image per send restarts the swing animation.
          key={swingCount}
          className={`roast-hero-image ${swingClassName ?? ""}`.trim()}
          src={ROAST_HERO_IMAGE.src}
          srcSet={ROAST_HERO_IMAGE.srcSet}
          sizes={ROAST_HERO_IMAGE.sizes}
          width={ROAST_HERO_IMAGE.width}
          height={ROAST_HERO_IMAGE.height}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
        />
      </div>
    </section>
  );
}
