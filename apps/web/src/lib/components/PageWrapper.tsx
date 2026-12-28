import { PageWrapper as SharedPageWrapper } from "@vvedantb/ui";
import { type PageHeaderProps } from "@/lib/components/PageHeader";
import { usePageEntrance } from "@/lib/firstLoad";
import { usePageTitleSync } from "@/lib/contexts/PageTitleContext";

interface PageWrapperProps extends PageHeaderProps {
  fillHeight?: boolean;
  children: React.ReactNode;
}

export function PageWrapper({
  children,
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
    >
      {children}
    </SharedPageWrapper>
  );
}
