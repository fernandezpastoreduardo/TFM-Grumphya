import "./home.scss";
import { useAnonymousUsage } from "../shared/hooks/use-anonymous-usage";
import { ErrorPages } from "../features/error-pages/error-pages";
import { usePersistentTheme } from "../shared/hooks/use-persistent-theme";
import { useMobileMenu } from "../shared/hooks/use-mobile-menu";
import { useEffect, useRef, useState } from "react";
import { useSessionStatus } from "../infrastructure/auth/use-session-status";
import { AccreditationSeal } from "../shared/components/accreditation-seal";
import { SiteHeader } from "../shared/components/site-header";
import { IdeaEvaluation } from "../features/idea-evaluation/idea-evaluation";

type HeroRayPlacement =
  | "hero-rays-copy-start"
  | "hero-rays-copy-end"
  | "hero-rays-stage-start"
  | "hero-rays-stage-end";
const HERO_RAY_MARKS = ["short", "middle", "long"] as const;
const BLINK_MIN_DELAY = 2200;
const BLINK_MAX_DELAY = 5800;
const BLINK_DURATION = 130;
const GAZE_FULL_DISTANCE = 240; // pointer distance (px) at which the pupils reach full travel
// Pupil travel in frame px (the frame is 400 x 400), per screen direction.
// Screen-right has the most room inside the eye shapes, so it moves further.
const PUPIL_TRAVEL = {
  screenRight: 20,
  screenLeft: 5,
  up: 5,
  down: 5,
} as const;
const EYE_SIDES = ["left", "right"] as const;
type EyeSide = (typeof EYE_SIDES)[number];
const EYE_ASSET_PATH = "/assets/grumphya/eyes";
// Intrinsic size of each eye crop (px), matching the PNG files in EYE_ASSET_PATH.
const EYE_SIZE = {
  left: { width: 72, height: 55 },
  right: { width: 82, height: 47 },
} as const;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function getEyeAsset(side: EyeSide, layer: string) {
  return `${EYE_ASSET_PATH}/home-judge-eye-${side}-${layer}.png`;
}

function getMirrorSign(element: HTMLElement) {
  if (typeof DOMMatrixReadOnly === "undefined") return 1;
  try {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return matrix.a < 0 ? -1 : 1;
  } catch {
    return 1;
  }
}

function getGazeVector(
  pointerX: number,
  pointerY: number,
  bounds: DOMRect,
  mirrorSign: number,
) {
  const dx = pointerX - (bounds.left + bounds.width / 2);
  const dy = pointerY - (bounds.top + bounds.height / 2);
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { x: 0, y: 0 };
  const strength = Math.min(1, distance / GAZE_FULL_DISTANCE);
  const unitX = dx / distance;
  const unitY = dy / distance;
  const travelX =
    unitX >= 0 ? PUPIL_TRAVEL.screenRight : PUPIL_TRAVEL.screenLeft;
  const travelY = unitY >= 0 ? PUPIL_TRAVEL.down : PUPIL_TRAVEL.up;
  return {
    // The whole creature is mirrored with scaleX(-1), so the local x axis is inverted.
    x: mirrorSign * unitX * strength * travelX,
    y: unitY * strength * travelY,
  };
}

function HomeMascot() {
  const mascotRef = useRef<HTMLSpanElement>(null);
  const artRef = useRef<HTMLSpanElement>(null);
  const [isBlinking, setIsBlinking] = useState(false);

  useEffect(() => {
    const mascot = mascotRef.current;
    const art = artRef.current;
    if (!mascot || !art) return;

    let frame = 0;
    let pendingEvent: MouseEvent | null = null;
    const applyGaze = () => {
      frame = 0;
      if (!pendingEvent) return;
      const vector = getGazeVector(
        pendingEvent.clientX,
        pendingEvent.clientY,
        mascot.getBoundingClientRect(),
        getMirrorSign(mascot),
      );
      art.style.setProperty("--gaze-x", vector.x.toFixed(2));
      art.style.setProperty("--gaze-y", vector.y.toFixed(2));
    };
    const handleMouseMove = (event: MouseEvent) => {
      pendingEvent = event;
      if (!frame) frame = window.requestAnimationFrame(applyGaze);
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const reducedMotion = window.matchMedia?.(REDUCED_MOTION_QUERY);
    let openTimer = 0;
    let closeTimer = 0;
    const clearBlinkTimers = () => {
      window.clearTimeout(openTimer);
      window.clearTimeout(closeTimer);
    };
    const scheduleBlink = () => {
      const delay =
        BLINK_MIN_DELAY + Math.random() * (BLINK_MAX_DELAY - BLINK_MIN_DELAY);
      openTimer = window.setTimeout(() => {
        setIsBlinking(true);
        closeTimer = window.setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, BLINK_DURATION);
      }, delay);
    };
    // Blinking follows the motion preference, including changes while the page is open.
    const syncWithMotionPreference = () => {
      clearBlinkTimers();
      setIsBlinking(false);
      if (!reducedMotion?.matches) scheduleBlink();
    };

    syncWithMotionPreference();
    reducedMotion?.addEventListener("change", syncWithMotionPreference);
    return () => {
      reducedMotion?.removeEventListener("change", syncWithMotionPreference);
      clearBlinkTimers();
    };
  }, []);

  return (
    <span ref={mascotRef} className="home-creature home-creature-interactive">
      <span
        ref={artRef}
        className={`home-mascot-art${isBlinking ? " is-blinking" : ""}`}
        aria-hidden="true"
      >
        <img
          className="home-mascot-body home-creature-image"
          src="/assets/grumphya/home-grumpy-judge.webp"
          width="400"
          height="400"
          alt=""
          loading="lazy"
          decoding="async"
        />
        {EYE_SIDES.map((side) => (
          <span
            key={side}
            className={`home-mascot-eye home-mascot-eye-${side}`}
          >
            <img
              className="home-mascot-sclera"
              src={getEyeAsset(side, "base")}
              width={EYE_SIZE[side].width}
              height={EYE_SIZE[side].height}
              alt=""
            />
            <span
              className={`home-mascot-pupil-clip home-mascot-pupil-clip-${side}`}
            >
              <img
                className="home-mascot-pupil"
                src={getEyeAsset(side, "pupil")}
                width={EYE_SIZE[side].width}
                height={EYE_SIZE[side].height}
                alt=""
              />
            </span>
            <img
              className="home-mascot-lid"
              src={getEyeAsset(side, "lid")}
              width={EYE_SIZE[side].width}
              height={EYE_SIZE[side].height}
              alt=""
            />
          </span>
        ))}
      </span>
    </span>
  );
}

