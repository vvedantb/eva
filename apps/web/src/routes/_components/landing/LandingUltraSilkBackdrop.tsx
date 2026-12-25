/**
 * Ultra Silk backdrop for the landing hero — dark mode only.
 * Ported from /home/user/refs/02-eva.html: violet/magenta silk wave paths,
 * blur filters (b60/b28/b12/b4), film grain overlay (opacity 0.22),
 * fade-to-#060606 at bottom, topDark + vignette radials.
 */
export function LandingUltraSilkBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-0 hidden overflow-hidden dark:block"
    >
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          {/* Base gradient: deep purple to #060606 */}
          <linearGradient id="silk-base" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#12021c" />
            <stop offset=".45" stopColor="#260435" />
            <stop offset=".8" stopColor="#14021d" />
            <stop offset="1" stopColor="#060606" />
          </linearGradient>

          {/* Ribbon gradients */}
          <linearGradient id="silk-r1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4B0B6B" stopOpacity="0" />
            <stop offset=".25" stopColor="#A950B7" stopOpacity=".75" />
            <stop offset=".55" stopColor="#C7ADFA" stopOpacity=".95" />
            <stop offset=".8" stopColor="#C169CE" stopOpacity=".7" />
            <stop offset="1" stopColor="#4B0B6B" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="silk-r2" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#A950B7" stopOpacity="0" />
            <stop offset=".3" stopColor="#C169CE" stopOpacity=".9" />
            <stop offset=".6" stopColor="#E3CCFF" stopOpacity=".95" />
            <stop offset=".85" stopColor="#A950B7" stopOpacity=".6" />
            <stop offset="1" stopColor="#4B0B6B" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="silk-r3" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#C169CE" stopOpacity="0" />
            <stop offset=".35" stopColor="#C7ADFA" stopOpacity=".55" />
            <stop offset=".7" stopColor="#C169CE" stopOpacity=".8" />
            <stop offset="1" stopColor="#A950B7" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="silk-core" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".5" stopColor="#F3E8FF" stopOpacity=".9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="silk-shade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#160222" stopOpacity="0" />
            <stop offset=".5" stopColor="#12011c" stopOpacity=".85" />
            <stop offset="1" stopColor="#160222" stopOpacity="0" />
          </linearGradient>

          {/* Blur filters */}
          <filter
            id="silk-b60"
            filterUnits="userSpaceOnUse"
            x="-800"
            y="-800"
            width="3040"
            height="2500"
          >
            <feGaussianBlur stdDeviation="60" />
          </filter>
          <filter
            id="silk-b28"
            filterUnits="userSpaceOnUse"
            x="-800"
            y="-800"
            width="3040"
            height="2500"
          >
            <feGaussianBlur stdDeviation="28" />
          </filter>
          <filter
            id="silk-b12"
            filterUnits="userSpaceOnUse"
            x="-800"
            y="-800"
            width="3040"
            height="2500"
          >
            <feGaussianBlur stdDeviation="12" />
          </filter>
          <filter
            id="silk-b4"
            filterUnits="userSpaceOnUse"
            x="-800"
            y="-800"
            width="3040"
            height="2500"
          >
            <feGaussianBlur stdDeviation="4" />
          </filter>

          {/* Bottom fade to #060606 */}
          <linearGradient id="silk-fadeB" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#060606" stopOpacity="0" />
            <stop offset=".55" stopColor="#060606" stopOpacity=".75" />
            <stop offset="1" stopColor="#060606" />
          </linearGradient>

          {/* Top dark radial — softens headline area */}
          <radialGradient id="silk-topDark" cx=".5" cy=".22" r=".5">
            <stop offset="0" stopColor="#060606" stopOpacity=".72" />
            <stop offset=".6" stopColor="#060606" stopOpacity=".35" />
            <stop offset="1" stopColor="#060606" stopOpacity="0" />
          </radialGradient>

          {/* Vignette */}
          <radialGradient id="silk-vig" cx=".5" cy=".5" r=".75">
            <stop offset=".6" stopColor="#060606" stopOpacity="0" />
            <stop offset="1" stopColor="#060606" stopOpacity=".85" />
          </radialGradient>
        </defs>

        {/* Base fill */}
        <rect width="1440" height="900" fill="url(#silk-base)" />

        {/* Silk ribbons, rotated -14deg around centre */}
        <g transform="rotate(-14 720 450)">
          {/* Broad ambient silk */}
          <path
            d="M-300 560 C 150 380, 520 700, 900 470 S 1500 330, 1800 470 L1800 760 C1500 640, 1200 820, 880 760 S 200 700, -300 820 Z"
            fill="url(#silk-r1)"
            filter="url(#silk-b60)"
            opacity=".9"
          />
          {/* Upper ribbon */}
          <path
            d="M-300 250 C 200 150, 480 330, 860 200 S 1400 120, 1800 230"
            stroke="url(#silk-r3)"
            strokeWidth="120"
            fill="none"
            filter="url(#silk-b28)"
            opacity=".55"
          />
          {/* Dark fold between ribbons */}
          <path
            d="M-300 440 C 200 320, 520 540, 900 380 S 1450 320, 1800 420"
            stroke="url(#silk-shade)"
            strokeWidth="90"
            fill="none"
            filter="url(#silk-b60)"
            opacity=".7"
          />
          {/* Main luminous ribbon */}
          <path
            d="M-300 640 C 180 470, 520 760, 920 560 S 1460 440, 1800 560"
            stroke="url(#silk-r2)"
            strokeWidth="150"
            fill="none"
            filter="url(#silk-b28)"
          />
          <path
            d="M-300 640 C 180 470, 520 760, 920 560 S 1460 440, 1800 560"
            stroke="url(#silk-r2)"
            strokeWidth="70"
            fill="none"
            filter="url(#silk-b12)"
            opacity=".9"
          />
          {/* Crisp silk highlight */}
          <path
            d="M-300 600 C 180 430, 520 720, 920 520 S 1460 400, 1800 520"
            stroke="url(#silk-core)"
            strokeWidth="10"
            fill="none"
            filter="url(#silk-b4)"
            opacity=".8"
          />
          {/* Lower ribbon */}
          <path
            d="M-300 860 C 250 760, 600 960, 980 820 S 1500 760, 1800 840"
            stroke="url(#silk-r1)"
            strokeWidth="90"
            fill="none"
            filter="url(#silk-b28)"
            opacity=".6"
          />
        </g>

        {/* Top dark radial to soften headline area */}
        <ellipse cx="720" cy="230" rx="560" ry="230" fill="url(#silk-topDark)" />

        {/* Bottom fade to background */}
        <rect y="560" width="1440" height="340" fill="url(#silk-fadeB)" />

        {/* Vignette overlay */}
        <rect width="1440" height="900" fill="url(#silk-vig)" />
      </svg>

      {/* Film grain overlay */}
      <svg
        className="absolute inset-0 h-full w-full"
        style={{ opacity: 0.22, mixBlendMode: "overlay" }}
      >
        <defs>
          <filter id="silk-grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>
        <rect width="100%" height="100%" filter="url(#silk-grain)" />
      </svg>
    </div>
  );
}
