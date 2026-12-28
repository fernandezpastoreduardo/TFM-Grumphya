import "./claw-marks.scss";

const CLAW_MARKS = [
  { name: "short", path: "M16 7Q19 21 4 33Q8 19 16 7z" },
  { name: "middle", path: "M30 2Q35 25 14 45Q20 23 30 2z" },
  { name: "long", path: "M44 9Q48 26 30 41Q36 24 44 9z" },
] as const;

/** Decorative cat scratches. The caller's class places, sizes and mirrors them. */
export function ClawMarks({ className }: { className: string }) {
  return (
    <span className={`claw-marks ${className}`} aria-hidden="true">
      <svg viewBox="0 0 48 46" focusable="false">
        {CLAW_MARKS.map(({ name, path }) => (
          <path className={`claw-mark claw-mark-${name}`} d={path} key={name} />
        ))}
      </svg>
    </span>
  );
}
