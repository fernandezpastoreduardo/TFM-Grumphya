import type { ReactNode } from "react";
import { ClawMarks } from "../../../shared/components/claw-marks";

type OrnamentPlacement = "start" | "end";

export function IdeaStepProgress({ label }: { label: string }) {
  return (
    <div className="idea-step-progress">
      <StepOrnament placement="start" />
      <span className="idea-step-progress-label">{label}</span>
      <StepOrnament placement="end" />
    </div>
  );
}

export function IdeaStepTitle({ children }: { children: ReactNode }) {
  return (
    <span className="idea-step-title">
      <StepOrnament placement="start" />
      <span>{children}</span>
      <StepOrnament placement="end" />
    </span>
  );
}

function StepOrnament({ placement }: { placement: OrnamentPlacement }) {
  return (
    <ClawMarks
      className={`idea-step-ornament idea-step-ornament-${placement}`}
    />
  );
}
