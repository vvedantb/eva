import { PageWrapper as SharedPageWrapper } from "@vvedantb/ui";
import { type PageHeaderProps } from "@/lib/components/PageHeader";
import { usePageTitleSync } from "@/lib/contexts/PageTitleContext";

interface PageWrapperProps extends PageHeaderProps {
  fillHeight?: boolean;
  stableScrollbarGutter?: boolean;
  children: React.ReactNode;
}

function reserveScrollbarGutter(scroller: HTMLDivElement | null) {
  scroller?.style.setProperty("scrollbar-gutter", "stable");
}

/**
 * eva's full-height page. A thin adapter over `@vvedantb/ui`'s `PageWrapper`
 * that fixes eva's layout (inline title, a centred middle column at `md`, entry
 * animations, the themed scrollbar on the body) and mirrors the title into
 * eva's page-title context. Keeps eva's prop surface and import path unchanged.
 *
 * `stableScrollbarGutter` reserves the scrollbar's width on the body, so the
 * centred column does not move sideways when late data makes the page scroll.
 */
export function PageWrapper({
  children,
  stableScrollbarGutter = false,
  ...props
}: PageWrapperProps) {
  usePageTitleSync(props.title);

  return (
    <SharedPageWrapper
      {...props}
      animated
      titleLayout="inline"
      headerColumns="three-at-md"
      bodyScrollbar
      scrollRef={stableScrollbarGutter ? reserveScrollbarGutter : undefined}
    >
      {children}
    </SharedPageWrapper>
  );
}
