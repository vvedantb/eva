import { cn } from "@vvedantb/ui";

export type BrandName =
  | "claude"
  | "openai"
  | "opencode"
  | "cursor"
  | "vite"
  | "tanstack"
  | "react"
  | "tailwind"
  | "convex"
  | "vercel"
  | "clerk";

interface BrandMarkAsset {
  src: string;
  darkSrc?: string;
}

const BRAND_MARKS: Record<BrandName, BrandMarkAsset> = {
  claude: { src: "/brands/claude.svg" },
  openai: { src: "/brands/openai.svg", darkSrc: "/brands/openai-dark.svg" },
  opencode: {
    src: "/brands/opencode.svg",
    darkSrc: "/brands/opencode-dark.svg",
  },
  cursor: { src: "/brands/cursor.svg", darkSrc: "/brands/cursor-dark.svg" },
  vite: { src: "/brands/vite.svg" },
  tanstack: { src: "/brands/tanstack.svg" },
  react: { src: "/brands/react.svg", darkSrc: "/brands/react-dark.svg" },
  tailwind: { src: "/brands/tailwind.svg" },
  convex: { src: "/brands/convex.svg" },
  vercel: { src: "/brands/vercel.svg", darkSrc: "/brands/vercel-dark.svg" },
  clerk: { src: "/brands/clerk.svg" },
};

export function BrandMark({
  name,
  size = 16,
  className,
}: {
  name: BrandName;
  size?: number;
  className?: string;
}) {
  const mark = BRAND_MARKS[name];
  const shared = {
    alt: "",
    width: size,
    height: size,
    loading: "lazy",
    decoding: "async",
    "aria-hidden": true,
  } as const;

  if (mark.darkSrc === undefined) {
    return (
      <img
        {...shared}
        src={mark.src}
        className={cn("shrink-0 object-contain", className)}
      />
    );
  }

  return (
    <>
      <img
        {...shared}
        src={mark.src}
        className={cn("shrink-0 object-contain dark:hidden", className)}
      />
      <img
        {...shared}
        src={mark.darkSrc}
        className={cn("hidden shrink-0 object-contain dark:block", className)}
      />
    </>
  );
}
