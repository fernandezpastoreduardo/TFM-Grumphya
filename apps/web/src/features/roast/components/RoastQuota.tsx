import {
  GLOVE_SHAPES,
  GLOVE_VIEWBOX,
  UNKNOWN_COUNT_TEXT,
  UNLIMITED_SYMBOL,
} from "./roast-quota.constants";
import { getRoastQuotaDisplay, type GloveState } from "./roast-quota.utils";

type RoastQuotaProps = {
  isAdmin: boolean;
  remaining: number | null;
  limit: number;
  ariaLabel: string;
};

export function RoastQuota({
  isAdmin,
  remaining,
  limit,
  ariaLabel,
}: RoastQuotaProps) {
  const display = getRoastQuotaDisplay(isAdmin, remaining, limit);

  if (display.kind === "unlimited") {
    return (
      <span
        className="roast-quota roast-quota-count"
        role="img"
        aria-label={ariaLabel}
      >
        <span aria-hidden="true">{UNLIMITED_SYMBOL}</span>
      </span>
    );
  }
  if (display.kind === "count") {
    return (
      <span
        className="roast-quota roast-quota-count"
        role="img"
        aria-label={ariaLabel}
      >
        <span aria-hidden="true">
          {display.remaining ?? UNKNOWN_COUNT_TEXT}
          <small> / {display.limit}</small>
        </span>
      </span>
    );
  }
  return (
    <span className="roast-quota" role="img" aria-label={ariaLabel}>
      {display.gloves.map((state, index) => (
        <RoastGlove key={index} state={state} />
      ))}
    </span>
  );
}

function RoastGlove({ state }: { state: GloveState }) {
  return (
    <svg
      className={`roast-glove roast-glove-${state}`}
      viewBox={GLOVE_VIEWBOX}
      aria-hidden="true"
      focusable="false"
      data-state={state}
    >
      {GLOVE_SHAPES.map((shape) => (
        <path
          key={shape.key}
          d={shape.d}
          fill={shape.fill}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          strokeDasharray={shape.strokeDasharray}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
