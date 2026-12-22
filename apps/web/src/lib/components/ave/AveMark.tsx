import { useId } from "react";
import { cn } from "@vvedantb/ui";
import type { AveLogoState } from "@/lib/components/ave/aveLogoState";
import { EVA_DISC_STAR_TRANSFORM, EVA_STAR_PATH } from "@/lib/utils/evaMark";

export function AveMark({
  size,
  className,
  state,
}: {
  size?: number;
  className?: string;
  state?: AveLogoState;
}) {
  const id = useId();
  const starClipId = `${id}-star`;
  const bandId = `${id}-band`;
  return (
    <span
      className={cn("inline-flex overflow-hidden rounded-full", className)}
      style={size === undefined ? undefined : { width: size, height: size }}
    >
      <svg viewBox="0 0 512 512" className="size-full" aria-hidden>
        <circle cx="256" cy="256" r="256" className="fill-card" />
        <g className="ave-star">
          <g transform={EVA_DISC_STAR_TRANSFORM}>
            <path d={EVA_STAR_PATH} className="fill-foreground" />
          </g>
        {state === "thinking" && (
              <g clipPath={`url(#${starClipId})`}>
                <defs>
                  <clipPath id={starClipId}>
                    <path d={EVA_STAR_PATH} transform={EVA_DISC_STAR_TRANSFORM} />
                  </clipPath>
                  <BandGradient id={bandId} peakOpacity={0.45} />
                </defs>
                <g transform="skewX(-20)">
                  <rect
                    className="ave-shimmer"
                    x="-200"
                    y="0"
                    width="160"
                    height="512"
                    fill={`url(#${bandId})`}
                  />
                </g>
              </g>
            )}
        </g>
        {state === "searching" && (
          <>
            <defs>
              <BandGradient id={bandId} peakOpacity={0.22} />
            </defs>
            <rect
              className="ave-scan"
              x="0"
              y="0"
              width="180"
              height="512"
              fill={`url(#${bandId})`}
            />
          </>
        )}
        {state === "error" && (
          <circle
            className="ave-alarm"
            cx="256"
            cy="256"
            r="244"
            fill="none"
            strokeWidth="24"
          />
        )}
      </svg>
    </span>
  );
}

function BandGradient({
  id,
  peakOpacity,
}: {
  id: string;
  peakOpacity: number;
}) {
  return (
    <linearGradient id={id}>
      <stop offset="0" stopColor="#fff" stopOpacity="0" />
      <stop offset="0.5" stopColor="#fff" stopOpacity={peakOpacity} />
      <stop offset="1" stopColor="#fff" stopOpacity="0" />
    </linearGradient>
  );
}