function HeroRayCluster({ placement }: { placement: HeroRayPlacement }) {
  return (
    <span className={`hero-ray-cluster ${placement}`} aria-hidden="true">
      {HERO_RAY_MARKS.map((mark) => (
        <span className={`hero-ray hero-ray-${mark}`} key={mark} />
      ))}
    </span>
  );
}

export function Home() {
  const { theme, toggleTheme } = usePersistentTheme();
  const {
    isOpen: isMobileMenuOpen,
    toggle: toggleMobileMenu,
    close: closeMobileMenu,
    triggerRef: mobileMenuTriggerRef,
    menuRef: mobileMenuRef,
  } = useMobileMenu();
  const anonymousUsage = useAnonymousUsage();
  const session = useSessionStatus();

  if (anonymousUsage.errorStatus === 429) {
    return <ErrorPages status="429" detail={anonymousUsage.error} />;
  }

  return (
    <div
      className={`home-page theme-${theme}${isMobileMenuOpen ? " menu-open" : ""}`}
    >
      <main className="home-shell">
        <SiteHeader
          variant="home"
          currentPath="/"
          theme={theme}
          onThemeToggle={toggleTheme}
          isMenuOpen={isMobileMenuOpen}
          onMenuToggle={toggleMobileMenu}
          onMenuClose={closeMobileMenu}
          menuTriggerRef={mobileMenuTriggerRef}
          menuRef={mobileMenuRef}
          isAuthenticated={session.isAuthenticated}
          isAdmin={session.accountAttempts?.isAdmin === true}
          isSigningOut={session.isSigningOut}
          avatarUrl={session.avatarUrl}
          onSignOut={() => void session.signOut()}
        />

        <IdeaEvaluation session={session} anonymousUsage={anonymousUsage}>
          {({ workspace, feedback }) => (
            <>
              <div className="home-hero-layout">
                <div className="home-functional-column">
                  <header className="home-heading">
                    <div className="home-heading-copy">
                      <h1>
                        <span className="hero-line hero-line-yellow">
                          Antes de construirla,
                        </span>
                        <span className="hero-line hero-line-pink">
                          mira dónde puede romperse.
                        </span>
                      </h1>
                      <p className="home-rude-line">
                        Grumphya revisa viabilidad, riesgos y supuestos de tu
                        idea de app.
                      </p>
                      <HeroRayCluster placement="hero-rays-copy-start" />
                      <HeroRayCluster placement="hero-rays-copy-end" />
                    </div>
                  </header>

                  {workspace}
                </div>
                <div className="home-hero-stage" aria-hidden="true">
                  <span className="home-stage-light" />
                  <HomeMascot />
                  <HeroRayCluster placement="hero-rays-stage-start" />
                  <HeroRayCluster placement="hero-rays-stage-end" />
                </div>
              </div>

              {feedback}
            </>
          )}
        </IdeaEvaluation>

        <section className="home-marketing" aria-label="Por qué usar Grumphya">
          <div>
            <span className="eyebrow">Antes de enamorarte del roadmap</span>
            <h2>Una mala idea también merece una segunda opinión.</h2>
          </div>
          <p>
            Grumphya señala supuestos, riesgos y agujeros antes de que
            conviertas una ocurrencia en seis meses de trabajo.
          </p>
          <nav className="marketing-links" aria-label="Descubrir Grumphya">
            <a href="/buenas-practicas">Perspectiva</a>
            <a href="/precios">Planes para seguir pensando</a>
            <a href="/descargate">Descárgate a gusto</a>
          </nav>
        </section>

        <div
          className="home-hero-stage home-hero-stage-mobile"
          aria-hidden="true"
        >
          <span className="home-stage-light" />
          <span className="home-creature">
            <img
              className="home-creature-image"
              src="/assets/grumphya/home-grumpy-judge.webp"
              width="400"
              height="400"
              alt=""
              loading="lazy"
              fetchPriority="low"
              decoding="async"
            />
          </span>
          <HeroRayCluster placement="hero-rays-stage-start" />
          <HeroRayCluster placement="hero-rays-stage-end" />
        </div>

        <footer className="home-footer">
          <span className="home-footer-note">Será por malas ideas.</span>
          <AccreditationSeal />
        </footer>
      </main>
    </div>
  );
}
