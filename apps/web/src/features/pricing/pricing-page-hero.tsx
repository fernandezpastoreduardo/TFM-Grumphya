import {
  PRICING_HERO_IMAGE,
  PRICING_PAGE_INTRO,
  PRICING_PAGE_TITLE,
  REGISTRATION_PLANS_PAGE_INTRO,
  REGISTRATION_PLANS_PAGE_TITLE,
} from "./pricing.constants";
import "./pricing-page-hero.scss";

// Eager hero: rendered from the initial HTML, without the lazily loaded plans.
export function PricingPageHero({
  title,
  intro,
}: {
  title: string;
  intro: string;
}) {
  return (
    <section className="section-hero section-hero-blue pricing-page-hero">
      <div className="section-hero-copy">
        <h1>
          <span className="section-hero-title-mark">{title}</span>
        </h1>
        <p>{intro}</p>
      </div>
      <img
        className="pricing-page-hero-image"
        src={PRICING_HERO_IMAGE.src}
        width={PRICING_HERO_IMAGE.width}
        height={PRICING_HERO_IMAGE.height}
        alt={PRICING_HERO_IMAGE.alt}
        fetchPriority="high"
        decoding="async"
      />
    </section>
  );
}

export function PricingCatalogHero() {
  return (
    <PricingPageHero title={PRICING_PAGE_TITLE} intro={PRICING_PAGE_INTRO} />
  );
}

export function RegistrationPlansHero() {
  return (
    <PricingPageHero
      title={REGISTRATION_PLANS_PAGE_TITLE}
      intro={REGISTRATION_PLANS_PAGE_INTRO}
    />
  );
}
