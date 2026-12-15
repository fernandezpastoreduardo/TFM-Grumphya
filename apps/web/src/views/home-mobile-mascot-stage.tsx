import { HeroRayCluster } from "./home-hero-ray-cluster";
import { useNearViewport } from "./use-near-viewport";

const MASCOT_SRC = "/assets/grumphya/home-grumpy-judge.webp";
// Margen suficiente para que la imagen llegue cargada antes de entrar en pantalla.
const MASCOT_LOAD_MARGIN = "480px 0px";

// Solo en móvil: la imagen del mascota no se pide hasta que el bloque está cerca del viewport.
export function HomeMobileMascotStage() {
  const { ref, isNear } = useNearViewport<HTMLDivElement>(MASCOT_LOAD_MARGIN);

  return (
    <div
      ref={ref}
      className="home-hero-stage home-hero-stage-mobile"
      aria-hidden="true"
    >
      <span className="home-stage-light" />
      <span className="home-creature">
        <img
          className="home-creature-image"
          src={isNear ? MASCOT_SRC : undefined}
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
  );
}
