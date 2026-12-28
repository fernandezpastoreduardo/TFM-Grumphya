import { ClawMarks } from "../shared/components/claw-marks";

export type HeroRayPlacement =
  | "hero-rays-copy-start"
  | "hero-rays-copy-end"
  | "hero-rays-stage-start"
  | "hero-rays-stage-end";

export function HeroRayCluster({ placement }: { placement: HeroRayPlacement }) {
  return <ClawMarks className={`hero-ray-cluster ${placement}`} />;
}
