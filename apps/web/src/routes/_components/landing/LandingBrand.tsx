import { IconEva } from "@vvedantb/ui/brand";

/** Logo + wordmark, shared by both pages' navs and the footer. */
export function LandingBrand({ href }: { href?: string }) {
  const mark = (
    <>
      <IconEva size={24} className="size-6" />
      <span className="text-base font-medium text-foreground">
        Eva
      </span>
    </>
  );

  if (!href) {
    return <span className="flex shrink-0 items-center gap-2.5">{mark}</span>;
  }

  return (
    <a
      href={href}
      className="flex shrink-0 items-center gap-2.5 rounded-control focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {mark}
    </a>
  );
}
