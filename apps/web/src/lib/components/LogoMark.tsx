import { useState } from "react";
import { EVA_STAR_PATH, EVA_STAR_VIEWBOX } from "@/lib/utils/evaMark";

interface LogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Animated Eva logo: the star draws itself on mount and replays on hover.
 * Re-keying the <svg> on mouse-enter remounts it, which restarts the CSS
 * draw animation (see `.logo-draw-poly` in globals.css).
 */
export function LogoMark({ size = 22, className }: LogoMarkProps) {
  const [runId, setRunId] = useState(0);

  return (
    <svg
      key={runId}
      onMouseEnter={() => setRunId((n) => n + 1)}
      viewBox={EVA_STAR_VIEWBOX}
      width={size}
      height={size}
      role="img"
      aria-label="Eva"
      className={className}
    >
      <path
        d={EVA_STAR_PATH}
        className="logo-draw-poly"
        fill="currentColor"
        stroke="currentColor"
        pathLength={1}
      />
    </svg>
  );
}
