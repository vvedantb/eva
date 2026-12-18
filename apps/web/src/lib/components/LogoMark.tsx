import { useState } from "react";
import { EVA_STAR_PATH, EVA_STAR_VIEWBOX } from "@/lib/utils/evaMark";

interface LogoMarkProps {
  size?: number;
  className?: string;
}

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
