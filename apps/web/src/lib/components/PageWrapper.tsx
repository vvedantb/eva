import { PageWrapper as SharedPageWrapper } from "@vvedantb/ui";
import { type PageHeaderProps } from "@/lib/components/PageHeader";
import { usePageEntrance } from "@/lib/firstLoad";
import { usePageTitleSync } from "@/lib/contexts/PageTitleContext";

interface PageWrapperProps extends PageHeaderProps {
  fillHeight?: boolean;
  stableScrollbarGutter?: boolean;
  children: React.ReactNode;
}

function reserveScrollbarGutter(scroller: HTMLDivElement | null) {
  scroller?.style.setProperty("scrollbar-gutter", "stable");
}

export function PageWrapper({
  children,
  stableScrollbarGutter = false,
  ...props
}: PageWrapperProps) {
  usePageTitleSync(props.title);
  const animated = usePageEntrance();

  return (
    <SharedPageWrapper
      {...props}
      animated={animated}
      titleLayout="inline"
      headerColumns="three-at-md"
      bodyScrollbar
      scrollRef={stableScrollbarGutter ? reserveScrollbarGutter : undefined}
    >
      {children}
    </SharedPageWrapper>
  );
}
