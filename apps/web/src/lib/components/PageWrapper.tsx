import { PageWrapper as SharedPageWrapper } from "@vvedantb/ui";
import { type PageHeaderProps } from "@/lib/components/PageHeader";
import { usePageEntrance } from "@/lib/firstLoad";
import { usePageTitleSync } from "@/lib/contexts/PageTitleContext";

interface PageWrapperProps extends PageHeaderProps {
  fillHeight?: boolean;
  children: React.ReactNode;
}

function reserveScrollbarGutter(scroller: HTMLDivElement | null) {
  scroller?.style.setProperty("scrollbar-gutter", "stable");
  return () => {
    scroller?.style.removeProperty("scrollbar-gutter");
  };
}

export function PageWrapper({
  children,
  ...props
}: PageWrapperProps) {
  usePageTitleSync(props.title);
  const animated = usePageEntrance();
  const reservesGutter = !props.fillHeight && props.layout !== "flush";

  return (
    <SharedPageWrapper
      {...props}
      animated={animated}
      titleLayout="inline"
      headerColumns="three-at-md"
      bodyScrollbar
      scrollRef={reservesGutter ? reserveScrollbarGutter : undefined}
    >
      {children}
    </SharedPageWrapper>
  );
}
